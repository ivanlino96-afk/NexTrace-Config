USE [NexTrace]
GO

SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

-- ===============================================================================
-- Referencia T-SQL generada por Claude para revisión y aplicación manual en SSMS.
-- NO modifica ni depende de cambios en [dbo].[sp_Pre_Proc_Pull_Recs_By_RecID] (original, intacto).
-- Diferencia clave vs el original: filtra por UN SOLO @Input_StationID (no por
-- la lista completa de RecordPullStations de la celda) y NUNCA actualiza
-- RecordPullGroups.LastRecID -- el commit del cursor se hace aparte, desde la app,
-- solo cuando el usuario lo confirma explícitamente.
-- ===============================================================================

CREATE PROCEDURE [dbo].[sp_Pre_Proc_Pull_Recs_By_Station_Manual]
	@Input_RecordPullGroupsID INT,		--ID of table that holds last recID pulled (celda)
	@Input_StationID VARCHAR(100),		--Unica estacion a mover en esta llamada
	@Input_FromRecID INT = NULL,		--Piso manual (ID > este valor). Si NULL, usa RecordPullGroups.LastRecID actual
	@Input_Debug BIT = 0
AS
BEGIN

--Variables
DECLARE @Error_MSG_Char VARCHAR(MAX)
DECLARE @Last_RecID_Processed INT = -99
DECLARE @DB_External_Table VARCHAR(100)
DECLARE @DB_Table VARCHAR(300)
DECLARE @sqlStm AS NVARCHAR(MAX)
DECLARE @SQL_Where_Clause VARCHAR(MAX) = ''
DECLARE @StartTime DATETIME2(3) = GETDATE()
DECLARE @runtime INT
DECLARE @destinationDB VARCHAR(100)
DECLARE @ModelList VARCHAR(MAX) = ''
DECLARE @SuccessfulRecords INT = 0

DECLARE @Timestamp DATETIME2(3)
DECLARE @PLCID VARCHAR(255)
DECLARE @StationID VARCHAR(100)
DECLARE @StationName VARCHAR(150)
DECLARE @StationOP INT
DECLARE @DataFunction VARCHAR(255)
DECLARE @Serial VARCHAR(150)
DECLARE @PLC_Status VARCHAR(20)
DECLARE @Model VARCHAR(255)
DECLARE @NameData VARCHAR(MAX)
DECLARE @Name VARCHAR(MAX)
DECLARE @Data VARCHAR(MAX)

DECLARE @NumRecords INT
DECLARE @LastRecID INT
DECLARE @EffectiveFromRecID INT
DECLARE @isStatus BIT
DECLARE @isNameData BIT
DECLARE @Enabled BIT
DECLARE @Server VARCHAR(100)
DECLARE @Username VARCHAR(100)
DECLARE @Password VARCHAR(100)
DECLARE @DataFunctions VARCHAR(100)
DECLARE @useModel BIT
DECLARE @isExternal BIT
DECLARE	@NameDataColumns NVARCHAR(MAX)
DECLARE @DestinationID INT

-- ===============================================================================
-- Get values from pull configuration RecordPullGroups
-- ===============================================================================

SELECT @DB_Table = QUOTENAME(RPS.Server) + '.' + QUOTENAME(RPS.[Database]) + '.' + QUOTENAME(RPS.[Schema]) + '.' + QUOTENAME(RPS.[Table])
		,@DB_External_Table = QUOTENAME(RPS.[Database]) + '.' + QUOTENAME(RPS.[Schema]) + '.' + QUOTENAME(RPS.[Table])
		,@destinationDB = RPD.[Database]
		,@Server = RPS.Server
		,@Username = RPS.[Username]
		,@Password = RPS.[Password]
		,@NumRecords = NumRecsPull
		,@LastRecID = LastRecID
		,@isStatus = RPS.isStatus
		,@isNameData = RPS.IsNameData
		,@Enabled = Enabled
		,@DataFunctions = DataFunctions
		,@useModel = RPG.useModel
		,@isExternal = RPS.[External]
		,@NameDataColumns = RPS.NameDataColumnsString
		,@DestinationID = RPG.DestinationID
FROM [dbo].[RecordPullGroups] AS RPG
JOIN [dbo].[RecordPullSources] AS RPS
ON RPG.SourceID = RPS.ID
JOIN [dbo].[RecordPullDestinations] AS RPD
ON RPG.DestinationID = RPD.ID
WHERE RPG.ID = @Input_RecordPullGroupsID

SET @EffectiveFromRecID = ISNULL(@Input_FromRecID, ISNULL(@LastRecID, 0))

IF(@Input_Debug = 1)
BEGIN
	SELECT @DB_Table AS [DB_Table],
		   @NumRecords AS [NumRecords],
		   @LastRecID AS [LastRecID],
		   @EffectiveFromRecID AS [EffectiveFromRecID],
		   @isStatus AS [isStatus],
		   @isNameData AS [isNameData],
		   @Enabled AS [Enabled],
		   @DataFunctions AS [DataFunctions],
		   @useModel AS [useModel],
		   @isExternal AS [isExternal],
		   @Username AS [Username],
		   @Password AS [Password]
END

-- ===============================================================================
-- Validar que @Input_StationID pertenece a RecordPullStations de esta celda
-- ===============================================================================
IF NOT EXISTS (
	SELECT 1 FROM [dbo].[RecordPullStations]
	WHERE RecordPullGroupsID = @Input_RecordPullGroupsID
	AND StationID = @Input_StationID
)
BEGIN
	IF(@Input_Debug = 1)
	BEGIN
		SELECT 'StationID no configurado para esta celda' AS [MSG]
	END
	RETURN
END

-- ===============================================================================
-- Create SQL Where clause that will be used in Dynamic SQL statement.
-- Filtra por UN SOLO StationID (diferencia vs el original, que usa IN (@Stations))
-- ===============================================================================
SET @SQL_Where_Clause = 'WHERE ID > ' + CONVERT(VARCHAR, @EffectiveFromRecID)

IF(LEN(@DataFunctions) > 0)
BEGIN
	SET @SQL_Where_Clause = @SQL_Where_Clause + ' and DataFunction in '
	SET @DataFunctions = [dbo].[udf_AddQuotesBeforeAndAfterComma](@DataFunctions)
	SET @SQL_Where_Clause = @SQL_Where_Clause + '(' + CHAR(39) + @DataFunctions + CHAR(39) + ')'
END

SET @SQL_Where_Clause = @SQL_Where_Clause + ' AND StationID = ' + CHAR(39) + @Input_StationID + CHAR(39)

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

IF(@Input_Debug = 1)
BEGIN
	SELECT @SQL_Where_Clause
END

-- ===============================================================================
-- if @isExternal = 0 represents databases in same server, or linked servers
-- ===============================================================================
IF(@isExternal = 0)
BEGIN
	IF(@isStatus = 0)
	BEGIN
		IF(@isNameData = 0)
		BEGIN
			SET @sqlStm = N'
			DECLARE NameData_cursor CURSOR FOR
			SELECT TOP (' + CONVERT(VARCHAR, @NumRecords) + ') ' +
				'[ID],[Timestamp],[PLCID],[StationID],[DataFunction],dbo._TA_RemoveControl_and_LogicalChars([Serial]),[Status],
				[Model],[StationName],[Name],[Data],NULL AS [NameData]
				FROM ' + @DB_Table + ' WITH(NOLOCK) ' +
				@SQL_Where_Clause + ' ORDER BY ID'
		END
		ELSE IF(@isNameData = 1)
		BEGIN
		 PRINT 'Logic to be put here for NameData column!!'
		END
	END
	ELSE IF(@isStatus = 1)
	BEGIN
		 SET @sqlStm = N'
		 DECLARE NameData_cursor CURSOR FOR
		 SELECT TOP (' + CONVERT(VARCHAR, @NumRecords) + ') ' +
			'[ID],[Timestamp],[PLCID],[StationID],[DataFunction],dbo._TA_RemoveControl_and_LogicalChars([Serial]),[Status],
			[Model],[StationName],NULL AS [Name],NULL AS [Data], ' + @NameDataColumns + ' AS [NameData]
			FROM ' + @DB_Table + ' WITH(NOLOCK) ' +
			@SQL_Where_Clause + ' ORDER BY ID'

		IF(@Input_Debug = 1)
		BEGIN
			PRINT 'NameData: ' + @NameDataColumns
			PRINT @sqlStm
		END
	END
END
ELSE IF(@isExternal = 1)
BEGIN
	SET @sqlStm = N'
	DECLARE NameData_cursor CURSOR FOR
	SELECT [ID],[Timestamp],[PLCID],[StationID],[DataFunction],dbo._TA_RemoveControl_and_LogicalChars([Serial]),[Status],
			[Model],[StationName],NULL AS [Name],NULL AS [Data], ' + @NameDataColumns + ' AS [NameData]
	FROM OPENROWSET(''SQLNCLI'', ''Server=' + @Server + ';UID=' + @Username + ';Pwd=' + @Password + ''',
		 ''SELECT TOP (' + CONVERT(VARCHAR, @NumRecords) + ') * ' +
			'FROM ' + @DB_External_Table + ' WITH(NOLOCK) ' +
			REPLACE(@SQL_Where_Clause, '''', '''''') + ' ORDER BY ID'');
	'
END

IF(@Input_Debug = 1)
BEGIN
	PRINT @sqlStm
END

-- ===========================================================================
-- Pull records from source to local
-- ===========================================================================
BEGIN TRY
	EXECUTE sp_executesql
		@sqlStm

		OPEN NameData_Cursor
		FETCH NEXT FROM NameData_cursor
		INTO @Last_RecID_Processed, @Timestamp, @PLCID, @StationID, @DataFunction, @Serial, @PLC_Status,
		@Model, @StationName, @Name, @Data, @NameData

		WHILE @@FETCH_STATUS = 0
		BEGIN
			SET @sqlStm = N'SELECT @StationOP = StationOP FROM [' + @destinationDB + '].dbo.TA_LINE_OPERATION WHERE StationID = @StationID'

			EXECUTE sp_executesql
				@sqlStm,
				N'@StationOP INT OUTPUT, @StationID VARCHAR(100)',
				@StationOP = @StationOP OUTPUT,
				@StationID = @StationID

			IF(@NameData IS NULL)
			BEGIN
				WITH NameList AS (
					SELECT Item AS Name, RowNum
					FROM dbo.udf_SplitStrings(@name, ',')
				),
				DataList AS (
					SELECT Item AS Data, RowNum
					FROM dbo.udf_SplitStrings(@data, ',')
				)
				SELECT @NameData = STRING_AGG(CONCAT(NameList.Name, ',', DataList.Data), ', ')
				FROM NameList
				JOIN DataList ON NameList.RowNum = DataList.RowNum;
			END

			IF(LEN(@NameData) > 0)
			BEGIN
				SET @NameData = LEFT(@NameData, LEN(@NameData) - 1)
			END

			IF(@Input_Debug = 1)
			BEGIN
				PRINT '@Last_RecID_Processed: ' +CONVERT(VARCHAR(20),@Last_RecID_Processed)
				PRINT '@Timestamp: ' +  convert(varchar(25), @Timestamp, 120)
				PRINT '@StationID: '  +@StationID
				PRINT '@StationOP: '  +CONVERT(VARCHAR(20),ISNULL(@StationOP, ''))
				PRINT '@DataFunction: '+ @DataFunction
				PRINT '@Serial: '  +@Serial
				PRINT '@PLC_Status: '  +@PLC_Status
				PRINT '@Model: '  +@Model
				PRINT '@StationName: '  +@StationName
				PRINT '@name: '  + ISNULL(@Name, '')
				PRINT '@data: ' + ISNULL(@Data, '')
				PRINT '@namedata: ' + ISNULL(@NameData, '')
				PRINT ''
			END

			SET @sqlStm = N'
				INSERT INTO [' + @destinationDB + '].[dbo].[TA_BUFFER_TABLE]
				(
					[Timestamp],
					[PLCID],
					[StationOP],
					[StationID],
					[DataFunction],
					[Serial],
					[Status],
					[PLC_Status],
					[Model],
					[PN],
					[COUNTER],
					[DATA]
				)
				SELECT
					@Timestamp
					,@PLCID
					,@StationOP
					,@StationID
					,@DataFunction
					,@Serial
					,IIF(@PLC_Status = ''9999'',1,0)
					,@PLC_Status
					,@Model
					,SUBSTRING(@Serial,1,8)
					,NULL
					,@NameData'
			IF(@Input_Debug = 1)
			BEGIN
				PRINT 'Good Record To Transfer'
				PRINT ''
			END
			ELSE
			BEGIN
				EXECUTE sp_executesql
					@sqlStm,
					N'@Timestamp DateTime2(3), @PLCID VARCHAR(255), @StationID VARCHAR(100), @StationOP INT, @DataFunction VARCHAR(255), @Serial VARCHAR(150), @PLC_Status VARCHAR(20),
						@Model VARCHAR(255), @NameData VARCHAR(MAX)',
					@Timestamp = @Timestamp,
					@PLCID = @PLCID,
					@StationID = @StationID,
					@StationOP = @StationOP,
					@DataFunction = @DataFunction,
					@Serial = @Serial,
					@PLC_Status = @PLC_Status,
					@Model = @Model,
					@NameData = @NameData
			END

			SET @SuccessfulRecords = @SuccessfulRecords + 1

			FETCH NEXT FROM NameData_cursor
			INTO @Last_RecID_Processed, @Timestamp, @PLCID, @StationID, @DataFunction, @Serial, @PLC_Status,
			@Model, @StationName, @Name, @Data, @NameData
		END
		CLOSE NameData_cursor
		DEALLOCATE NameData_cursor
END TRY
BEGIN CATCH
	IF(@Input_Debug = 1)
	BEGIN
		SELECT ERROR_MESSAGE()
	END

	IF(@Last_RecID_Processed <> -99)
	BEGIN
		SET @Last_RecID_Processed = @Last_RecID_Processed - 1 --Previous record that was successfully loaded
	END

	SET @Error_MSG_Char = ERROR_MESSAGE()

	IF CURSOR_STATUS('local', 'NameData_cursor') >= 0
	BEGIN
		CLOSE NameData_cursor
		DEALLOCATE NameData_cursor
	END
END CATCH

-- ===========================================================================
-- NOTA: a diferencia del SP original, aqui NUNCA se hace UPDATE a
-- RecordPullGroups.LastRecID. El commit del cursor lo hace la app aparte,
-- solo cuando el usuario confirma el barrido manual completo.
-- ===========================================================================

SET @runtime = DATEDIFF(SECOND, @StartTime, GETDATE())

DECLARE @error BIT
SET @error = IIF(@Error_MSG_Char IS NULL, 0, 1)

IF(@SuccessfulRecords = 0 AND @Error_MSG_Char IS NULL)
BEGIN
	SET @Error_MSG_Char = 'No Records Loaded!'
END

SET @Error_MSG_Char = ISNULL(@Error_MSG_Char, 'Successful Load!')

IF(@Input_Debug = 0)
BEGIN
	INSERT INTO [NexTrace].[dbo].RecordPullMessages
	(
		MSG,
		TimeStamp,
		RecordsProcessed,
		RecordPullGroupsID,
		RunTimeSeconds,
		Error
	)
	VALUES
	(
		@Error_MSG_Char + ' (Manual - StationID ' + @Input_StationID + ')',
		GETDATE(),
		@SuccessfulRecords,
		@Input_RecordPullGroupsID,
		@runtime,
		@error
	)
END

SELECT
	@SuccessfulRecords AS [SuccessfulRecords],
	IIF(@Last_RecID_Processed = -99, NULL, @Last_RecID_Processed) AS [Last_RecID_Processed],
	@Error_MSG_Char AS [MSG],
	@error AS [error],
	@runtime AS [runtime_seconds]

END
GO
