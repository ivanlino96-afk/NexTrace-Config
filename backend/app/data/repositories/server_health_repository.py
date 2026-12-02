import logging
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from ...domain.entities import (
    DatabaseActivity,
    DatabaseFileSpace,
    DatabaseIoFile,
    DatabaseIoSample,
    DatabaseLogSpace,
    DatabaseRequest,
    DatabaseVolume,
    ServerCpuSample,
    ServerHealth,
    ServerMemory,
)
from ...domain.repositories import IServerHealthRepository


logger = logging.getLogger(__name__)

IDENTITY_SQL = """
    SELECT CONVERT(nvarchar(128), SERVERPROPERTY('ServerName')) AS server,
           DB_NAME() AS [database],
           SYSUTCDATETIME() AS sampled_at,
           CONVERT(nvarchar(32), SERVERPROPERTY('ProductVersion')) AS version,
           d.log_reuse_wait_desc AS log_reuse_wait,
           CASE WHEN CONVERT(int, SERVERPROPERTY('ProductMajorVersion')) >= 16
                THEN 'VIEW SERVER PERFORMANCE STATE'
                ELSE 'VIEW SERVER STATE'
           END AS required_permission
    FROM sys.databases AS d WITH (NOLOCK)
    WHERE d.database_id = DB_ID()
"""

CPU_SQL = """
    WITH samples AS (
        SELECT TOP (60)
               DATEADD(second, CONVERT(int, (rb.[timestamp] - si.ms_ticks) / 1000),
                       SYSUTCDATETIME()) AS sampled_at,
               TRY_CONVERT(xml, rb.record) AS sample
        FROM sys.dm_os_ring_buffers AS rb WITH (NOLOCK)
        CROSS JOIN sys.dm_os_sys_info AS si WITH (NOLOCK)
        WHERE rb.ring_buffer_type = N'RING_BUFFER_SCHEDULER_MONITOR'
          AND rb.[timestamp] BETWEEN si.ms_ticks - 3600000 AND si.ms_ticks
          AND rb.record LIKE N'%<SystemHealth>%'
        ORDER BY rb.[timestamp] DESC
    )
    SELECT sampled_at,
           100 - sample.value('(/Record/SchedulerMonitorEvent/SystemHealth/SystemIdle/text())[1]', 'int')
               AS host_percent,
           sample.value('(/Record/SchedulerMonitorEvent/SystemHealth/ProcessUtilization/text())[1]', 'int')
               AS sql_percent
    FROM samples
    WHERE sample.exist('/Record/SchedulerMonitorEvent/SystemHealth[SystemIdle and ProcessUtilization]') = 1
    ORDER BY sampled_at ASC
"""

MEMORY_SQL = """
    SELECT os.total_physical_memory_kb AS total_kb,
           os.available_physical_memory_kb AS available_kb,
           p.physical_memory_in_use_kb AS sql_used_kb,
           p.process_physical_memory_low AS sql_memory_low,
           (SELECT MAX(cntr_value)
            FROM sys.dm_os_performance_counters WITH (NOLOCK)
            WHERE RTRIM(counter_name) = N'Memory Grants Pending'
              AND RTRIM(object_name) LIKE N'%[:]Memory Manager') AS grants_pending
    FROM sys.dm_os_sys_memory AS os WITH (NOLOCK)
    CROSS JOIN sys.dm_os_process_memory AS p WITH (NOLOCK)
"""

DATA_SPACE_SQL = """
    SELECT SUM(CONVERT(bigint, size)) * 8192 AS data_total_bytes,
           CASE WHEN COUNT(*) = COUNT(FILEPROPERTY(name, 'SpaceUsed'))
                THEN SUM(CONVERT(bigint, FILEPROPERTY(name, 'SpaceUsed'))) * 8192
           END AS data_used_bytes
    FROM sys.database_files WITH (NOLOCK)
    WHERE type = 0
"""

LOG_SPACE_SQL = """
    SELECT total_log_size_in_bytes AS total_bytes, used_log_space_in_bytes AS used_bytes
    FROM sys.dm_db_log_space_usage WITH (NOLOCK)
"""

VOLUMES_SQL = """
    SELECT v.volume_mount_point AS mount,
           MIN(v.total_bytes) AS total_bytes,
           MIN(v.available_bytes) AS available_bytes
    FROM sys.database_files AS f WITH (NOLOCK)
    CROSS APPLY sys.dm_os_volume_stats(DB_ID(), f.file_id) AS v
    WHERE f.type IN (0, 1) AND v.volume_mount_point <> N'' AND v.total_bytes > 0
    GROUP BY v.volume_mount_point
    ORDER BY v.volume_mount_point
"""

IO_SQL = """
    SELECT si.sqlserver_start_time_ms_ticks AS started_ticks, si.ms_ticks AS sampled_ticks,
           f.file_id, CASE WHEN f.type = 1 THEN 'log' ELSE 'data' END AS kind,
           io.num_of_reads AS reads, io.io_stall_read_ms AS read_stall_ms,
           io.num_of_writes AS writes, io.io_stall_write_ms AS write_stall_ms
    FROM sys.database_files AS f WITH (NOLOCK)
    INNER JOIN sys.dm_io_virtual_file_stats(DB_ID(), NULL) AS io ON io.file_id = f.file_id
    CROSS JOIN sys.dm_os_sys_info AS si WITH (NOLOCK)
    WHERE f.type IN (0, 1)
    ORDER BY f.file_id
"""

ACTIVITY_SQL = """
    SELECT TOP (12)
           COUNT(*) OVER () AS active_count,
           SUM(CASE WHEN r.blocking_session_id > 0 THEN 1 ELSE 0 END) OVER () AS blocked_count,
           r.session_id, r.request_id, r.blocking_session_id, r.command, r.wait_type,
           r.wait_time AS wait_ms, r.total_elapsed_time AS elapsed_ms, r.cpu_time AS cpu_ms
    FROM sys.dm_exec_requests AS r WITH (NOLOCK)
    INNER JOIN sys.dm_exec_sessions AS s WITH (NOLOCK) ON r.session_id = s.session_id
    WHERE r.database_id = DB_ID() AND r.session_id <> @@SPID AND s.is_user_process = 1
    ORDER BY CASE WHEN r.blocking_session_id > 0 THEN 0 ELSE 1 END,
             r.total_elapsed_time DESC, r.session_id, r.request_id
"""


class ServerHealthRepository(IServerHealthRepository):
    def __init__(self, session: Session):
        self.session = session

    def _read(self, section: str, sql: str) -> list[RowMapping] | None:
        try:
            return list(self.session.execute(text(sql)).mappings())
        except DBAPIError as exc:
            if exc.connection_invalidated:
                raise
            logger.debug("SQL Server health section unavailable: %s", section, exc_info=True)
            return None

    def get_snapshot(self) -> ServerHealth:
        if self.session.get_bind().dialect.name != "mssql":
            return ServerHealth(mode="simulation", sampled_at=datetime.now(timezone.utc))

        identity = self.session.execute(text(IDENTITY_SQL)).mappings().one()
        required_permission = identity["required_permission"]
        can_view_activity = self.session.execute(
            text("SELECT HAS_PERMS_BY_NAME(NULL, NULL, :permission)"),
            {"permission": required_permission},
        ).scalar()

        snapshot = ServerHealth(
            mode="sqlserver",
            sampled_at=identity["sampled_at"].replace(tzinfo=timezone.utc),
            server=identity["server"],
            database=identity["database"],
            version=identity["version"],
            log_reuse_wait=identity["log_reuse_wait"],
            performance_permission=None if can_view_activity else required_permission,
        )

        cpu = self._read("cpu", CPU_SQL)
        if cpu:
            snapshot.cpu = [
                ServerCpuSample(
                    row["sampled_at"].replace(tzinfo=timezone.utc), row["host_percent"], row["sql_percent"]
                )
                for row in cpu
                if row["host_percent"] is not None and row["sql_percent"] is not None
                and 0 <= row["sql_percent"] <= row["host_percent"] <= 100
            ] or None

        memory = self._read("memory", MEMORY_SQL)
        if memory:
            snapshot.memory = ServerMemory(**memory[0])

        data_space = self._read("data_space", DATA_SPACE_SQL)
        if data_space:
            snapshot.data_space = DatabaseFileSpace(**data_space[0])

        log_space = self._read("log_space", LOG_SPACE_SQL)
        if log_space:
            snapshot.log_space = DatabaseLogSpace(**log_space[0])

        volumes = self._read("volumes", VOLUMES_SQL)
        if volumes:
            snapshot.volumes = [DatabaseVolume(**row) for row in volumes]

        io = self._read("io", IO_SQL)
        if io:
            snapshot.io = DatabaseIoSample(
                started_ticks=io[0]["started_ticks"],
                sampled_ticks=io[0]["sampled_ticks"],
                files=[
                    DatabaseIoFile(
                        row["file_id"], row["kind"], row["reads"], row["read_stall_ms"],
                        row["writes"], row["write_stall_ms"],
                    )
                    for row in io
                ],
            )

        # Without server permission SQL Server can return only the monitor's own session.
        if can_view_activity:
            activity = self._read("activity", ACTIVITY_SQL)
            if activity is not None:
                snapshot.activity = DatabaseActivity(
                    active_count=activity[0]["active_count"] if activity else 0,
                    blocked_count=activity[0]["blocked_count"] if activity else 0,
                    requests=[
                        DatabaseRequest(
                            row["session_id"], row["request_id"], row["blocking_session_id"], row["command"],
                            row["wait_type"], row["wait_ms"], row["elapsed_ms"], row["cpu_ms"],
                        )
                        for row in activity
                    ],
                )
        return snapshot
