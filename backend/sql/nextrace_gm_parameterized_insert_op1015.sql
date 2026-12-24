SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
SET LOCK_TIMEOUT 3000;
SET DEADLOCK_PRIORITY LOW;

-- LOWER_ASSY builds on VALIDATED and rolls back to its eight reviewed OPs.
DECLARE @Stage varchar(10) = 'PILOT';
DECLARE @Action varchar(8) = 'PREVIEW';
DECLARE @ProcedureId int = OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC', N'P');
DECLARE @OriginalHash binary(32) = 0xCBBD01044D0728AB4B302129D04BB3A62F723071A8051B9D18508E605730D848;
DECLARE @LowerAssemblyOriginalHash binary(32) = 0x53D2857B31F5E02BA2D135D61A86FFD1E3C6FC35AF9550FCDB59F9EB18BF5E40;
DECLARE @OriginalGate nvarchar(100) = N'IF @StationOP IN (1100, 1105) AND @Debug = 0';
DECLARE @PilotGate nvarchar(100) = N'IF @StationOP IN (1015, 1100, 1105) AND @Debug = 0';
DECLARE @ValidatedGate nvarchar(100) = N'IF @StationOP IN (1000, 1005, 1010, 1015, 1050, 1055, 1100, 1105) AND @Debug = 0';
DECLARE @LowerAssemblyGate nvarchar(120) = N'IF @StationOP IN (1000, 1005, 1010, 1015, 1020, 1040, 1045, 1050, 1055, 1100, 1105) AND @Debug = 0';
DECLARE @CreateHeader nvarchar(100) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @AlterHeader nvarchar(100) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';

IF DB_NAME() <> N'NexTrace_GM'
    THROW 51000, 'This change applies only to NexTrace_GM.', 1;

IF @Action IS NULL OR @Action NOT IN ('PREVIEW', 'APPLY', 'ROLLBACK')
    THROW 51001, 'Use PREVIEW, APPLY, or ROLLBACK.', 1;

IF @Stage IS NULL OR @Stage NOT IN ('PILOT', 'VALIDATED', 'LOWER_ASSY')
    THROW 51007, 'Use PILOT, VALIDATED, or LOWER_ASSY.', 1;

DECLARE @Installed nvarchar(max);
SELECT @Installed = REPLACE(m.definition COLLATE Latin1_General_100_BIN2, @AlterHeader, @CreateHeader)
FROM sys.sql_modules m WITH (NOLOCK)
WHERE m.object_id = @ProcedureId AND m.uses_ansi_nulls = 1 AND m.uses_quoted_identifier = 1;

IF @Installed IS NULL
    THROW 51002, 'The reviewed GM parser or its module settings are unavailable.', 1;

DECLARE @BaselineGate nvarchar(120) = CASE @Stage
    WHEN 'LOWER_ASSY' THEN @ValidatedGate WHEN 'VALIDATED' THEN @PilotGate ELSE @OriginalGate END;
DECLARE @CandidateGate nvarchar(120) = CASE @Stage
    WHEN 'LOWER_ASSY' THEN @LowerAssemblyGate WHEN 'VALIDATED' THEN @ValidatedGate ELSE @PilotGate END;
DECLARE @IsApplied bit = CASE WHEN CHARINDEX(@CandidateGate, @Installed COLLATE Latin1_General_100_BIN2) > 0
    THEN 1 ELSE 0 END;
DECLARE @InstalledGate nvarchar(120) = CASE WHEN @IsApplied = 1 THEN @CandidateGate ELSE @BaselineGate END;
DECLARE @Original nvarchar(max) = REPLACE(@Installed COLLATE Latin1_General_100_BIN2, @InstalledGate, @OriginalGate);
DECLARE @GatePosition int = CHARINDEX(@OriginalGate, @Original COLLATE Latin1_General_100_BIN2);

DECLARE @ExpectedOriginalHash binary(32) = CASE WHEN @Stage = 'LOWER_ASSY'
    THEN @LowerAssemblyOriginalHash ELSE @OriginalHash END;
IF HASHBYTES('SHA2_256', @Original) <> @ExpectedOriginalHash OR @GatePosition = 0
   OR CHARINDEX(@OriginalGate, @Original COLLATE Latin1_General_100_BIN2, @GatePosition + LEN(@OriginalGate)) > 0
    THROW 51003, 'The GM parser differs from the definition validated for this change.', 1;

DECLARE @Baseline nvarchar(max) = STUFF(@Original, @GatePosition, LEN(@OriginalGate), @BaselineGate);
DECLARE @Candidate nvarchar(max) = STUFF(@Original, @GatePosition, LEN(@OriginalGate), @CandidateGate);

IF @Action = 'PREVIEW'
BEGIN
    SELECT @Stage AS stage, @IsApplied AS already_applied,
           CONVERT(varchar(66), HASHBYTES('SHA2_256', @Candidate), 1) AS candidate_hash,
           CONVERT(varchar(66), HASHBYTES('SHA2_256', @Baseline), 1) AS baseline_hash;
    RETURN;
END;

IF (@Action = 'APPLY' AND @IsApplied = 1) OR (@Action = 'ROLLBACK' AND @IsApplied = 0)
BEGIN
    SELECT @Stage AS stage, @Action AS action, N'already_in_requested_state' AS result;
    RETURN;
END;

IF @@TRANCOUNT <> 0
    THROW 51004, 'Run this migration in a dedicated connection.', 1;

DECLARE @Target nvarchar(max) = CASE WHEN @Action = 'APPLY' THEN @Candidate ELSE @Baseline END;
DECLARE @TargetDdl nvarchar(max) = REPLACE(@Target COLLATE Latin1_General_100_BIN2, @CreateHeader, @AlterHeader);
BEGIN TRY
    BEGIN TRANSACTION;

    IF HASHBYTES('SHA2_256', REPLACE(OBJECT_DEFINITION(@ProcedureId) COLLATE Latin1_General_100_BIN2,
                                     @AlterHeader, @CreateHeader)) <> HASHBYTES('SHA2_256', @Installed)
        THROW 51005, 'The installed parser changed during validation.', 1;

    EXEC sys.sp_executesql @TargetDdl;

    IF HASHBYTES('SHA2_256', REPLACE(OBJECT_DEFINITION(@ProcedureId) COLLATE Latin1_General_100_BIN2,
                                     @AlterHeader, @CreateHeader)) <> HASHBYTES('SHA2_256', @Target)
        THROW 51006, 'The installed parser differs from the requested definition.', 1;

    COMMIT TRANSACTION;
    SELECT @Stage AS stage, @Action AS action, N'completed' AS result,
           CONVERT(varchar(66), HASHBYTES('SHA2_256', @Target), 1) AS installed_hash;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
