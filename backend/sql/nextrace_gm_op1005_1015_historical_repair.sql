IF DB_NAME() <> N'NexTrace_GM'
    THROW 51000, 'This parser update applies only to NexTrace_GM.', 1;

DECLARE @definition nvarchar(max) = REPLACE(OBJECT_DEFINITION(OBJECT_ID(N'dbo._TA_PARSE_RESULT_NHC')), NCHAR(13), N'');
DECLARE @header nvarchar(100) = N'PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]';
DECLARE @dedupAnchor nvarchar(100) = N'-- Check for duplicated data''s keys';
DECLARE @treeAnchor nvarchar(100) = N';WITH AssemblyParents AS (';
DECLARE @parentAnchor nvarchar(150) = N'THEN ''UPSHF'' ELSE Parent END AS Parent';
DECLARE @linkAnchor nvarchar(150) = N'THEN ''UPSHF'' ELSE ad.[Parent] END';

IF @definition IS NULL
    THROW 51001, 'The GM parser definition is unavailable.', 1;

IF CHARINDEX(N'@NHC1005RepairParent', @definition) > 0
BEGIN
    IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC10051015Preview')) = 1 SELECT @definition AS definition;
    RETURN;
END;

IF EXISTS (
    SELECT 1 FROM (VALUES (@header), (@dedupAnchor), (@treeAnchor), (@parentAnchor), (@linkAnchor)) anchors(anchor)
    WHERE CHARINDEX(anchor, @definition) = 0
       OR CHARINDEX(anchor, @definition, CHARINDEX(anchor, @definition) + LEN(anchor)) > 0
)
    THROW 51002, 'The live GM parser differs from the reviewed mapping or genealogy branches.', 1;

DECLARE @fieldAliases nvarchar(max) = N'-- Distinguish the two PLC tokens before collation-insensitive duplicate handling.
        IF @StationOP = 1005 AND @StationID = ''SD802760X17'' AND @GroupID = 2 BEGIN
            UPDATE @ret
            SET [SplitedLine] = CASE WHEN [SplitedLine] COLLATE Latin1_General_100_BIN2 = ''Part TO Part''
                                  THEN ''Part to Part (2)'' ELSE ''Part to Part (1)'' END
            WHERE [Idx] % 2 = 1 AND [SplitedLine] COLLATE Latin1_General_100_BIN2 IN (''Part to Part'', ''Part TO Part'');
        END;

        ' + @dedupAnchor;

DECLARE @scopedParents nvarchar(max) = N'DECLARE @NHC1005RepairParent bit = 0, @NHC1015RepairParent bit = 0;
                    IF @StationOP = 1005 AND @StationID = ''SD802760X17'' AND @GroupID = 2 AND @mainSN = ''LWSHF''
                        AND EXISTS (SELECT 1 FROM @SN_TABLE WHERE AssemblyName = ''INRNG'')
                        SET @NHC1005RepairParent = 1;
                    IF @StationOP = 1015 AND @StationID = ''SD802762X15'' AND @GroupID = 4 AND @mainSN = ''UPSHF''
                        AND EXISTS (SELECT 1 FROM @SN_TABLE WHERE AssemblyName = ''LWSHF'')
                        SET @NHC1015RepairParent = 1;

                    ' + @treeAnchor;

SET @definition = REPLACE(@definition, N'CREATE ' + @header, N'ALTER ' + @header);
IF CHARINDEX(N'ALTER ' + @header, @definition) = 0
    THROW 51003, 'The live procedure header differs from the reviewed GM parser.', 1;

SET @definition = REPLACE(@definition, @dedupAnchor, @fieldAliases);
SET @definition = REPLACE(@definition, @treeAnchor, @scopedParents);
SET @definition = REPLACE(@definition, @parentAnchor, N'THEN ''UPSHF''
                                    WHEN @NHC1015RepairParent = 1 AND Name = ''LWSHF'' AND Parent IS NULL THEN ''UPSHF''
                                    WHEN (@NHC1005RepairParent = 1 OR @NHC1015RepairParent = 1) AND Name = ''INRNG'' AND Parent IS NULL THEN ''LWSHF''
                                    ELSE Parent END AS Parent');
SET @definition = REPLACE(@definition, @linkAnchor, N'THEN ''UPSHF''
                                     WHEN @NHC1015RepairParent = 1 AND ad.[Name] = ''LWSHF'' AND ad.[Parent] IS NULL THEN ''UPSHF''
                                     WHEN (@NHC1005RepairParent = 1 OR @NHC1015RepairParent = 1) AND ad.[Name] = ''INRNG'' AND ad.[Parent] IS NULL THEN ''LWSHF''
                                     ELSE ad.[Parent] END');

IF TRY_CONVERT(bit, SESSION_CONTEXT(N'NHC10051015Preview')) = 1
    SELECT @definition AS definition;
ELSE
    EXEC sys.sp_executesql @definition;
