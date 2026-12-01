



-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>

-- Author: David Diaz
-- Date:   2025/03/05
-- Description:
--  Added GUID variables and table columns for records
--  created by Nextrace Lite application.
--
-- @ReturnDetails bit = 1 (default): emite los 2 SELECT de snapshot/timing por fila.
--   Usar @ReturnDetails = 0 en el job de SQL Agent (nadie los consume) para evitar
--   materializar/transmitir miles de filas descartadas por corrida.
-- =============================================
CREATE OR ALTER PROCEDURE [dbo].[_TA_PARSE_RESULTS]
	@TOP INT = 500,
	@ReturnDetails bit = 1
AS
BEGIN

	DECLARE @ID as int
	DECLARE @TIMESTAMP as datetime2(3)
	DECLARE @PLCID as varchar(255)
	DECLARE @StationOP as int
	DECLARE @StationID as varchar(50)
	DECLARE @DataFunction as varchar(255)
	DECLARE @Serial as varchar(150)
	DECLARE @Status as tinyint
	DECLARE @PLC_Status as varchar(20)
	DECLARE @Model as varchar(255)
	DECLARE @PN as varchar(255)
	DECLARE @COUNTER as int
	DECLARE @DATA as varchar(max)
	DECLARE @GUID UNIQUEIDENTIFIER --GUID Needed for records created by Nextrace Lite


	DECLARE @idX SMALLINT
	DECLARE @buffer TABLE (idX INT IDENTITY, ID INT, [Timestamp] DATETIME2(3), PLCID VARCHAR(255),
						   StationOP INT, StationID VARCHAR(50), DataFunction VARCHAR(255), Serial VARCHAR(150),
						   [Status] TINYINT, PLC_Status VARCHAR(20), Model VARCHAR(255), PN VARCHAR(255),
						   [Counter] INT, Data VARCHAR(MAX),[GUID] UNIQUEIDENTIFIER)
	DECLARE @processingTime DATETIME2(7);
	--debug
	DECLARE @perf TABLE (idX INT, ID INT, DurationMs INT);
	SET NOCOUNT ON;


	-- Read data from buffer table
	INSERT INTO @buffer
	SELECT TOP(@TOP) [ID],[Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],
					[Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA],[GUID]
	FROM TA_BUFFER_TABLE
	WHERE PROCESSING_ERROR = 0 --AND PREPROCESSING = 1 --NV: commented out 3/7/2025
	ORDER BY ID; --NV: Changed Timestamp to ID 3/7/2025

	-- debug: Snapshot for inspection
	IF @ReturnDetails = 1 BEGIN
	    SELECT idX, ID, [Timestamp], PLCID, StationOP, StationID, DataFunction FROM @buffer ORDER BY idX;
	END

	SET @idX = 1;
	SET @processingTime = SYSDATETIME();

	WHILE EXISTS(SELECT * FROM @buffer WHERE idX=@idX) BEGIN

		SELECT @ID=[ID], @TIMESTAMP=[Timestamp], @PLCID=[PLCID], @StationOP=[StationOP], @StationID=[StationID],
			   @DataFunction=[DataFunction], @Serial=[Serial], @Status=[Status], @PLC_Status=[PLC_Status],
			   @Model=[Model], @PN=[PN], @COUNTER=[COUNTER], @DATA=[DATA],@GUID=[Guid]
		FROM @buffer WHERE idX = @idX;
		  -- debug: measure start time for this iteration (place immediately BEFORE the EXEC)
        DECLARE @iterStart DATETIME2(7) = SYSDATETIME();

		EXEC _TA_PARSE_RESULT @ID, @TIMESTAMP, @PLCID, @StationOP, @StationID, @DataFunction,
							  @Serial, @Status, @PLC_Status, @Model, @PN, @COUNTER, @DATA,@GUID;

		  -- debug: measure duration and insert into perf table (place immediately AFTER the EXEC)
        DECLARE @iterDuration INT = DATEDIFF(MILLISECOND, @iterStart, SYSDATETIME());
        INSERT INTO @perf (idX, ID, DurationMs) VALUES (@idX, @ID, @iterDuration);


		SET @idX = @idX + 1;

	END
	 -- debug: START ADD: output per-iteration timings and summary (place after the WHILE loop)
	IF @ReturnDetails = 1 BEGIN
	    SELECT p.idX, p.ID, p.DurationMs, b.[Timestamp], b.PLCID, b.StationID, b.DataFunction
	    FROM @perf p
	    LEFT JOIN @buffer b ON p.idX = b.idX
	    ORDER BY p.idX;
	END

    DECLARE @processed INT = (SELECT COUNT(1) FROM @perf);
    DECLARE @avg DECIMAL(10,2) = CASE WHEN @processed = 0 THEN 0 ELSE (SELECT AVG(CONVERT(DECIMAL(10,2), DurationMs)) FROM @perf) END;
    DECLARE @totalElapsedMs BIGINT = DATEDIFF(MILLISECOND, @processingTime, SYSDATETIME());

    PRINT 'Processed ' + CAST(@processed AS VARCHAR(20)) + ' records.';
    PRINT 'Average time: ' + CAST(@avg AS VARCHAR(20)) + ' ms.';
    PRINT 'Total elapsed: ' + CAST(@totalElapsedMs AS VARCHAR(20)) + ' ms.';
    -- END ADD

	IF @idx > 1 BEGIN
		PRINT 'Processed ' + CAST((@idx - 1) AS VARCHAR(10)) + ' records.';
		PRINT 'Average time: ' + CAST((DATEDIFF(MILLISECOND,@processingTime,SYSDATETIME()))/(@idx - 1) AS VARCHAR(10)) + 'ms.';
	END

END
