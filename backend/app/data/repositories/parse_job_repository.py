from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.orm import Session

from ...domain.entities import ParseJobCounts, ParseJobHistoryEntry, ParseJobProgress
from ...domain.repositories import IParseJobRepository


TRACKING_SQL = """
    SELECT CASE WHEN OBJECT_ID(N'dbo.NHC_ParseJobRun', N'U') IS NOT NULL
                AND OBJECT_ID(N'dbo.NHC_SaveParseJobRun', N'P') IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM sys.parameters WITH (NOLOCK)
                    WHERE object_id = OBJECT_ID(N'dbo._TA_PARSE_RESULT') AND name = N'@Out_ParseError'
                )
                THEN 1 ELSE 0 END
"""

ACTIVITY_SQL = """
    SELECT j.job_id, j.enabled, a.session_id, a.start_execution_date, a.stop_execution_date,
           (SELECT MAX(h.instance_id) FROM msdb.dbo.sysjobhistory h WITH (NOLOCK)
            WHERE h.job_id = j.job_id AND h.step_id = 0 AND h.run_status <> 4) AS latest_history_id
    FROM msdb.dbo.sysjobs j WITH (NOLOCK)
    LEFT JOIN msdb.dbo.sysjobactivity a WITH (NOLOCK) ON a.job_id = j.job_id
         AND a.session_id = (SELECT MAX(session_id) FROM msdb.dbo.syssessions WITH (NOLOCK))
    WHERE j.name = :job_name
"""

COUNTS_SQL = """
    SELECT processed_count, error_count, pending_count, finished
    FROM dbo.NHC_ParseJobRun WITH (NOLOCK)
    WHERE job_id = :job_id AND agent_session_id = :session_id AND job_started_at = :started_at
"""

HISTORY_CTE = """
    WITH recent AS (
        SELECT TOP (:sample_size)
               h.instance_id, h.job_id,
               DATEADD(second, (h.run_time / 10000) * 3600 + ((h.run_time % 10000) / 100) * 60
                   + (h.run_time % 100), CONVERT(datetime, CONVERT(char(8), h.run_date), 112)) AS run_datetime,
               h.run_status,
               (h.run_duration / 10000) * 3600 + ((h.run_duration % 10000) / 100) * 60
                   + (h.run_duration % 100) AS duration_seconds,
               h.message
        FROM msdb.dbo.sysjobhistory h WITH (NOLOCK)
        JOIN msdb.dbo.sysjobs j WITH (NOLOCK) ON j.job_id = h.job_id
        WHERE j.name = :job_name AND h.step_id = 0 AND h.run_status <> 4
        ORDER BY h.instance_id DESC
    ),
    history AS (
        SELECT *, LAG(instance_id) OVER (ORDER BY instance_id) AS previous_id
        FROM recent
    )
    SELECT TOP (:top) h.instance_id, h.run_datetime, h.run_status, h.duration_seconds, h.message,
"""

TRACKED_HISTORY = """
        p.processed_count, p.error_count, p.pending_count, p.finished
    FROM history h
    OUTER APPLY (
        SELECT TOP (1) r.processed_count, r.error_count, r.pending_count, r.finished
        FROM dbo.NHC_ParseJobRun r WITH (NOLOCK)
        WHERE r.job_id = h.job_id
          AND (r.previous_history_id = h.previous_id OR (h.previous_id IS NULL AND r.previous_history_id < h.instance_id))
          AND r.job_started_at >= h.run_datetime AND r.job_started_at < DATEADD(second, 1, h.run_datetime)
        ORDER BY r.previous_history_id DESC, r.run_id DESC
    ) p
    ORDER BY h.instance_id DESC
"""

UNTRACKED_HISTORY = """
        NULL AS processed_count, NULL AS error_count, NULL AS pending_count, NULL AS finished
    FROM history h
    ORDER BY h.instance_id DESC
"""


class ParseJobRepository(IParseJobRepository):
    def __init__(self, session: Session):
        self.session = session

    def _job_name(self, db_name: str) -> str:
        database = self.session.get_bind().url.database
        if not database or database.casefold() != db_name.casefold():
            raise ValueError("La base activa cambió. Vuelve a cargar el Job Monitor.")
        return database.replace("_", " ") + " - Parse Results"

    def _tracking_enabled(self) -> bool:
        return bool(self.session.execute(text(TRACKING_SQL)).scalar_one())

    @staticmethod
    def _counts(row: RowMapping | None) -> ParseJobCounts | None:
        if row is None or row["processed_count"] is None:
            return None
        return ParseJobCounts(row["processed_count"], row["error_count"], row["pending_count"], row["finished"])

    def get_progress(self, db_name: str) -> ParseJobProgress:
        job_name = self._job_name(db_name)
        tracking_enabled = self._tracking_enabled()
        activity = self.session.execute(text(ACTIVITY_SQL), {"job_name": job_name}).mappings().one_or_none()
        if activity is None:
            return ParseJobProgress(False, False, tracking_enabled, None, None)

        running = activity["start_execution_date"] is not None and activity["stop_execution_date"] is None
        counts = None
        if running and tracking_enabled:
            row = self.session.execute(text(COUNTS_SQL), {
                "job_id": activity["job_id"],
                "session_id": activity["session_id"],
                "started_at": activity["start_execution_date"],
            }).mappings().one_or_none()
            counts = self._counts(row)
        return ParseJobProgress(running, bool(activity["enabled"]), tracking_enabled, activity["latest_history_id"], counts)

    def get_history(self, db_name: str, top: int) -> list[ParseJobHistoryEntry]:
        database = self.session.get_bind().url.database
        tracking_enabled = database and database.casefold() == db_name.casefold() and self._tracking_enabled()
        sql = HISTORY_CTE + (TRACKED_HISTORY if tracking_enabled else UNTRACKED_HISTORY)
        rows = self.session.execute(text(sql), {
            "job_name": db_name.replace("_", " ") + " - Parse Results",
            "top": top, "sample_size": top + 1,
        }).mappings()
        return [
            ParseJobHistoryEntry(
                row["instance_id"], row["run_datetime"], row["run_status"],
                row["duration_seconds"], row["message"], self._counts(row),
            )
            for row in rows
        ]
