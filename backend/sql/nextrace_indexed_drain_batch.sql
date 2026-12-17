-- Run this file in one target database at a time. PREVIEW returns the candidate DDL.
-- Use APPLY or ROLLBACK in a dedicated session after the target parser is idle.
-- BMW requires nextrace_bmw_drain_monitor_compat.sql to be installed first.
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

DECLARE @Action varchar(8) = 'PREVIEW';
DECLARE @Database sysname = DB_NAME();
DECLARE @ProcedureId int = OBJECT_ID(N'dbo._TA_PARSE_RESULTS_NHC', N'P');
DECLARE @BufferId int = OBJECT_ID(N'dbo.TA_BUFFER_TABLE', N'U');
DECLARE @ExpectedOriginalHash binary(32) = CASE @Database
    WHEN N'NexTrace_CD6' THEN 0xF01C60CA8AB524C919B172FA165CBCE0595C7602A159F1E856EB90EDF6B09119
    WHEN N'NexTrace_GM'  THEN 0x2DECF5446134456459969E7013002683E1C75D0F903211693F3F6308739B5BF1
    WHEN N'NexTrace_BMW' THEN 0xBF0702308BAB8CF9CC0169DDDC8214F8999EF5433379E7CC3AC866331B6BBFB0
END;

IF @Action IS NULL OR @Action NOT IN ('PREVIEW', 'APPLY', 'ROLLBACK')
    THROW 51000, 'Use PREVIEW, APPLY, or ROLLBACK.', 1;
IF @ExpectedOriginalHash IS NULL
    THROW 51001, 'Select NexTrace_CD6, NexTrace_GM, or NexTrace_BMW before running this migration.', 1;

DECLARE @Definition nvarchar(max);
SELECT @Definition = REPLACE(m.definition, NCHAR(13), N'')
FROM sys.sql_modules AS m WITH (NOLOCK)
WHERE m.object_id = @ProcedureId AND m.uses_ansi_nulls = 1 AND m.uses_quoted_identifier = 1;

IF @Definition IS NULL OR @BufferId IS NULL
    THROW 51002, 'The reviewed parser, module settings, or buffer table are unavailable.', 1;

DECLARE @CreateHeader nvarchar(100) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]';
DECLARE @SpacedCreateHeader nvarchar(100) = N'CREATE   PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]';
DECLARE @AlterHeader nvarchar(100) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]';
SET @Definition = REPLACE(REPLACE(@Definition COLLATE Latin1_General_100_BIN2,
    @CreateHeader, @AlterHeader), @SpacedCreateHeader, @AlterHeader);

DECLARE @Newline nchar(1) = NCHAR(10);
DECLARE @SelectColumns nvarchar(max) = REPLACE(N'    INSERT INTO @buffer
    SELECT TOP(@TOP)
        [ID],[Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],
        [Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA],[GUID]', NCHAR(13), N'');
DECLARE @DateFilters nvarchar(max) = REPLACE(N'
      AND (@DateFrom IS NULL OR [Timestamp] >= @DateFrom)
      AND (@DateTo IS NULL OR [Timestamp] < @DateTo)', NCHAR(13), N'');
DECLARE @OriginalSelector nvarchar(max) = @SelectColumns + REPLACE(N'
    FROM dbo.TA_BUFFER_TABLE
    WHERE PROCESSING_ERROR = 0
      AND (@StatOP IS NULL OR [StationOP] = @StatOP)', NCHAR(13), N'')
    + @DateFilters + @Newline + N'    ORDER BY ID;';
DECLARE @IndexedSelector nvarchar(max) = @SelectColumns + REPLACE(N'
    FROM dbo.TA_BUFFER_TABLE WITH (INDEX(IX_TA_BUF_StationOP_ProcError), FORCESEEK)
    WHERE StationOP = @StatOP AND PROCESSING_ERROR = 0
    ORDER BY ID;', NCHAR(13), N'');
-- The station/error index has no timestamp key for narrow date windows.
DECLARE @Replacement nvarchar(max) = CONCAT(
    N'    -- NHC indexed pending batch v1.', @Newline,
    N'    IF @StatOP IS NOT NULL AND @DateFrom IS NULL AND @DateTo IS NULL', @Newline,
    N'    BEGIN', @Newline, N'    ', REPLACE(@IndexedSelector, @Newline, @Newline + N'    '), @Newline,
    N'    END', @Newline,
    N'    ELSE', @Newline,
    N'    BEGIN', @Newline, N'    ', REPLACE(@OriginalSelector, @Newline, @Newline + N'    '), @Newline,
    N'    END');

DECLARE @IsApplied bit = CASE
    WHEN CHARINDEX(@Replacement, @Definition COLLATE Latin1_General_100_BIN2) > 0 THEN 1 ELSE 0 END;
DECLARE @OriginalDefinition nvarchar(max) = CASE WHEN @IsApplied = 1 THEN
    REPLACE(@Definition COLLATE Latin1_General_100_BIN2, @Replacement, @OriginalSelector) ELSE @Definition END;

IF HASHBYTES('SHA2_256', @OriginalDefinition) <> @ExpectedOriginalHash
    THROW 51003, 'The procedure differs from the reviewed definition. Review the live version before proceeding.', 1;

DECLARE @SelectorOffset int = CHARINDEX(@OriginalSelector, @OriginalDefinition COLLATE Latin1_General_100_BIN2);
IF @SelectorOffset = 0
    OR CHARINDEX(@OriginalSelector, @OriginalDefinition COLLATE Latin1_General_100_BIN2,
        @SelectorOffset + LEN(@OriginalSelector)) > 0
    THROW 51004, 'The original batch selector could not be identified uniquely.', 1;

IF @Action <> 'ROLLBACK' AND NOT EXISTS (
    SELECT 1
    FROM sys.indexes AS i WITH (NOLOCK)
    JOIN sys.index_columns AS op_key WITH (NOLOCK)
        ON op_key.object_id = i.object_id AND op_key.index_id = i.index_id AND op_key.key_ordinal = 1
    JOIN sys.columns AS op_column WITH (NOLOCK)
        ON op_column.object_id = op_key.object_id AND op_column.column_id = op_key.column_id
    JOIN sys.index_columns AS error_key WITH (NOLOCK)
        ON error_key.object_id = i.object_id AND error_key.index_id = i.index_id AND error_key.key_ordinal = 2
    JOIN sys.columns AS error_column WITH (NOLOCK)
        ON error_column.object_id = error_key.object_id AND error_column.column_id = error_key.column_id
    WHERE i.object_id = @BufferId AND i.name = N'IX_TA_BUF_StationOP_ProcError'
      AND i.type = 2 AND i.is_disabled = 0 AND i.is_hypothetical = 0 AND i.has_filter = 0
      AND op_column.name = N'StationOP' AND error_column.name = N'PROCESSING_ERROR'
)
    THROW 51005, 'The enabled StationOP/PROCESSING_ERROR index required by this migration is unavailable.', 1;

DECLARE @CandidateDefinition nvarchar(max) = STUFF(
    @OriginalDefinition, @SelectorOffset, LEN(@OriginalSelector), @Replacement);

IF @Action = 'PREVIEW'
BEGIN
    SELECT @Database AS database_name, @IsApplied AS already_applied,
        @CandidateDefinition AS candidate_definition, @OriginalDefinition AS rollback_definition;
    RETURN;
END;

IF (@Action = 'APPLY' AND @IsApplied = 1) OR (@Action = 'ROLLBACK' AND @IsApplied = 0)
BEGIN
    SELECT @Database AS database_name, @Action AS requested_action, N'already_in_requested_state' AS result;
    RETURN;
END;

IF @@TRANCOUNT <> 0
    THROW 51006, 'Run the migration in a dedicated connection without an open transaction.', 1;

DECLARE @TargetDefinition nvarchar(max) = CASE WHEN @Action = 'APPLY' THEN @CandidateDefinition ELSE @OriginalDefinition END;
DECLARE @InstalledDefinition nvarchar(max);
SET LOCK_TIMEOUT 3000;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;
    EXEC sys.sp_executesql @TargetDefinition;

    SET @InstalledDefinition = REPLACE(OBJECT_DEFINITION(@ProcedureId), NCHAR(13), N'');
    SET @InstalledDefinition = REPLACE(REPLACE(@InstalledDefinition COLLATE Latin1_General_100_BIN2,
        @CreateHeader, @AlterHeader), @SpacedCreateHeader, @AlterHeader);

    IF @InstalledDefinition IS NULL
       OR HASHBYTES('SHA2_256', @InstalledDefinition) <> HASHBYTES('SHA2_256', @TargetDefinition)
        THROW 51007, 'The installed definition does not match the requested version.', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT @Database AS database_name, @Action AS requested_action, N'completed' AS result;
