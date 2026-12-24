from datetime import timezone
import logging

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ...domain.entities import (
    ActiveAgentJob, ParserCompletionSample, ProcessMonitorSnapshot,
    RecordPullRateSample, RecordPullRateSeries, RecordPullRateStation,
)
from ...domain.repositories import IProcessMonitorRepository


logger = logging.getLogger(__name__)

ACTIVE_JOBS_SQL = """
    SELECT CONVERT(varchar(36), j.job_id) AS id, j.name,
           DATEADD(minute, -DATEPART(TZOFFSET, SYSDATETIMEOFFSET()), a.start_execution_date) AS started_at
    FROM msdb.dbo.sysjobactivity a WITH (NOLOCK)
    JOIN msdb.dbo.sysjobs j WITH (NOLOCK) ON j.job_id = a.job_id
    WHERE a.session_id = (SELECT MAX(session_id) FROM msdb.dbo.syssessions WITH (NOLOCK))
      AND a.start_execution_date IS NOT NULL AND a.stop_execution_date IS NULL
    ORDER BY a.start_execution_date DESC, j.name
"""

GM_PARSER_COUNTER_SQL = """
    DECLARE @database_id int = DB_ID(N'NexTrace_GM');
    DECLARE @object_id int = OBJECT_ID(N'NexTrace_GM.dbo.TA_BUFFER_TABLE_DONE', N'U');
    DECLARE @completed_count bigint;

    IF @database_id IS NOT NULL AND @object_id IS NOT NULL
    BEGIN
        SELECT @completed_count = SUM(leaf_insert_count)
        FROM sys.dm_db_index_operational_stats(@database_id, @object_id, NULL, NULL)
        WHERE index_id IN (0, 1);
    END;

    SELECT SYSUTCDATETIME() AS sampled_at, @completed_count AS completed_count;
"""

RECORD_PULL_RATES_SQL = """
    DECLARE @minute datetime = DATEADD(minute, DATEDIFF(minute, 0, SYSDATETIME()), 0);
    DECLARE @offset int = DATEPART(TZOFFSET, SYSDATETIMEOFFSET());

    WITH rates AS (
        SELECT m.RecordPullGroupsID AS group_id,
               DATEDIFF(minute, @minute, m.[TimeStamp]) AS minute_offset,
               SUM(CONVERT(bigint, m.RecordsProcessed)) AS records_per_minute
        FROM [NexTrace].dbo.RecordPullMessages m WITH (NOLOCK)
        WHERE m.[TimeStamp] >= DATEADD(hour, -1, @minute) AND m.[TimeStamp] < @minute
          AND m.RecordPullGroupsID IS NOT NULL AND m.RecordsProcessed >= 0
        GROUP BY m.RecordPullGroupsID, DATEDIFF(minute, @minute, m.[TimeStamp])
    )
    SELECT r.group_id, g.Description AS name, d.[Database] AS target_database, r.records_per_minute,
           DATEADD(minute, r.minute_offset + 1 - @offset, @minute) AS sampled_at
    FROM rates r
    LEFT JOIN [NexTrace].dbo.RecordPullGroups g WITH (NOLOCK) ON g.ID = r.group_id
    LEFT JOIN [NexTrace].dbo.RecordPullDestinations d WITH (NOLOCK) ON d.ID = g.DestinationID
    ORDER BY r.group_id, r.minute_offset
"""

RECORD_PULL_STATIONS_SQL = """
    SELECT DISTINCT s.RecordPullGroupsID AS group_id, s.StationID AS station_id, {station_op} AS station_op
    FROM [NexTrace].dbo.RecordPullStations s WITH (NOLOCK)
    JOIN [NexTrace].dbo.RecordPullGroups g WITH (NOLOCK) ON g.ID = s.RecordPullGroupsID
    JOIN [NexTrace].dbo.RecordPullDestinations d WITH (NOLOCK) ON d.ID = g.DestinationID
    {operation_join}
    WHERE s.Enabled = 1 AND s.StationID IS NOT NULL
    ORDER BY group_id, station_id, station_op
"""

LOCAL_OPERATION_JOIN = """
    LEFT JOIN dbo.TA_LINE_OPERATION o WITH (NOLOCK)
      ON d.[Database] COLLATE DATABASE_DEFAULT = DB_NAME()
     AND o.StationID = s.StationID COLLATE DATABASE_DEFAULT
     AND ISNULL(o.Deleted, 0) = 0
"""


class ProcessMonitorRepository(IProcessMonitorRepository):
    def __init__(self, session: Session):
        self.session = session

    def get_snapshot(self, include_history: bool) -> ProcessMonitorSnapshot:
        if self.session.get_bind().dialect.name != "mssql":
            return ProcessMonitorSnapshot("simulation", [])

        try:
            jobs = self._read_active_jobs()
        except SQLAlchemyError:
            self.session.rollback()
            logger.warning("Could not read SQL Agent activity", exc_info=True)
            jobs = None
        gm_parser = self._read_gm_parser()
        if not include_history:
            return ProcessMonitorSnapshot("sqlserver", jobs, gm_parser=gm_parser)

        try:
            history = self._read_record_pull_rates()
        except SQLAlchemyError:
            self.session.rollback()
            logger.warning("Could not read Record Pull throughput", exc_info=True)
            history = None

        return ProcessMonitorSnapshot("sqlserver", jobs, history, gm_parser)

    def _read_gm_parser(self) -> ParserCompletionSample | None:
        try:
            row = self.session.execute(text(GM_PARSER_COUNTER_SQL)).one()
        except SQLAlchemyError:
            self.session.rollback()
            logger.warning("Could not read GM parser throughput", exc_info=True)
            return None
        if row.completed_count is None:
            return None
        return ParserCompletionSample(row.sampled_at.replace(tzinfo=timezone.utc), row.completed_count)

    def _read_active_jobs(self) -> list[ActiveAgentJob]:
        return [
            ActiveAgentJob(row.id, row.name, row.started_at.replace(tzinfo=timezone.utc))
            for row in self.session.execute(text(ACTIVE_JOBS_SQL))
        ]

    def _read_record_pull_rates(self) -> list[RecordPullRateSeries] | None:
        if not self.session.execute(
            text("SELECT OBJECT_ID(N'NexTrace.dbo.RecordPullMessages', N'U')")
        ).scalar_one():
            return None

        groups: dict[int, RecordPullRateSeries] = {}
        for row in self.session.execute(text(RECORD_PULL_RATES_SQL)):
            if row.group_id not in groups:
                groups[row.group_id] = RecordPullRateSeries(
                    row.group_id, row.name or f"Group {row.group_id}", [], row.target_database
                )
            groups[row.group_id].samples.append(
                RecordPullRateSample(row.sampled_at.replace(tzinfo=timezone.utc), row.records_per_minute)
            )

        if groups:
            try:
                self._add_station_metadata(groups)
            except SQLAlchemyError:
                self.session.rollback()
                logger.warning("Could not read station details for Record Pull", exc_info=True)
        return list(groups.values())

    def _add_station_metadata(self, groups: dict[int, RecordPullRateSeries]) -> None:
        has_operations = self.session.execute(
            text("SELECT OBJECT_ID(N'dbo.TA_LINE_OPERATION', N'U')")
        ).scalar_one()
        sql = RECORD_PULL_STATIONS_SQL.format(
            station_op="o.StationOP" if has_operations else "NULL",
            operation_join=LOCAL_OPERATION_JOIN if has_operations else "",
        )
        for row in self.session.execute(text(sql)):
            if row.group_id in groups:
                groups[row.group_id].stations.append(RecordPullRateStation(row.station_id, row.station_op))
