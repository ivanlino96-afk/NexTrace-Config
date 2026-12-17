IF DB_NAME() <> N'NexTrace_GM'
    THROW 51000, 'This genealogy update applies only to NexTrace_GM.', 1;

DECLARE @definition nvarchar(max) = REPLACE(OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC')), NCHAR(13), N'');
DECLARE @header nvarchar(100) = N'CREATE PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @treeAnchor nvarchar(80) = N'WITH Levels(Name,Parent,Lvl,Tree) AS (';
DECLARE @rootAnchor nvarchar(150) = N'FROM       [dbo].[TA_ASSEMBLY_DEF]'
    + NCHAR(10) + N'                        WHERE     MainSerial = 1 AND Parent is NULL';
DECLARE @childAnchor nvarchar(100) = N'FROM       [dbo].[TA_ASSEMBLY_DEF] ad JOIN';
DECLARE @linkAnchor nvarchar(100) = N'@GenealogyTable gt2  ON gt2.[Name] = ad.[Parent]';

IF @definition IS NULL
    THROW 51001, 'The GM parser definition is unavailable.', 1;

IF CHARINDEX(N'@NHC1010HousingParent', @definition) > 0
BEGIN
    IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC1010Preview')) = 1 SELECT @definition AS definition;
    RETURN;
END;

IF EXISTS (
    SELECT 1 FROM (VALUES (@header), (@treeAnchor), (@rootAnchor), (@childAnchor), (@linkAnchor)) anchors(anchor)
    WHERE CHARINDEX(anchor, @definition) = 0
       OR CHARINDEX(anchor, @definition, CHARINDEX(anchor, @definition) + LEN(anchor)) > 0
)
    THROW 51002, 'The live GM parser differs from the reviewed genealogy branch.', 1;

DECLARE @treeReplacement nvarchar(max) = N'DECLARE @NHC1010HousingParent bit = 0;
                    IF @StationOP = 1010 AND @StationID = ''SD802761X16'' AND @GroupID = 3 AND @mainSN = ''UPSHF''
                        AND EXISTS (SELECT 1 FROM @SN_TABLE WHERE AssemblyName = ''HSNGM'')
                        SET @NHC1010HousingParent = 1;

                    ;WITH AssemblyParents AS (
                        SELECT Name, MainSerial,
                               CASE WHEN @NHC1010HousingParent = 1 AND Name = ''HSNGM'' AND Parent IS NULL
                                    THEN ''UPSHF'' ELSE Parent END AS Parent
                        FROM dbo.TA_ASSEMBLY_DEF
                    ), Levels(Name,Parent,Lvl,Tree) AS (';

SET @definition = REPLACE(@definition, @header, N'ALTER PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]');
SET @definition = REPLACE(@definition, @treeAnchor, @treeReplacement);
SET @definition = REPLACE(@definition, @rootAnchor, N'FROM       AssemblyParents'
    + NCHAR(10) + N'                        WHERE     MainSerial = 1 AND Parent is NULL');
SET @definition = REPLACE(@definition, @childAnchor, N'FROM       AssemblyParents ad JOIN');
SET @definition = REPLACE(@definition, @linkAnchor, N'@GenealogyTable gt2  ON gt2.[Name] =
                                CASE WHEN @NHC1010HousingParent = 1 AND ad.[Name] = ''HSNGM'' AND ad.[Parent] IS NULL
                                     THEN ''UPSHF'' ELSE ad.[Parent] END');

IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC1010Preview')) = 1
    SELECT @definition AS definition;
ELSE
    EXEC sys.sp_executesql @definition;
