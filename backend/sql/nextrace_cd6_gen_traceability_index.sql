IF DB_NAME() <> N'NexTrace_CD6'
    THROW 51000, 'This index applies only to NexTrace_CD6.', 1;

SET LOCK_TIMEOUT 15000;
SET DEADLOCK_PRIORITY LOW;

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes i WITH (NOLOCK)
    JOIN sys.index_columns ic WITH (NOLOCK) ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns c WITH (NOLOCK) ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE i.object_id = OBJECT_ID(N'dbo._GEN_TRACEABILITY')
        AND c.name = N'Traceability_ID' AND ic.key_ordinal = 1
        AND i.type IN (1, 2) AND i.is_disabled = 0 AND i.is_hypothetical = 0 AND i.has_filter = 0
)
BEGIN
    CREATE NONCLUSTERED INDEX IX__GEN_TRACEABILITY_Traceability_ID
        ON dbo._GEN_TRACEABILITY (Traceability_ID)
        WITH (ONLINE = OFF, MAXDOP = 2);
END;
