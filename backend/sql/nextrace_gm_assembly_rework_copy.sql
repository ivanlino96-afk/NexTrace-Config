SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

IF DB_NAME() NOT LIKE N'NexTrace[_]GM[_]AsmLab[_]%'
    THROW 51040, 'This rehearsal applies only to an isolated GM assembly copy.', 1;

DECLARE @CreateHeader nvarchar(80) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @AlterHeader nvarchar(80) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @Parser nvarchar(max) = REPLACE(
    OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC')) COLLATE Latin1_General_100_BIN2,
    @AlterHeader, @CreateHeader
);
IF @Parser IS NULL OR HASHBYTES('SHA2_256', @Parser) <> 0x4EAF81A39347AFDF03643514CE43CF73D8FF2D43E2B41F251C6675E4AE5362A1
    THROW 51041, 'The assembly copy does not contain the reviewed GM parser.', 1;

SET @Parser = REPLACE(@Parser, N'BEGIN TRAN ASSEMBLY_OPERATION;', N'BEGIN TRAN ASSEMBLY_OPERATION;

            -- Protect the membership snapshot until both the assembly and genealogy changes commit.
            DECLARE @NHCAssemblyLock int;
            EXEC @NHCAssemblyLock = sys.sp_getapplock
                @Resource = N''NHC.GM.AssemblyGenealogy'', @LockMode = N''Exclusive'',
                @LockOwner = N''Transaction'', @LockTimeout = 30000;
            IF @NHCAssemblyLock < 0
                THROW 51042, ''Could not acquire the GM assembly transaction lock.'', 1;');

SET @Parser = REPLACE(@Parser,
    N'SELECT @Assembly_ID = COALESCE(MAX(Assembly_ID)+1,1) FROM dbo._ASSEMBLY_TABLE;',
    N'SET @Assembly_ID = NEXT VALUE FOR dbo.NHC_GM_ASSEMBLY_ID_SEQ;');
SET @Parser = REPLACE(@Parser,
    N'SELECT @new_AssID = max(Assembly_ID)+1 FROM dbo._ASSEMBLY_TABLE;',
    N'SET @new_AssID = NEXT VALUE FOR dbo.NHC_GM_ASSEMBLY_ID_SEQ;');

SET @Parser = REPLACE(@Parser, N'INSERT INTO dbo._ASSEMBLY_TABLE (Assembly_Name, Assembly_Data, [Timestamp]) OUTPUT inserted.id INTO @id_T',
    N'DELETE FROM @id_T;
                        SET @Assembly_ID = NEXT VALUE FOR dbo.NHC_GM_ASSEMBLY_ID_SEQ;
                        INSERT INTO dbo._ASSEMBLY_TABLE (Assembly_ID, Assembly_Name, Assembly_Data, [Timestamp]) OUTPUT inserted.id INTO @id_T');
SET @Parser = REPLACE(@Parser, N'VALUES (@mainSN, @Serial, @TIMESTAMP);', N'VALUES (@Assembly_ID, @mainSN, @Serial, @TIMESTAMP);');
SET @Parser = REPLACE(@Parser, N'-- Save Assembly_ID to Assembly_ID', N'');
SET @Parser = REPLACE(@Parser, N'SELECT @Assembly_ID = max(Assembly_ID)+1 FROM dbo._ASSEMBLY_TABLE;', N'');
SET @Parser = REPLACE(@Parser, N'-- Update Assembly_ID' + NCHAR(10) +
    N'                        UPDATE dbo._ASSEMBLY_TABLE SET Assembly_ID = @Assembly_ID WHERE id = (SELECT id FROM @id_T);', N'');

SET @Parser = REPLACE(@Parser, N'@NEW_TABLE nt ON nt.Assembly_ID = at.Assembly_ID AND nt.Assembly_Name = at.Assembly_Name',
    N'@NEW_TABLE nt ON nt.id = at.id AND nt.Assembly_ID = at.Assembly_ID AND nt.Assembly_Name = at.Assembly_Name');
SET @Parser = REPLACE(@Parser, N'ROLLBACK TRAN ASSEMBLY_OPERATION;', N'IF XACT_STATE() <> 0 ROLLBACK TRAN ASSEMBLY_OPERATION;');

DECLARE @NextAssemblyId bigint;
BEGIN TRY
    BEGIN TRANSACTION;
    SELECT @NextAssemblyId = COALESCE(MAX(CONVERT(bigint, Assembly_ID)), 0) + 1 FROM dbo._ASSEMBLY_TABLE WITH (UPDLOCK, HOLDLOCK);
    IF @NextAssemblyId > 2147483647
        THROW 51043, 'No remaining integer assembly IDs.', 1;

    DECLARE @SequenceSql nvarchar(max) = N'CREATE SEQUENCE dbo.NHC_GM_ASSEMBLY_ID_SEQ AS int START WITH '
        + CONVERT(nvarchar(20), @NextAssemblyId) + N' INCREMENT BY 1 NO CYCLE CACHE 128;';
    EXEC sys.sp_executesql @SequenceSql;
    SET @Parser = REPLACE(@Parser, @CreateHeader, @AlterHeader);
    EXEC sys.sp_executesql @Parser;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
