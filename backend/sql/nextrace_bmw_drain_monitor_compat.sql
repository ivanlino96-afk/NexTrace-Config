-- Apply this before nextrace_indexed_drain_batch.sql in NexTrace_BMW.
-- Roll back the indexed selector first if both migrations have been installed.
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

DECLARE @Action varchar(8) = 'PREVIEW';
DECLARE @OriginalHash binary(32) = 0x0BAADBCEFED114A47224524C203CA5472CD77B69900C9F693634736F9A285272;
DECLARE @CompatibleHash binary(32) = 0xBF0702308BAB8CF9CC0169DDDC8214F8999EF5433379E7CC3AC866331B6BBFB0;

IF DB_NAME() <> N'NexTrace_BMW'
    THROW 51000, 'Select NexTrace_BMW before running this migration.', 1;
IF @Action IS NULL OR @Action NOT IN ('PREVIEW', 'APPLY', 'ROLLBACK')
    THROW 51001, 'Use PREVIEW, APPLY, or ROLLBACK.', 1;

DECLARE @ProcedureId int = OBJECT_ID(N'dbo._TA_PARSE_RESULTS_NHC', N'P');
DECLARE @CreateHeader nvarchar(100) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]';
DECLARE @AlterHeader nvarchar(100) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]';
DECLARE @Definition nvarchar(max);
SELECT @Definition = REPLACE(REPLACE(m.definition COLLATE Latin1_General_100_BIN2, NCHAR(13), N''),
    @CreateHeader, @AlterHeader)
FROM sys.sql_modules AS m WITH (NOLOCK)
WHERE m.object_id = @ProcedureId AND m.uses_ansi_nulls = 1 AND m.uses_quoted_identifier = 1;

DECLARE @LiveHash binary(32) = HASHBYTES('SHA2_256', @Definition);
IF @LiveHash IS NULL OR @LiveHash NOT IN (@OriginalHash, @CompatibleHash)
    THROW 51002, 'The BMW procedure differs from the reviewed definitions. Review the live version before proceeding.', 1;

DECLARE @OldSignature nvarchar(max) = REPLACE(N'    @Debug  bit = 0     -- 0 = producción (default), 1 = modo diagnóstico
AS', NCHAR(13), N'');
DECLARE @NewSignature nvarchar(max) = REPLACE(N'    @Debug  bit = 0,    -- 0 = producción (default), 1 = modo diagnóstico
    @ReturnDetails BIT = 1,
    @DateFrom DATETIME2(3) = NULL,
    @DateTo DATETIME2(3) = NULL
AS', NCHAR(13), N'');
DECLARE @OldFilter nvarchar(max) = REPLACE(N'      AND (@StatOP IS NULL OR [StationOP] = @StatOP)
    ORDER BY ID;', NCHAR(13), N'');
DECLARE @NewFilter nvarchar(max) = REPLACE(N'      AND (@StatOP IS NULL OR [StationOP] = @StatOP)
      AND (@DateFrom IS NULL OR [Timestamp] >= @DateFrom)
      AND (@DateTo IS NULL OR [Timestamp] < @DateTo)
    ORDER BY ID;', NCHAR(13), N'');
DECLARE @OldSnapshot nvarchar(max) = REPLACE(N'    SELECT idX, ID, [Timestamp], PLCID, StationOP, StationID, DataFunction, Serial, [Status]
    FROM @buffer
    ORDER BY idX;', NCHAR(13), N'');
DECLARE @NewSnapshot nvarchar(max) = REPLACE(N'    IF @ReturnDetails = 1
    BEGIN
        SELECT idX, ID, [Timestamp], PLCID, StationOP, StationID, DataFunction, Serial, [Status]
        FROM @buffer
        ORDER BY idX;
    END', NCHAR(13), N'');
DECLARE @OldTiming nvarchar(max) = N'    -- Timings por iteración';
DECLARE @NewTiming nvarchar(max) = REPLACE(N'    IF ISNULL(@ReturnDetails, 0) = 0 RETURN;

    -- Timings por iteración', NCHAR(13), N'');

DECLARE @OriginalDefinition nvarchar(max) = @Definition;
DECLARE @CompatibleDefinition nvarchar(max) = @Definition;
IF @LiveHash = @OriginalHash
BEGIN
    SET @CompatibleDefinition = REPLACE(@CompatibleDefinition COLLATE Latin1_General_100_BIN2, @OldSignature, @NewSignature);
    SET @CompatibleDefinition = REPLACE(@CompatibleDefinition COLLATE Latin1_General_100_BIN2, @OldFilter, @NewFilter);
    SET @CompatibleDefinition = REPLACE(@CompatibleDefinition COLLATE Latin1_General_100_BIN2, @OldSnapshot, @NewSnapshot);
    SET @CompatibleDefinition = REPLACE(@CompatibleDefinition COLLATE Latin1_General_100_BIN2, @OldTiming, @NewTiming);
END
ELSE
BEGIN
    SET @OriginalDefinition = REPLACE(@OriginalDefinition COLLATE Latin1_General_100_BIN2, @NewSignature, @OldSignature);
    SET @OriginalDefinition = REPLACE(@OriginalDefinition COLLATE Latin1_General_100_BIN2, @NewFilter, @OldFilter);
    SET @OriginalDefinition = REPLACE(@OriginalDefinition COLLATE Latin1_General_100_BIN2, @NewSnapshot, @OldSnapshot);
    SET @OriginalDefinition = REPLACE(@OriginalDefinition COLLATE Latin1_General_100_BIN2, @NewTiming, @OldTiming);
END;

IF HASHBYTES('SHA2_256', @OriginalDefinition) <> @OriginalHash
   OR HASHBYTES('SHA2_256', @CompatibleDefinition) <> @CompatibleHash
    THROW 51003, 'The migration did not generate the reviewed BMW definitions.', 1;

IF @Action = 'PREVIEW'
BEGIN
    SELECT DB_NAME() AS database_name, @CompatibleDefinition AS candidate_definition, @OriginalDefinition AS rollback_definition;
    RETURN;
END;

DECLARE @TargetHash binary(32) = CASE WHEN @Action = 'APPLY' THEN @CompatibleHash ELSE @OriginalHash END;
IF @LiveHash = @TargetHash
BEGIN
    SELECT DB_NAME() AS database_name, @Action AS requested_action, N'already_in_requested_state' AS result;
    RETURN;
END;
IF @@TRANCOUNT <> 0
    THROW 51004, 'Run the migration in a dedicated connection without an open transaction.', 1;

DECLARE @TargetDefinition nvarchar(max) = CASE WHEN @Action = 'APPLY' THEN @CompatibleDefinition ELSE @OriginalDefinition END;
DECLARE @InstalledDefinition nvarchar(max);
SET LOCK_TIMEOUT 3000;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;
    EXEC sys.sp_executesql @TargetDefinition;

    SET @InstalledDefinition = REPLACE(REPLACE(OBJECT_DEFINITION(@ProcedureId) COLLATE Latin1_General_100_BIN2,
        NCHAR(13), N''), @CreateHeader, @AlterHeader);
    IF @InstalledDefinition IS NULL OR HASHBYTES('SHA2_256', @InstalledDefinition) <> @TargetHash
        THROW 51005, 'The installed definition does not match the requested BMW version.', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT DB_NAME() AS database_name, @Action AS requested_action, N'completed' AS result;
