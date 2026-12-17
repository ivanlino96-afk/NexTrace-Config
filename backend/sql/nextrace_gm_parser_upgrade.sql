USE [NexTrace_GM];
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET LOCK_TIMEOUT 3000;
SET XACT_ABORT ON;

DECLARE @child nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC', N'P'));
DECLARE @wrapper nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULTS_NHC', N'P'));
IF @child IS NULL OR @wrapper IS NULL
    THROW 51000, 'The GM parser definitions are unavailable.', 1;

IF CHARINDEX(N'-- NHC GM traceability insert v1.', @child) > 0
    AND CHARINDEX(N'-- NHC GM summary batching v1.', @wrapper) > 0
    RETURN;

-- Apply only to the GM definitions used for parity and performance testing.
IF HASHBYTES('SHA2_256', @child) <> 0x33DC48614CDFA1967359A3F67BEDA4CB21B6DD13BAF3B2E2DDA083E9C7E27900
    OR HASHBYTES('SHA2_256', @wrapper) <> 0x89F06156C79438D9D4D8C3CCE86804CD20D11675EA112602C6C6C4CAC61973D2
    THROW 51001, 'The GM parser changed since this upgrade was tested.', 1;

SET @child = REPLACE(@child, CHAR(13), N'');
SET @wrapper = REPLACE(@wrapper, CHAR(13), N'');

DECLARE @childOld1 nvarchar(max) = N'            INSERT INTO @tab EXEC(@strsql)
            SELECT @inserted_Id=ID from @tab;';
DECLARE @childNew1 nvarchar(max) = N'            -- NHC GM traceability insert v1. Preserve the legacy debug and quoted-value paths.
            IF @StationOP IN (1100, 1105) AND @Debug = 0
                AND @Status IN (0, 1) AND @FTQ_FirstTime IN (0, 1) AND @FTC IN (0, 1)
                AND CHARINDEX(CHAR(39), CONCAT(@PLCID, @StationID, @DataFunction, @Serial,
                    @PLC_Status, @Model, @PN, @StationName, @FTQ_Failed_OP, @FTQ_ErrorCode,
                    @FTQ_PreviousRun, @FTQ_Result, @FTQ_Desc, @FTQ_ErrorGroup, @FTQ_UTT,
                    @OriginalSerialNumber)) = 0
                AND NOT EXISTS (
                    SELECT 1 FROM @ValuesTab
                    WHERE [Num] <= 399 AND CHARINDEX(CHAR(39), [Value]) > 0
                )
                AND NOT EXISTS (
                    SELECT 1 FROM @ValuesTab WHERE [Num] <= 399
                    GROUP BY [Num] HAVING COUNT(*) > 1
                )
            BEGIN
                DECLARE @NHCInsertColumns nvarchar(max), @NHCInsertSchema nvarchar(max);
                DECLARE @NHCInsertPayload nvarchar(max), @NHCInsertSql nvarchar(max);

                ;WITH Fields AS (
                    SELECT [Num], ROW_NUMBER() OVER (ORDER BY [Num]) - 1 AS Position
                    FROM @ValuesTab
                    WHERE [Num] <= 399
                )
                SELECT @NHCInsertColumns = STRING_AGG(
                           CONVERT(nvarchar(max), N'','' + QUOTENAME(''Data'' + [Num])), N''''
                       ) WITHIN GROUP (ORDER BY [Num]),
                       @NHCInsertSchema = STRING_AGG(
                           CONVERT(nvarchar(max), QUOTENAME(''Data'' + [Num])
                               + N'' varchar(max) ''''$.rows['' + CONVERT(nvarchar(12), Position) + N''].v''''''), N'',''
                       ) WITHIN GROUP (ORDER BY [Num])
                FROM Fields;

                IF @NHCInsertColumns IS NOT NULL
                    SET @NHCInsertPayload = N''{"rows":'' + (
                        SELECT [Value] AS v FROM @ValuesTab WHERE [Num] <= 399
                        ORDER BY [Num] FOR JSON PATH, INCLUDE_NULL_VALUES
                    ) + N''}'';

                SET @NHCInsertSql = N''
                    DECLARE @InsertedTrace table (ID int);
                    INSERT INTO dbo._TRACEABILITY (
                        [Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],
                        [PLC_Status],[Model],[PN],[StationName],[FTQ_Failed_OP],[FTQ_ErrorCode],
                        [FTQ_FirstTime],[FTQ_PreviousRun],[MasterPart]''
                        + ISNULL(@NHCInsertColumns, N'''')
                        + N'',[FTQ_Result],[FTQ_Desc],[FTQ_ErrorGroup],[FTQ_UTT],[FTC]''
                        + CASE WHEN @OriginalSerialNumber IS NULL THEN N'''' ELSE N'',[OrigSerial]'' END + N'')
                    OUTPUT inserted.ID INTO @InsertedTrace
                    SELECT @pTimestamp,@pPLCID,@pStationOP,@pStationID,@pDataFunction,@pSerial,@pStatus,
                        @pPLCStatus,@pModel,@pPN,@pStationName,@pFailedOP,@pErrorCode,
                        @pFirstTime,@pPreviousRun,@pMasterPart''
                        + ISNULL(@NHCInsertColumns, N'''')
                        + N'',@pFTQResult,@pFTQDesc,@pFTQErrorGroup,@pFTQUTT,@pFTC''
                        + CASE WHEN @OriginalSerialNumber IS NULL THEN N'''' ELSE N'',@pOrigSerial'' END
                        + CASE WHEN @NHCInsertSchema IS NULL THEN N''''
                               ELSE N'' FROM OPENJSON(@pFields) WITH ('' + @NHCInsertSchema + N'') AS Fields'' END + N'';
                    SELECT @pInsertedID = ID FROM @InsertedTrace;'';

                EXEC sys.sp_executesql @NHCInsertSql,
                    N''@pTimestamp datetime2(3), @pPLCID varchar(255), @pStationOP int,
                      @pStationID varchar(50), @pDataFunction varchar(255), @pSerial varchar(150),
                      @pStatus tinyint, @pPLCStatus varchar(20), @pModel varchar(255), @pPN varchar(255),
                      @pStationName varchar(100), @pFailedOP varchar(255), @pErrorCode varchar(255),
                      @pFirstTime tinyint, @pPreviousRun varchar(255), @pMasterPart bit,
                      @pFTQResult varchar(255), @pFTQDesc varchar(255), @pFTQErrorGroup varchar(255),
                      @pFTQUTT varchar(255), @pFTC tinyint, @pOrigSerial varchar(150),
                      @pFields nvarchar(max), @pInsertedID int OUTPUT'',
                    @pTimestamp = @TIMESTAMP, @pPLCID = @PLCID, @pStationOP = @StationOP,
                    @pStationID = @StationID, @pDataFunction = @DataFunction, @pSerial = @Serial,
                    @pStatus = @Status, @pPLCStatus = @PLC_Status, @pModel = @Model, @pPN = @PN,
                    @pStationName = @StationName, @pFailedOP = @FTQ_Failed_OP, @pErrorCode = @FTQ_ErrorCode,
                    @pFirstTime = @FTQ_FirstTime, @pPreviousRun = @FTQ_PreviousRun, @pMasterPart = @isMasterPart,
                    @pFTQResult = @FTQ_Result, @pFTQDesc = @FTQ_Desc, @pFTQErrorGroup = @FTQ_ErrorGroup,
                    @pFTQUTT = @FTQ_UTT, @pFTC = @FTC, @pOrigSerial = @OriginalSerialNumber,
                    @pFields = @NHCInsertPayload, @pInsertedID = @inserted_Id OUTPUT;
            END
            ELSE
            BEGIN
                INSERT INTO @tab EXEC(@strsql)
                SELECT @inserted_Id=ID from @tab;
            END';
SET @child = REPLACE(@child, @childOld1, @childNew1);

DECLARE @childOld2 nvarchar(max) = N'    @Debug bit = 0          -- 0 = producción (default), 1 = modo diagnóstico';
DECLARE @childNew2 nvarchar(max) = N'    @Debug bit = 0,
    @Out_StationID varchar(50) = NULL OUTPUT,
    @Out_StationName varchar(100) = NULL OUTPUT,
    @Out_LastTimestamp datetime2(3) = NULL OUTPUT,
    @Out_SummaryTouched bit = 0 OUTPUT,
    @BatchSummary bit = 0';
SET @child = REPLACE(@child, @childOld2, @childNew2);

DECLARE @childOld3 nvarchar(max) = N'                        --NexTrace Summary Insertion
                        IF((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                                BEGIN
                                    UPDATE dbo.NexTrace_summary
                                    SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP, NexTraceProject = ''Ford'', StationName = @StationName
                                    WHERE StationID = @StationID
                                    END
                                ELSE
                                    BEGIN
                                        INSERT INTO dbo.NexTrace_summary(StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                                        VALUES (@StationID, GETDATE(), @TIMESTAMP, ''Ford'', @StationName)
                                    END
';
DECLARE @childNew3 nvarchar(max) = N'                        IF @BatchSummary = 1 AND @Debug = 0 AND @StationID IS NOT NULL AND @TIMESTAMP IS NOT NULL
                        BEGIN
                            SET @Out_StationID = @StationID;
                            SET @Out_StationName = @StationName;
                            SET @Out_LastTimestamp = @TIMESTAMP;
                            SET @Out_SummaryTouched = 1;
                        END
                        ELSE
                        BEGIN
                            IF ((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                            BEGIN
                                UPDATE dbo.NexTrace_summary
                                SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP,
                                    NexTraceProject = ''Ford'', StationName = @StationName
                                WHERE StationID = @StationID;
                            END
                            ELSE
                            BEGIN
                                INSERT INTO dbo.NexTrace_summary (StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                                VALUES (@StationID, GETDATE(), @TIMESTAMP, ''Ford'', @StationName);
                            END
                        END
';
SET @child = REPLACE(@child, @childOld3, @childNew3);

DECLARE @childOld4 nvarchar(max) = N'            --NexTrace Summary Insertion
                    IF((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                                BEGIN
                                    UPDATE dbo.NexTrace_summary
                                    SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP, NexTraceProject = ''Ford'', StationName = @StationName
                                    WHERE StationID = @StationID
                                    END
                                ELSE
                                    BEGIN
                                        INSERT INTO dbo.NexTrace_summary(StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                                        VALUES (@StationID, GETDATE(), @TIMESTAMP, ''Ford'', @StationName)
                                    END

';
DECLARE @childNew4 nvarchar(max) = N'            IF @BatchSummary = 1 AND @Debug = 0 AND @StationID IS NOT NULL AND @TIMESTAMP IS NOT NULL
            BEGIN
                SET @Out_StationID = @StationID;
                SET @Out_StationName = @StationName;
                SET @Out_LastTimestamp = @TIMESTAMP;
                SET @Out_SummaryTouched = 1;
            END
            ELSE
            BEGIN
                IF ((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                BEGIN
                    UPDATE dbo.NexTrace_summary
                    SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP,
                        NexTraceProject = ''Ford'', StationName = @StationName
                    WHERE StationID = @StationID;
                END
                ELSE
                BEGIN
                    INSERT INTO dbo.NexTrace_summary (StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                    VALUES (@StationID, GETDATE(), @TIMESTAMP, ''Ford'', @StationName);
                END
            END
';
SET @child = REPLACE(@child, @childOld4, @childNew4);

DECLARE @childOld5 nvarchar(max) = N'
                    BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE
';
DECLARE @childNew5 nvarchar(max) = N'
                    IF @GUID IS NOT NULL
                    BEGIN
                    BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE
';
SET @child = REPLACE(@child, @childOld5, @childNew5);

DECLARE @childOld6 nvarchar(max) = N'
                    END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
';
DECLARE @childNew6 nvarchar(max) = N'
                    END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
                    END
';
SET @child = REPLACE(@child, @childOld6, @childNew6);

DECLARE @childOld7 nvarchar(max) = N'
        BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE
';
DECLARE @childNew7 nvarchar(max) = N'
        IF @GUID IS NOT NULL
        BEGIN
        BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE
';
SET @child = REPLACE(@child, @childOld7, @childNew7);

DECLARE @childOld8 nvarchar(max) = N'
        END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
';
DECLARE @childNew8 nvarchar(max) = N'
        END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
        END
';
SET @child = REPLACE(@child, @childOld8, @childNew8);

SET @child = REPLACE(@child, N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]',
                       N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]');

DECLARE @wrapperOld1 nvarchar(max) = N'    DECLARE @GUID          UNIQUEIDENTIFIER;';
DECLARE @wrapperNew1 nvarchar(max) = N'    DECLARE @GUID          UNIQUEIDENTIFIER;

    -- NHC GM summary batching v1. Debug retains its per-row rollback behavior.
    DECLARE @BatchSummary bit = CASE WHEN @Debug = 0 THEN 1 ELSE 0 END;
    DECLARE @SummaryStation varchar(50), @SummaryName varchar(100);
    DECLARE @SummaryTimestamp datetime2(3), @SummaryTouched bit;
    DECLARE @SummaryRows table (
        BufferID int NOT NULL,
        StationID varchar(50) NOT NULL,
        StationName varchar(100),
        LastTimestamp datetime2(3) NOT NULL
    );';
SET @wrapper = REPLACE(@wrapper, @wrapperOld1, @wrapperNew1);

DECLARE @wrapperOld2 nvarchar(max) = N'        EXEC dbo._TA_PARSE_RESULT_NHC
            @ID, @TIMESTAMP, @PLCID, @StationOP, @StationID, @DataFunction,
            @Serial, @Status, @PLC_Status, @Model, @PN, @COUNTER, @DATA, @GUID,
            @Debug;   -- ← propaga el flag de debug al SP hijo';
DECLARE @wrapperNew2 nvarchar(max) = N'        SET @SummaryTouched = 0;
        EXEC dbo._TA_PARSE_RESULT_NHC
            @ID, @TIMESTAMP, @PLCID, @StationOP, @StationID, @DataFunction,
            @Serial, @Status, @PLC_Status, @Model, @PN, @COUNTER, @DATA, @GUID, @Debug,
            @Out_StationID = @SummaryStation OUTPUT, @Out_StationName = @SummaryName OUTPUT,
            @Out_LastTimestamp = @SummaryTimestamp OUTPUT, @Out_SummaryTouched = @SummaryTouched OUTPUT,
            @BatchSummary = @BatchSummary;

        IF @SummaryTouched = 1
            INSERT INTO @SummaryRows (BufferID, StationID, StationName, LastTimestamp)
            VALUES (@ID, @SummaryStation, @SummaryName, @SummaryTimestamp);';
SET @wrapper = REPLACE(@wrapper, @wrapperOld2, @wrapperNew2);

DECLARE @wrapperOld3 nvarchar(max) = N'    END

    IF @ReturnDetails = 1
    BEGIN
        -- Timings por iteración';
DECLARE @wrapperNew3 nvarchar(max) = N'    END

    IF EXISTS (SELECT 1 FROM @SummaryRows)
    BEGIN
        ;WITH RankedSummary AS (
            SELECT StationID, StationName, LastTimestamp,
                   ROW_NUMBER() OVER (PARTITION BY StationID ORDER BY LastTimestamp DESC, BufferID DESC) AS rn
            FROM @SummaryRows
        )
        MERGE dbo.NexTrace_summary WITH (HOLDLOCK) AS target
        USING (SELECT StationID, StationName, LastTimestamp FROM RankedSummary WHERE rn = 1) AS source
            ON target.StationID = source.StationID
        WHEN MATCHED THEN
            UPDATE SET LastUpdate = GETDATE(), LastRecordTimestamp = source.LastTimestamp,
                       NexTraceProject = ''Ford'', StationName = source.StationName
        WHEN NOT MATCHED THEN
            INSERT (StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
            VALUES (source.StationID, GETDATE(), source.LastTimestamp, ''Ford'', source.StationName);
    END

    IF @ReturnDetails = 1
    BEGIN
        -- Timings por iteración';
SET @wrapper = REPLACE(@wrapper, @wrapperOld3, @wrapperNew3);

SET @wrapper = REPLACE(@wrapper, N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]',
                       N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]');

BEGIN TRY
    BEGIN TRANSACTION;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes i WITH (NOLOCK)
        JOIN sys.index_columns ic WITH (NOLOCK) ON ic.object_id = i.object_id AND ic.index_id = i.index_id
        JOIN sys.columns c WITH (NOLOCK) ON c.object_id = ic.object_id AND c.column_id = ic.column_id
        WHERE i.object_id = OBJECT_ID(N'dbo.NexTrace_summary')
          AND i.is_unique = 1 AND i.is_disabled = 0 AND i.has_filter = 0
          AND ic.key_ordinal = 1 AND c.name = N'StationID'
          AND NOT EXISTS (
              SELECT 1 FROM sys.index_columns other WITH (NOLOCK)
              WHERE other.object_id = i.object_id AND other.index_id = i.index_id
                AND other.key_ordinal > 1
          )
    )
        CREATE UNIQUE NONCLUSTERED INDEX IX_NexTrace_summary_StationID
            ON dbo.NexTrace_summary (StationID);

    EXEC sys.sp_executesql @child;
    EXEC sys.sp_executesql @wrapper;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
