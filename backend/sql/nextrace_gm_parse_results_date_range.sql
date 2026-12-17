USE [NexTrace_GM];
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
-- =============================================
-- Wrapper que itera el buffer y llama a _TA_PARSE_RESULT_NHC.
-- Agrega @Debug bit = 0 — se propaga al SP hijo.
-- =============================================
ALTER PROCEDURE [dbo].[_TA_PARSE_RESULTS_NHC]
    @TOP    INT = 500,
    @StatOP INT = NULL,
    @Debug  bit = 0,    -- 0 = producción (default), 1 = modo diagnóstico
    @ReturnDetails BIT = 1,
    @DateFrom DATETIME2(3) = NULL,
    @DateTo   DATETIME2(3) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ID            INT;
    DECLARE @TIMESTAMP     DATETIME2(3);
    DECLARE @PLCID         VARCHAR(255);
    DECLARE @StationOP     INT;
    DECLARE @StationID     VARCHAR(50);
    DECLARE @DataFunction  VARCHAR(255);
    DECLARE @Serial        VARCHAR(150);
    DECLARE @Status        TINYINT;
    DECLARE @PLC_Status    VARCHAR(20);
    DECLARE @Model         VARCHAR(255);
    DECLARE @PN            VARCHAR(255);
    DECLARE @COUNTER       INT;
    DECLARE @DATA          VARCHAR(MAX);
    DECLARE @GUID          UNIQUEIDENTIFIER;

    DECLARE @idX SMALLINT;
    DECLARE @buffer TABLE (
        idX           INT IDENTITY,
        ID            INT,
        [Timestamp]   DATETIME2(3),
        PLCID         VARCHAR(255),
        StationOP     INT,
        StationID     VARCHAR(50),
        DataFunction  VARCHAR(255),
        Serial        VARCHAR(150),
        [Status]      TINYINT,
        PLC_Status    VARCHAR(20),
        Model         VARCHAR(255),
        PN            VARCHAR(255),
        [Counter]     INT,
        Data          VARCHAR(MAX),
        [GUID]        UNIQUEIDENTIFIER
    );
    DECLARE @processingTime DATETIME2(7);
    DECLARE @perf TABLE (idX INT, ID INT, DurationMs INT);
    DECLARE @iterStart    DATETIME2(7);
    DECLARE @iterDuration INT;
    DECLARE @bufferCount  INT;

    -- Los límites de fecha siguen el intervalo [inicio, fin) del drenado.
    INSERT INTO @buffer
    SELECT TOP(@TOP)
        [ID],[Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],
        [Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA],[GUID]
    FROM dbo.TA_BUFFER_TABLE
    WHERE PROCESSING_ERROR = 0
      AND (@StatOP IS NULL OR [StationOP] = @StatOP)
      AND (@DateFrom IS NULL OR [Timestamp] >= @DateFrom)
      AND (@DateTo IS NULL OR [Timestamp] < @DateTo)
    ORDER BY ID;

    -- Snapshot inicial del buffer seleccionado
    IF @Debug = 1
    BEGIN
        SET @bufferCount = (SELECT COUNT(*) FROM @buffer);
        PRINT '=== BUFFER SNAPSHOT (' + CAST(@bufferCount as varchar) + ' registros) ===';
    END

    IF @ReturnDetails = 1
    BEGIN
        SELECT idX, ID, [Timestamp], PLCID, StationOP, StationID, DataFunction, Serial, [Status]
        FROM @buffer
        ORDER BY idX;
    END

    SET @idX = 1;
    SET @processingTime = SYSDATETIME();

    WHILE EXISTS(SELECT 1 FROM @buffer WHERE idX = @idX)
    BEGIN
        SELECT @ID            = [ID],
               @TIMESTAMP     = [Timestamp],
               @PLCID         = [PLCID],
               @StationOP     = [StationOP],
               @StationID     = [StationID],
               @DataFunction  = [DataFunction],
               @Serial        = [Serial],
               @Status        = [Status],
               @PLC_Status    = [PLC_Status],
               @Model         = [Model],
               @PN            = [PN],
               @COUNTER       = [Counter],
               @DATA          = [Data],
               @GUID          = [GUID]
        FROM @buffer WHERE idX = @idX;

        IF @Debug = 1
            PRINT '--- Procesando registro ' + CAST(@idX as varchar) + ' / ID=' + CAST(@ID as varchar) + ' Serial=' + ISNULL(@Serial,'NULL') + ' ---'

        SET @iterStart = SYSDATETIME();

        EXEC dbo._TA_PARSE_RESULT_NHC
            @ID, @TIMESTAMP, @PLCID, @StationOP, @StationID, @DataFunction,
            @Serial, @Status, @PLC_Status, @Model, @PN, @COUNTER, @DATA, @GUID,
            @Debug;   -- ← propaga el flag de debug al SP hijo

        SET @iterDuration = DATEDIFF(MILLISECOND, @iterStart, SYSDATETIME());
        INSERT INTO @perf (idX, ID, DurationMs) VALUES (@idX, @ID, @iterDuration);

        SET @idX = @idX + 1;
    END

    IF @ReturnDetails = 1
    BEGIN
        -- Timings por iteración
        SELECT p.idX, p.ID, p.DurationMs, b.[Timestamp], b.PLCID, b.StationID, b.DataFunction, b.Serial
        FROM @perf p
        LEFT JOIN @buffer b ON p.idX = b.idX
        ORDER BY p.idX;

        DECLARE @processed      INT            = (SELECT COUNT(1) FROM @perf);
        DECLARE @avg            DECIMAL(10,2)  = CASE WHEN @processed = 0 THEN 0 ELSE (SELECT AVG(CONVERT(DECIMAL(10,2), DurationMs)) FROM @perf) END;
        DECLARE @totalElapsedMs BIGINT         = DATEDIFF(MILLISECOND, @processingTime, SYSDATETIME());

        PRINT 'Procesados:    ' + CAST(@processed     AS VARCHAR(20)) + ' registros';
        PRINT 'Tiempo promedio: ' + CAST(@avg          AS VARCHAR(20)) + ' ms / registro';
        PRINT 'Tiempo total:  ' + CAST(@totalElapsedMs AS VARCHAR(20)) + ' ms';
    END
END
GO
