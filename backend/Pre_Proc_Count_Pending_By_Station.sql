USE [NexTrace]
GO

SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

-- ===============================================================================
-- Referencia T-SQL generada por Claude para revisión y aplicación manual en SSMS.
-- Solo LECTURA. No modifica ninguna tabla. Cuenta, por StationID configurado en
-- RecordPullStations para la celda, cuantos registros hay pendientes (ID >
-- RecordPullGroups.LastRecID) en la fuente configurada en RecordPullSources.
-- Alimenta la tabla inicial del wizard de pull manual.
-- ===============================================================================

CREATE PROCEDURE [dbo].[sp_Pre_Proc_Count_Pending_By_Station]
	@Input_RecordPullGroupsID INT
AS
BEGIN

DECLARE @DB_External_Table VARCHAR(100)
DECLARE @DB_Table VARCHAR(300)
DECLARE @sqlStm AS NVARCHAR(MAX)
DECLARE @SQL_Where_Clause VARCHAR(MAX) = ''
DECLARE @ModelList VARCHAR(MAX) = ''

DECLARE @LastRecID INT
DECLARE @isStatus BIT
DECLARE @Server VARCHAR(100)
DECLARE @Username VARCHAR(100)
DECLARE @Password VARCHAR(100)
DECLARE @DataFunctions VARCHAR(100)
DECLARE @Stations VARCHAR(MAX)
DECLARE @useModel BIT
DECLARE @isExternal BIT
DECLARE @DestinationID INT

SELECT @DB_Table = QUOTENAME(RPS.Server) + '.' + QUOTENAME(RPS.[Database]) + '.' + QUOTENAME(RPS.[Schema]) + '.' + QUOTENAME(RPS.[Table])
		,@DB_External_Table = QUOTENAME(RPS.[Database]) + '.' + QUOTENAME(RPS.[Schema]) + '.' + QUOTENAME(RPS.[Table])
		,@Server = RPS.Server
		,@Username = RPS.[Username]
		,@Password = RPS.[Password]
		,@LastRecID = LastRecID
		,@isStatus = RPS.isStatus
		,@DataFunctions = DataFunctions
		,@useModel = RPG.useModel
		,@isExternal = RPS.[External]
		,@DestinationID = RPG.DestinationID
FROM [dbo].[RecordPullGroups] AS RPG
JOIN [dbo].[RecordPullSources] AS RPS
ON RPG.SourceID = RPS.ID
JOIN [dbo].[RecordPullDestinations] AS RPD
ON RPG.DestinationID = RPD.ID
WHERE RPG.ID = @Input_RecordPullGroupsID

SELECT @Stations = STRING_AGG(StationID, ',')
FROM [dbo].[RecordPullStations]
WHERE RecordPullGroupsID = @Input_RecordPullGroupsID

IF(@Stations IS NULL OR LEN(@Stations) = 0)
BEGIN
	SELECT CAST(NULL AS VARCHAR(100)) AS [StationID], CAST(0 AS INT) AS [Pending] WHERE 1 = 0
	RETURN
END

SET @SQL_Where_Clause = 'WHERE ID > ' + CONVERT(VARCHAR, ISNULL(@LastRecID, 0))

IF(LEN(@DataFunctions) > 0)
BEGIN
	SET @SQL_Where_Clause = @SQL_Where_Clause + ' and DataFunction in '
	SET @DataFunctions = [dbo].[udf_AddQuotesBeforeAndAfterComma](@DataFunctions)
	SET @SQL_Where_Clause = @SQL_Where_Clause + '(' + CHAR(39) + @DataFunctions + CHAR(39) + ')'
END

DECLARE @QuotedStations VARCHAR(MAX) = [dbo].[udf_AddQuotesBeforeAndAfterComma](@Stations)
SET @SQL_Where_Clause = @SQL_Where_Clause + ' AND StationID IN (' + CHAR(39) + @QuotedStations + CHAR(39) + ')'

IF(@useModel = 1)
BEGIN
	SELECT @ModelList = STRING_AGG('''' + model + '''', ', ')
	FROM [dbo].[RecordPullModels]
	WHERE DestinationID = @DestinationID

	IF(LEN(@ModelList) > 0)
	BEGIN
		SET @SQL_Where_Clause = @SQL_Where_Clause + ' AND ( '
		SET @SQL_Where_Clause = @SQL_Where_Clause + '
			SUBSTRING(Model,1, IIF(CHARINDEX(''-'',Model,1) > 0, CHARINDEX(''-'',Model,1)-1, LEN(Model))) IN (' + @ModelList + ')
			OR SUBSTRING(Model,1, IIF(CHARINDEX('' '',Model,1) > 0, CHARINDEX('' '',Model,1)-1, LEN(Model))) IN (' + @ModelList + ')
			OR SUBSTRING(Model,1, IIF(CHARINDEX(''_'',Model,1) > 0, CHARINDEX(''_'',Model,1)-1, LEN(Model))) IN (' + @ModelList + ')
			OR Model IN (' + @ModelList + ')'
		SET @SQL_Where_Clause = @SQL_Where_Clause + ')'
	END
END

IF(@isExternal = 0)
BEGIN
	SET @sqlStm = N'
	SELECT StationID, COUNT(*) AS Pending
	FROM ' + @DB_Table + ' WITH(NOLOCK) ' +
	@SQL_Where_Clause + '
	GROUP BY StationID
	ORDER BY StationID'

	EXECUTE sp_executesql @sqlStm
END
ELSE
BEGIN
	SET @sqlStm = N'
	SELECT StationID, COUNT(*) AS Pending
	FROM OPENROWSET(''SQLNCLI'', ''Server=' + @Server + ';UID=' + @Username + ';Pwd=' + @Password + ''',
		 ''SELECT StationID FROM ' + @DB_External_Table + ' WITH(NOLOCK) ' +
			REPLACE(@SQL_Where_Clause, '''', '''''') + ''') AS ExtSrc
	GROUP BY StationID
	ORDER BY StationID'

	EXECUTE sp_executesql @sqlStm
END

END
GO
