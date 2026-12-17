IF DB_NAME() <> N'NexTrace_CD6'
    THROW 51000, 'This parser update applies only to NexTrace_CD6.', 1;

DECLARE @definition nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC'));
DECLARE @header nvarchar(100) = N'CREATE   PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @anchor nvarchar(150) = N'IF dbo.isAssemblyOP(@GroupID) = ''True'' AND @FTQ_Result <> ''UTT'' BEGIN';

IF @definition IS NULL
    THROW 51001, 'The CD6 parser definition is unavailable.', 1;

IF CHARINDEX(N'@NHC1915ExistingEdge', @definition) > 0
BEGIN
    IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC1915Preview')) = 1 SELECT @definition AS definition;
    RETURN;
END;

IF CHARINDEX(@header, @definition) = 0
    OR CHARINDEX(@anchor, @definition) = 0
    OR CHARINDEX(@anchor, @definition, CHARINDEX(@anchor, @definition) + LEN(@anchor)) > 0
    THROW 51002, 'The live parser differs from the reviewed definition.', 1;

DECLARE @branch nvarchar(max) = N'
                DECLARE @NHC1915ExistingEdge int, @NHC1915Child int, @NHC1915Parent int, @NHC1915Assembly int;
                IF @StationOP = 1915 AND @StationID = ''SD802593X02'' AND @GroupID = 150 AND @mainSN = ''LDSCH''
                    AND @FTQ_Result <> ''UTT''
                    AND EXISTS (
                        SELECT 1 FROM @ValuesTab
                        WHERE DataName = ''Housing Barcode'' AND AssemblyName = ''LDSCH''
                            AND Value <> @Serial AND Value NOT IN ('''', ''NOASM'', ''REWORK'')
                    )
                    AND NOT EXISTS (
                        SELECT 1 FROM @ValuesTab WHERE AssemblyName IS NOT NULL
                            AND (DataName <> ''Housing Barcode'' OR AssemblyName <> ''LDSCH'')
                            AND Value NOT IN (''NOASM'', ''REWORK'')
                    )
                BEGIN
                    SELECT @NHC1915ExistingEdge = MIN(link.id), @NHC1915Child = MIN(child.id),
                           @NHC1915Parent = MIN(parent.id), @NHC1915Assembly = MIN(childAsm.Assembly_ID)
                    FROM dbo._ASSEMBLY_TABLE childAsm
                    JOIN dbo._GEN_DATA child ON child.Asm_ID = childAsm.id
                    JOIN dbo._GEN_ASSEMBLY link ON link.Data_ID = child.id AND link.Active = 1
                    JOIN dbo._GEN_DATA parent ON parent.id = link.Parent_Data_ID
                    JOIN dbo._ASSEMBLY_TABLE parentAsm ON parentAsm.id = parent.Asm_ID
                    WHERE childAsm.Assembly_Name = ''LDSCH'' AND childAsm.Assembly_Data = @Serial
                        AND child.Name = ''LDSCH'' AND child.Data = @Serial
                        AND link.MainSerial = 1 AND parent.Name = ''MOTSN'' AND parent.Data = @Serial
                        AND parentAsm.Assembly_Name = ''MOTSN'' AND parentAsm.Assembly_Data = @Serial
                        AND parentAsm.Assembly_ID = childAsm.Assembly_ID
                        AND NOT EXISTS (
                            SELECT 1 FROM dbo._GEN_ASSEMBLY other
                            WHERE other.Data_ID = child.id AND other.Active = 1 AND other.id <> link.id
                        )
                    HAVING COUNT_BIG(*) = 1;
                END;

                IF @NHC1915ExistingEdge IS NOT NULL BEGIN
                    -- Housing Barcode is retained in traceability. The recorded lead screw already has a verified motor link.
                    SELECT @Data_ID = @NHC1915Child, @Parent_Data_ID = @NHC1915Parent, @Assembly_ID = @NHC1915Assembly;
                    INSERT INTO @GenealogyTable (Data_ID, Name)
                    VALUES (@NHC1915Child, ''LDSCH''), (@NHC1915Parent, ''MOTSN'');
                    UPDATE @StepLog SET status = ''OK'' WHERE idx = 10;
                END ELSE ';

SET @definition = REPLACE(@definition, @header, N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]');
SET @definition = REPLACE(@definition, @anchor, @branch + @anchor);

IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC1915Preview')) = 1
    SELECT @definition AS definition;
ELSE
    EXEC sys.sp_executesql @definition;
