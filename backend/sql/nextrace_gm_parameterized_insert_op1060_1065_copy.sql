SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
SET LOCK_TIMEOUT 3000;

DECLARE @Action varchar(8) = 'PREVIEW';
DECLARE @BaselineHash binary(32) = 0x9F66164D31765A65FF13E84FEB49CB22C2E08BAA0C836AF6FF572015F836C2E2;
DECLARE @CreateHeader nvarchar(100) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @AlterHeader nvarchar(100) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @BaselineGate nvarchar(160) = N'IF @StationOP IN (1000, 1005, 1010, 1015, 1020, 1025, 1030, 1040, 1045, 1050, 1055, 1100, 1105) AND @Debug = 0';
DECLARE @CandidateGate nvarchar(160) = N'IF @StationOP IN (1000, 1005, 1010, 1015, 1020, 1025, 1030, 1040, 1045, 1050, 1055, 1060, 1065, 1100, 1105) AND @Debug = 0';

IF DB_NAME() NOT LIKE N'NexTrace[_]GM[_]ParamLab[_]%'
    THROW 51060, 'This rehearsal requires an isolated GM parameterization copy.', 1;

IF @Action IS NULL OR @Action NOT IN ('PREVIEW', 'APPLY', 'ROLLBACK') OR @@TRANCOUNT <> 0
    THROW 51061, 'Use PREVIEW, APPLY, or ROLLBACK in a dedicated connection.', 1;

DECLARE @ProcedureId int = OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC', N'P');
DECLARE @Installed nvarchar(max);
SELECT @Installed = REPLACE(m.definition COLLATE Latin1_General_100_BIN2, @AlterHeader, @CreateHeader)
FROM sys.sql_modules m WITH (NOLOCK)
WHERE m.object_id = @ProcedureId AND m.uses_ansi_nulls = 1 AND m.uses_quoted_identifier = 1;

DECLARE @Baseline nvarchar(max) = REPLACE(@Installed COLLATE Latin1_General_100_BIN2, @CandidateGate, @BaselineGate);
DECLARE @Position int = CHARINDEX(@BaselineGate, @Baseline COLLATE Latin1_General_100_BIN2);
IF @Baseline IS NULL OR HASHBYTES('SHA2_256', @Baseline) <> @BaselineHash OR @Position = 0
   OR CHARINDEX(@BaselineGate, @Baseline COLLATE Latin1_General_100_BIN2, @Position + LEN(@BaselineGate)) > 0
    THROW 51062, 'The installed GM parser differs from the reviewed assembly-lock version.', 1;

DECLARE @Candidate nvarchar(max) = STUFF(@Baseline, @Position, LEN(@BaselineGate), @CandidateGate);
DECLARE @InstalledHash binary(32) = HASHBYTES('SHA2_256', @Installed);
DECLARE @CandidateHash binary(32) = HASHBYTES('SHA2_256', @Candidate);

IF @InstalledHash NOT IN (@BaselineHash, @CandidateHash)
    THROW 51063, 'The installed parser does not match either reviewed definition.', 1;

IF @Action = 'PREVIEW'
BEGIN
    SELECT @InstalledHash AS installed_hash, @BaselineHash AS baseline_hash, @CandidateHash AS candidate_hash;
    RETURN;
END;

DECLARE @Target nvarchar(max) = CASE WHEN @Action = 'APPLY' THEN @Candidate ELSE @Baseline END;
DECLARE @TargetHash binary(32) = HASHBYTES('SHA2_256', @Target);
DECLARE @TargetDdl nvarchar(max) = REPLACE(@Target COLLATE Latin1_General_100_BIN2, @CreateHeader, @AlterHeader);

IF @InstalledHash <> @TargetHash
BEGIN TRY
    BEGIN TRANSACTION;
    IF HASHBYTES('SHA2_256', REPLACE(OBJECT_DEFINITION(@ProcedureId) COLLATE Latin1_General_100_BIN2,
                                     @AlterHeader, @CreateHeader)) <> @InstalledHash
        THROW 51064, 'The installed parser changed during validation.', 1;

    EXEC sys.sp_executesql @TargetDdl;

    IF HASHBYTES('SHA2_256', REPLACE(OBJECT_DEFINITION(@ProcedureId) COLLATE Latin1_General_100_BIN2,
                                     @AlterHeader, @CreateHeader)) <> @TargetHash
        THROW 51065, 'The installed parser differs from the requested definition.', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT @Action AS action, @TargetHash AS installed_hash;
