SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

IF DB_NAME() NOT LIKE N'NexTrace[_]GM[_]EntLab[_]Candidate[_]%'
    THROW 51100, 'The component move rehearsal only runs in the isolated candidate copy.', 1;

DECLARE @Alter nvarchar(90) = N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @Create nvarchar(90) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @Parser nvarchar(max) = REPLACE(OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC')) COLLATE Latin1_General_100_BIN2, @Alter, @Create);
IF @Parser IS NULL OR HASHBYTES('SHA2_256', @Parser) <> 0x9F66164D31765A65FF13E84FEB49CB22C2E08BAA0C836AF6FF572015F836C2E2
    THROW 51100, 'Expected the reviewed GM parser with the current lock and insert routes.', 1;

DECLARE @ParentAnchor nvarchar(100) = N'                    -- GET Assembly_ID and Parent_Data_ID for Parent';
DECLARE @MoveAnchor nvarchar(80) = N'                    -- Check if rework';
DECLARE @EndAnchor nvarchar(100) = N'                    WHERE   gt.[Name] <> @parentSN;';
IF CHARINDEX(@ParentAnchor, @Parser) = 0 OR CHARINDEX(@MoveAnchor, @Parser) = 0 OR CHARINDEX(@EndAnchor, @Parser) = 0
    THROW 51100, 'Reviewed parser anchors are missing.', 1;

SET @Parser = REPLACE(@Parser, @ParentAnchor, N'                    DECLARE @NHCDirectRole varchar(5) = NULL;
                    IF @Debug = 0 AND @mainSN = ''UPSHF'' AND (SELECT COUNT(*) FROM @SN_TABLE) = 2
                    BEGIN
                        SET @NHCDirectRole = CASE
                            WHEN @StationOP = 1000 AND @GroupID = 1 AND @StationID = ''SD802387X16'' THEN ''INRNG''
                            WHEN @StationOP = 1010 AND @GroupID = 3 AND @StationID = ''SD802761X16'' THEN ''HSNGM''
                            WHEN @StationOP = 1015 AND @GroupID = 4 AND @StationID = ''SD802762X15'' THEN ''LWSHF''
                        END;
                        IF @NHCDirectRole IS NOT NULL AND EXISTS (SELECT 1 FROM @SN_TABLE WHERE AssemblyName = @NHCDirectRole)
                            SET @parentSN = ''UPSHF'';
                        ELSE
                            SET @NHCDirectRole = NULL;
                    END;

' + @ParentAnchor);
SET @Parser = REPLACE(@Parser, @MoveAnchor, N'                    IF @NHCDirectRole IS NOT NULL
                    BEGIN
                        DECLARE @IncomingData int, @IncomingAsm int, @IncomingGroup int;
                        DECLARE @IncomingLink int, @IncomingParent int, @IncomingLinks int;
                        DECLARE @OutgoingData int, @OutgoingAsm int, @OutgoingLink int, @OutgoingLinks int, @OutgoingParent int;
                        DECLARE @DetachedGroup int;
                        DECLARE @Moved TABLE (
                            Side char(1) NOT NULL, DataId int NOT NULL, AsmRowId int NOT NULL,
                            PRIMARY KEY (DataId), UNIQUE (AsmRowId)
                        );

                        SELECT @IncomingAsm = Asm_ID, @IncomingGroup = Assembly_ID
                        FROM @SN_TABLE WHERE AssemblyName = @NHCDirectRole;
                        SELECT @IncomingData = id FROM dbo._GEN_DATA WHERE Asm_ID = @IncomingAsm;
                        SELECT @IncomingLinks = COUNT(*), @IncomingLink = MAX(id), @IncomingParent = MAX(Parent_Data_ID)
                        FROM dbo._GEN_ASSEMBLY WHERE Data_ID = @IncomingData AND MainSerial = 1 AND Active = 1;
                        IF @Parent_Data_ID IS NULL OR @Assembly_ID IS NULL OR @IncomingLinks <> 1 OR @IncomingData = @Parent_Data_ID
                            THROW 51101, ''Scoped GM move: ambiguous or missing component identity.'', 1;

                        IF @IncomingParent > 0 AND @IncomingParent <> @Parent_Data_ID AND NOT EXISTS (
                            SELECT 1 FROM dbo._GEN_DATA d
                            JOIN dbo._ASSEMBLY_TABLE a ON a.id = d.Asm_ID
                            WHERE d.id = @IncomingParent AND a.Assembly_ID = @IncomingGroup
                        )
                            THROW 51102, ''Scoped GM move: the existing component parent is outside its assembly.'', 1;

                        SELECT @OutgoingAsm = a.id, @OutgoingData = d.id
                        FROM dbo._ASSEMBLY_TABLE a LEFT JOIN dbo._GEN_DATA d ON d.Asm_ID = a.id
                        WHERE a.Assembly_ID = @Assembly_ID AND a.Assembly_Name = @NHCDirectRole AND a.id <> @IncomingAsm;

                        IF (@OutgoingAsm IS NOT NULL OR @IncomingGroup <> @Assembly_ID
                            OR ISNULL(@IncomingParent, 0) <> @Parent_Data_ID)
                           AND EXISTS (
                               SELECT 1 FROM dbo._GEN_TRACEABILITY
                               WHERE Group_ID = @GroupID AND Serial = @Serial AND [Timestamp] > @TIMESTAMP
                           )
                            THROW 51103, ''Scoped GM move: a newer assembly operation already exists.'', 1;

                        IF @OutgoingAsm IS NOT NULL
                        BEGIN
                            SELECT @OutgoingLinks = COUNT(*), @OutgoingLink = MAX(id), @OutgoingParent = MAX(Parent_Data_ID)
                            FROM dbo._GEN_ASSEMBLY WHERE Data_ID = @OutgoingData AND Active = 1 AND MainSerial = 1;
                            -- OP 1000 explicitly scans the replacement ring. An independent ring can keep its existing edge.
                            IF @OutgoingLinks <> 1 OR (ISNULL(@OutgoingParent, 0) <> @Parent_Data_ID
                                AND NOT (@StationOP = 1000 AND @OutgoingParent IS NULL))
                                THROW 51104, ''Scoped GM move: the occupied role lacks a confirmed link to this parent.'', 1;
                            INSERT @Moved VALUES (''O'', @OutgoingData, @OutgoingAsm);
                        END;
                        INSERT @Moved VALUES (''I'', @IncomingData, @IncomingAsm);

                        -- Follow recorded parent links so unrelated members of the group stay in place.
                        WHILE 1 = 1
                        BEGIN
                            INSERT @Moved (Side, DataId, AsmRowId)
                            SELECT DISTINCT m.Side, d.id, d.Asm_ID
                            FROM @Moved m
                            JOIN dbo._GEN_ASSEMBLY g ON g.Parent_Data_ID = m.DataId AND g.Active = 1 AND g.MainSerial = 1
                            JOIN dbo._GEN_DATA d ON d.id = g.Data_ID AND d.Asm_ID IS NOT NULL
                            WHERE NOT EXISTS (SELECT 1 FROM @Moved visited WHERE visited.DataId = d.id);
                            IF @@ROWCOUNT = 0 BREAK;
                        END;

                        IF EXISTS (
                            SELECT 1 FROM @Moved m JOIN dbo._ASSEMBLY_TABLE a ON a.id = m.AsmRowId
                            WHERE a.Assembly_ID <> CASE WHEN m.Side = ''I'' THEN @IncomingGroup ELSE @Assembly_ID END
                               OR a.[Timestamp] > @TIMESTAMP
                               OR m.DataId = @Parent_Data_ID
                        ) OR EXISTS (
                            SELECT m.DataId FROM @Moved m LEFT JOIN dbo._GEN_ASSEMBLY g
                              ON g.Data_ID = m.DataId AND g.Active = 1 AND g.MainSerial = 1
                            GROUP BY m.DataId HAVING COUNT(g.id) <> 1
                        ) OR EXISTS (
                            SELECT 1 FROM @Moved m
                            JOIN dbo._GEN_ASSEMBLY g ON g.Data_ID = m.DataId AND g.Active = 1 AND g.MainSerial = 1
                            JOIN @Moved p ON p.DataId = g.Parent_Data_ID
                            WHERE p.Side <> m.Side OR m.DataId IN (@IncomingData,@OutgoingData)
                        )
                            THROW 51105, ''Scoped GM move: inconsistent, cyclic, or later component history.'', 1;

                        IF EXISTS (
                            SELECT a.Assembly_Name FROM @Moved m JOIN dbo._ASSEMBLY_TABLE a ON a.id = m.AsmRowId
                            WHERE m.Side = ''I''
                            GROUP BY a.Assembly_Name HAVING COUNT(*) > 1
                        ) OR EXISTS (
                            SELECT 1 FROM @Moved m JOIN dbo._ASSEMBLY_TABLE a ON a.id = m.AsmRowId
                            JOIN dbo._ASSEMBLY_TABLE dest ON dest.Assembly_ID = @Assembly_ID
                                AND dest.Assembly_Name = a.Assembly_Name AND dest.id <> a.id
                            WHERE m.Side = ''I'' AND NOT EXISTS (
                                SELECT 1 FROM @Moved old WHERE old.Side = ''O'' AND old.AsmRowId = dest.id
                            )
                        )
                            THROW 51106, ''Scoped GM move: an unrelated destination role would be overwritten.'', 1;

                        IF @OutgoingAsm IS NOT NULL
                        BEGIN
                            SET @DetachedGroup = NEXT VALUE FOR dbo.NHC_GM_ASSEMBLY_ID_SEQ;
                            UPDATE a SET Assembly_ID = @DetachedGroup
                            FROM dbo._ASSEMBLY_TABLE a JOIN @Moved m ON m.AsmRowId = a.id AND m.Side = ''O'';
                            IF @OutgoingParent IS NOT NULL
                            BEGIN
                                UPDATE dbo._GEN_ASSEMBLY SET Active = 0 WHERE id = @OutgoingLink;
                                INSERT dbo._GEN_ASSEMBLY (Data_ID, Parent_Data_ID, MainSerial)
                                VALUES (@OutgoingData, NULL, 1);
                            END;
                        END;

                        UPDATE a SET Assembly_ID = @Assembly_ID
                        FROM dbo._ASSEMBLY_TABLE a JOIN @Moved m ON m.AsmRowId = a.id AND m.Side = ''I''
                        WHERE a.Assembly_ID <> @Assembly_ID;

                        IF ISNULL(@IncomingParent, 0) <> @Parent_Data_ID
                        BEGIN
                            UPDATE dbo._GEN_ASSEMBLY SET Active = 0 WHERE id = @IncomingLink;
                            INSERT dbo._GEN_ASSEMBLY (Data_ID, Parent_Data_ID, MainSerial)
                            VALUES (@IncomingData, @Parent_Data_ID, 1);
                        END;
                    END
                    ELSE
                    BEGIN
' + @MoveAnchor);
SET @Parser = REPLACE(@Parser, @EndAnchor, @EndAnchor + NCHAR(10) + N'                    END;');
SET @Parser = REPLACE(@Parser, @Create, @Alter);
EXEC sys.sp_executesql @Parser;
