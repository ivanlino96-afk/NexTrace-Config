-- SolarWinds DPA recommendation (Table Tuning Advisor, TA_BUFFER_TABLE, 2026-12-08).
-- SQL 4202092052 (live drain stats / pending counts, endpoints.py: station-live-stats,
-- drain progress) filters StationOP = ? AND Timestamp >= ? AND Timestamp < ?, grouped
-- by PROCESSING_ERROR. The existing IX_TA_BUF_StationOP_StationID_ProcError keys on
-- (StationOP, StationID) with Timestamp only INCLUDE'd, so the seek on StationOP can't
-- narrow by Timestamp range: DPA flags it "Predicate - partial index" (residual filter
-- scans every row for that station). Timestamp as the second key column lets the seek
-- narrow to the exact range.
-- Run once per target database (NexTrace_CD6, NexTrace_GM, NexTrace_BMW).

SET LOCK_TIMEOUT 15000;
SET DEADLOCK_PRIORITY LOW;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes i WITH (NOLOCK)
    WHERE i.object_id = OBJECT_ID(N'dbo.TA_BUFFER_TABLE')
        AND i.name = N'IX_TA_BUF_StationOP_Timestamp_ProcError'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_TA_BUF_StationOP_Timestamp_ProcError
        ON dbo.TA_BUFFER_TABLE (StationOP, [Timestamp])
        INCLUDE ([PROCESSING_ERROR])
        WITH (ONLINE = OFF, MAXDOP = 2);
END;
