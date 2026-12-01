USE [NexTrace]
GO

/****** Object:  StoredProcedure [dbo].[sp_Pre_Proc_Pull_Recs_By_RecID]    Script Date: 04/09/2026 07:38:53 a. m. ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO













ALTER PROCEDURE [dbo].[sp_Pre_Proc_Pull_Recs_By_RecID] 
	@Input_RecordPullGroupsID INT, --ID of table that holds last recID pulled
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
DECLARE @SkippedNullSerial INT = 0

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
DECLARE @isStatus BIT
DECLARE @isNameData BIT
DECLARE @Enabled BIT
DECLARE @Server VARCHAR(100)
DECLARE @Username VARCHAR(100)
DECLARE @Password VARCHAR(100)
DECLARE @DataFunctions VARCHAR(100)
DECLARE @Stations VARCHAR(MAX)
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


IF(@Input_Debug = 1)
BEGIN
	SELECT @DB_Table AS [DB_Table], 
		   @NumRecords AS [NumRecords], 
		   @LastRecID AS [LastRecID], 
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
-- Get Stations from configuration RecordPullStations
-- ===============================================================================    

SELECT @Stations = STRING_AGG(StationID, ',')
FROM [Nextrace].[dbo].[RecordPullStations]
WHERE RecordPullGroupsID = @Input_RecordPullGroupsID

IF(@Input_Debug = 1)
BEGIN
	SELECT @Stations AS [Stations]
END

-- ===============================================================================
-- Create SQL Where clause that will be used in Dynamic SQL statement.
-- =============================================================================== 
SET @SQL_Where_Clause = 'WHERE ID > ' + CONVERT(VARCHAR, (SELECT ISNULL(@LastRecID, 0))) 

IF(LEN(@DataFunctions) > 0)
BEGIN
	SET @SQL_Where_Clause = @SQL_Where_Clause + ' and DataFunction in '
	SET @DataFunctions = [dbo].[udf_AddQuotesBeforeAndAfterComma](@DataFunctions)
	SET @SQL_Where_Clause = @SQL_Where_Clause + '(' + CHAR(39) + @DataFunctions + CHAR(39) + ')'
END

IF(LEN(@Stations) > 0) 
BEGIN
	SET @SQL_Where_Clause = @SQL_Where_Clause + ' AND StationID IN '
	SET @Stations = [dbo].[udf_AddQuotesBeforeAndAfterComma](@Stations)
	SET @SQL_Where_Clause = @SQL_Where_Clause + '(' + CHAR(39) + @Stations + CHAR(39) + ')'
END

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

IF(LEN(@Stations) > 0)
BEGIN
	-- ===============================================================================
	-- if @isExternal = 0 represents databases in same server, or linked servers
	-- ===============================================================================
	IF(@isExternal = 0)
	BEGIN
		-- ===============================================================================
		-- if isStatus = 0 represents Name/Data table
		-- ===============================================================================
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

		-- ===============================================================================
		-- if isStatus = 1 represents status table Name000,Data000,Name001,...
		-- ===============================================================================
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
	-- ===========================================================================
	-- if @isExternal = 0 represents external server/databases that need to auth
	-- ===========================================================================     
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
				IF(@Serial IS NULL OR LEN(LTRIM(RTRIM(@Serial))) = 0)
				BEGIN
					SET @SkippedNullSerial = @SkippedNullSerial + 1
					FETCH NEXT FROM NameData_cursor
					INTO @Last_RecID_Processed, @Timestamp, @PLCID, @StationID, @DataFunction, @Serial, @PLC_Status,
					@Model, @StationName, @Name, @Data, @NameData
					CONTINUE
				END

				SET @sqlStm = N'SELECT @StationOP = StationOP FROM [' + @destinationDB + '].dbo.TA_LINE_OPERATION WHERE StationID = @StationID'

				EXECUTE sp_executesql
					@sqlStm,
					N'@StationOP INT OUTPUT, @StationID VARCHAR(100)',
					@StationOP = @StationOP OUTPUT,
					@StationID = @StationID

				--If the table uses 2 separate Name/Data columns, join the data.
				IF(@NameData IS NULL)
				BEGIN
					-- Split the @name list into a table
					WITH NameList AS (
						SELECT Item AS Name, RowNum
						FROM dbo.udf_SplitStrings(@name, ',')
					),
					-- Split the @data list into a table
					DataList AS (
						SELECT Item AS Data, RowNum
						FROM dbo.udf_SplitStrings(@data, ',')
					)
					-- Combine the two lists by joining on RowNum
					SELECT @NameData = STRING_AGG(CONCAT(NameList.Name, ',', DataList.Data), ', ')
					FROM NameList
					JOIN DataList ON NameList.RowNum = DataList.RowNum;
				END

				--If the table uses multiple Name000, Data000, Name001, ... trim trailing comma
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

				--Increment number of successful records processed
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

		-- ===========================================================================
		-- Save most recent ID pulled
		-- =========================================================================== 
		IF(@Input_Debug = 0 AND @Last_RecID_Processed <> -99)
		BEGIN 
			SET @Last_RecID_Processed = @Last_RecID_Processed - 1 --Previous record that was successfully loaded

			IF(@Last_RecID_Processed <> @LastRecID)
			BEGIN
				UPDATE [NexTrace].[dbo].[RecordPullGroups] 
				SET LastRecID = @Last_RecID_Processed, LastRunTime = GETDATE()
				WHERE ID = @Input_RecordPullGroupsID
			END
		END

			SET @Last_RecID_Processed = -99

		SET @Error_MSG_Char = ERROR_MESSAGE()

		CLOSE NameData_cursor
		DEALLOCATE NameData_cursor
	END CATCH

	-- ===========================================================================
	-- Save most recent ID pulled
	-- =========================================================================== 
	IF(@Input_Debug = 0 AND @Last_RecID_Processed <> -99)
	BEGIN 
		UPDATE [Nextrace].[dbo].[RecordPullGroups] 
		SET LastRecID = @Last_RecID_Processed, LastRunTime = GETDATE()
		WHERE ID = @Input_RecordPullGroupsID
	END
END
-- ===========================================================================
-- Save Message
-- =========================================================================== 
SET @runtime = DATEDIFF(SECOND, @StartTime, GETDATE())

DECLARE @error BIT

SET @Error = IIF(@Error_MSG_Char IS NULL, 0, 1)

IF(LEN(@Stations) > 0 AND @SuccessfulRecords = 0 AND @Error_MSG_Char IS NULL)
BEGIN
	SET @Error_MSG_Char = 'No Records Loaded!'
END

SET @Error_MSG_Char = ISNULL(@Error_MSG_Char, IIF(LEN(@Stations) < 0, 'No Stations Configured!', 'Successful Load!'))

IF(@SkippedNullSerial > 0)
BEGIN
	SET @Error_MSG_Char = @Error_MSG_Char + ' (Skipped ' + CONVERT(VARCHAR, @SkippedNullSerial) + ' rows with NULL/empty Serial)'
END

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
		@Error_MSG_Char, -- MSG - varchar(max)
		GETDATE(), -- TimeStamp - datetime2(3)
		@SuccessfulRecords,
		@Input_RecordPullGroupsID,
		@runtime, -- RunTimeSeconds - int
		@Error  -- Error - bit
	)
END
ELSE
BEGIN
	SELECT @Error_MSG_Char AS [MSG],
			GETDATE() AS timestamp,
			@runtime AS runtime_seconds,
			@Error AS [error]
END
END


GO


