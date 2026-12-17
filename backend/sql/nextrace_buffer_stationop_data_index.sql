-- SolarWinds DPA recommendation (Table Tuning Advisor, TA_BUFFER_TABLE, 2026-12-07).
-- Covers full-table-per-station scans that read DATA without a PROCESSING_ERROR
-- filter (Structure Timeline, mapping agent header scan): plan showed Clustered
-- Index Scan on PK_TA_BUFFER_TABLE instead of using the StationOP+ProcError
-- indexes, since those don't cover DATA. Projected impact 15.89%.
-- Run once per target database (NexTrace_CD6, NexTrace_GM, NexTrace_BMW).

SET LOCK_TIMEOUT 15000;
SET DEADLOCK_PRIORITY LOW;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes i WITH (NOLOCK)
    JOIN sys.index_columns ic WITH (NOLOCK) ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns c WITH (NOLOCK) ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE i.object_id = OBJECT_ID(N'dbo.TA_BUFFER_TABLE')
        AND c.name = N'StationOP' AND ic.key_ordinal = 1 AND ic.is_included_column = 0
        AND i.type IN (1, 2) AND i.is_disabled = 0 AND i.is_hypothetical = 0 AND i.has_filter = 0
        AND EXISTS (
            SELECT 1 FROM sys.index_columns ic2 WITH (NOLOCK)
            JOIN sys.columns c2 WITH (NOLOCK) ON c2.object_id = ic2.object_id AND c2.column_id = ic2.column_id
            WHERE ic2.object_id = i.object_id AND ic2.index_id = i.index_id
                AND c2.name = N'DATA' AND ic2.is_included_column = 1
        )
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_TA_BUF_StationOP_Timestamp_Data
        ON dbo.TA_BUFFER_TABLE (StationOP)
        INCLUDE ([Timestamp], [DATA])
        WITH (ONLINE = OFF, MAXDOP = 2);
END;
