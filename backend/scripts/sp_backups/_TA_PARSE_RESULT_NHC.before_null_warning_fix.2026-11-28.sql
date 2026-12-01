
-- =============================================
-- Author:       Tomasz Rodak
-- Create date:  2013-01-01
--
-- MODIFICATION LOG:
-- [... log original preservado ...]
--
-- DEBUG MODE ADDED: 2026-07-31
--   @Debug bit = 0  → agregar al final de la firma para no romper callers posicionales
--   @Debug = 1  imprime estado intermedio con PRINT (escalares) y SELECT (tablas)
-- =============================================

CREATE   PROCEDURE [dbo].[_TA_PARSE_RESULT_NHC]
    @ID INT,
    @TIMESTAMP DATETIME2(3),
    @PLCID VARCHAR(255),
    @StationOP INT,
    @StationID VARCHAR(50),
    @DataFunction VARCHAR(255),
    @Serial VARCHAR(150),
    @Status TINYINT,
    @PLC_Status VARCHAR(20),
    @Model VARCHAR(255),
    @PN VARCHAR(255),
    @COUNTER INT,
    @DATA VARCHAR(MAX),
    @GUID UNIQUEIDENTIFIER, -- GUID Needed for records created by Nextrace Lite
    @Debug bit = 0          -- 0 = producción (default), 1 = modo diagnóstico
AS
BEGIN

    SET NOCOUNT ON;

    DECLARE @msg varchar(max);
    DECLARE @strsql varchar(max);
    DECLARE @strsql2 varchar(max);
    DECLARE @strsql_EXT varchar(max);
    DECLARE @strsql2_EXT varchar(max);
    DECLARE @REAL_COUNTER int;
    DECLARE @LineOpId int;
    DECLARE @GroupID int;
    DECLARE @StationName varchar(100);
    DECLARE @OriginalSerialNumber varchar(150);
    DECLARE @Processing_Error as int = 0;
    DECLARE @ret TABLE
        (
            Idx int PRIMARY KEY,
            SplitedLine varchar(max),
            Size as LEN(SplitedLine)
        );


    -- Assembly Table Declarations
    DECLARE @SN_TABLE as table (id int IDENTITY, AssemblyName varchar(5), SN varchar(255), Assembly_ID int, Asm_ID int);
    DECLARE @OLD_TABLE as table (id int, Assembly_ID int, Assembly_Name varchar(5), Assembly_Data varchar(255), [Timestamp] datetime2(3));
    DECLARE @TYPE_TABLE as table(TypeName varchar(5), NAME_IN_TABLE varchar(10), Value varchar(1500), Value_Length int, Defined_Length tinyint, Data_ID int, flag bit);

    DECLARE @mainSN as varchar(5);
    DECLARE @parentSN as varchar(5);
    DECLARE @id_T as table(id int);
    DECLARE @Assembly_ID as int;
    DECLARE @idx as int = 1;

    DECLARE @sqlCols as varchar(max);
    DECLARE @sqlStm as nvarchar(max);
    DECLARE @sqlPrm as nvarchar(max);
    DECLARE @SqlOut as table(name varchar(100), value varchar(100));

    DECLARE @Force_UTT_Check bit;
    DECLARE @Force_EmptySerials bit;
    DECLARE @isMasterPart bit;

    DECLARE @err_sev tinyint = 11;

    -- Error message for GUID_TRACEABILITY_CROSS_REFERENCE
    DECLARE @Error_MSG_Char VARCHAR(MAX) -- New Variable
    DECLARE @PerfStart DATETIME2(7);
    DECLARE @LastStep  varchar(100) = 'INICIO';
    DECLARE @StepLog TABLE (idx tinyint, name varchar(60), status varchar(10) DEFAULT 'PENDIENTE');
    INSERT @StepLog (idx, name) VALUES
        ( 0, '0  - Parametros entrada'),
        ( 1, '1  - RFID handling'),
        ( 2, '2  - Data parsing'),
        ( 3, '3  - Station resolution'),
        ( 4, '4  - Serial validation'),
        ( 5, '5  - FTQ Step 1 (previous run)'),
        ( 6, '6  - FTQ Step 2 (Pass/Fail)'),
        ( 7, '7  - Data Mapping (ValuesTab)'),
        ( 8, '8  - FTC check'),
        ( 9, '9  - Traceability INSERT'),
        (10, '10 - Assembly Operation'),
        (11, '11 - Genealogy'),
        (12, '12 - Buffer move'),
        (13, '13 - PSM'),
        (14, '14 - Simple Alerts');

        -- GET Inserted ID
    DECLARE @tab table(id int); --Moved from middle of procedure
    DECLARE @inserted_Id int;       --Moved from middle of procedure


    -- Prepare temp table for splitted data
    CREATE TABLE #ret (
        Idx int PRIMARY KEY,
        SplittedLine varchar(max),
        Size as LEN(SplittedLine)
    );

    -- En modo debug abrimos una transacción externa para revertir todo al final
    IF @Debug = 1 BEGIN TRAN _DEBUG_WRAP

    BEGIN TRY

        -- =============================================
        -- DEBUG 0: PARAMETROS DE ENTRADA
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '==============================='
            PRINT '=== _TA_PARSE_RESULT DEBUG ==='
            PRINT '==============================='
            PRINT 'ID:           ' + CAST(@ID as varchar)
            PRINT 'Timestamp:    ' + CONVERT(varchar, @TIMESTAMP, 121)
            PRINT 'StationOP:    ' + ISNULL(CAST(@StationOP as varchar), 'NULL')
            PRINT 'StationID:    ' + ISNULL(@StationID, 'NULL')
            PRINT 'Serial:       ' + ISNULL(@Serial, 'NULL')
            PRINT 'Status:       ' + ISNULL(CAST(@Status as varchar), 'NULL')
            PRINT 'Counter:      ' + ISNULL(CAST(@COUNTER as varchar), 'NULL')
            PRINT 'Model:        ' + ISNULL(@Model, 'NULL')
            PRINT 'PN:           ' + ISNULL(@PN, 'NULL')
            PRINT 'DataFunction: ' + ISNULL(@DataFunction, 'NULL')
            PRINT 'GUID:         ' + ISNULL(CAST(@GUID as varchar(50)), 'NULL')
        END

        SET @LastStep = '0 - Parametros entrada';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 0;

        -- If RFID Module is enabled and DATA string starts with 'RFID,' prefix; try parse hex string using built-in parser
        IF (   dbo._TA_Parameter('RFID_Decode',0) = 1 ) AND (   LEFT(@DATA,5)='RFID,' ) BEGIN

            BEGIN TRY
                -- Parse RFID HEX String
                DECLARE @rfid as varchar(max);

                SELECT  @GroupID = id_GROUP
                FROM    [dbo].[TA_LINE_OPERATION]
                WHERE   [StationOP] = COALESCE(@StationOP,[StationOP])
                        AND [StationID] = COALESCE(@StationID,[StationID]);

                EXEC dbo._TA_PARSE_RFID @rfid_string = @DATA,
                                        @rfid_date = @Timestamp,
                                        @rfid_zone = @GroupID,
                                        @output = @rfid OUTPUT;
                SET @DATA = @rfid;
            END TRY
            BEGIN CATCH
                SET @msg = ERROR_MESSAGE();
                RAISERROR('RFID CONVERSION ERROR! [%s]', @err_sev, 20, @msg);
            END CATCH

            SELECT @COUNTER = NULL;

        END

        -- =============================================
        -- DEBUG 1: RFID HANDLING
        -- =============================================
        IF @Debug = 1 AND ( dbo._TA_Parameter('RFID_Decode',0) = 1 ) AND ( LEFT(@DATA,5)='RFID,' )
            PRINT '--- RFID: DATA decodificado correctamente ---'

        SET @LastStep = '1 - RFID handled';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 1;

        -- Remove control chars
        SET @DATA = dbo._TA_RemoveControlChars(@DATA);

        -- Split data string -> array
        INSERT @ret (Idx, SplitedLine)
        SELECT Id,Data
        FROM       dbo.tvf_explodeString(@DATA,DEFAULT)
        OPTION (MAXRECURSION 5000);

        SELECT @REAL_COUNTER = ISNULL(max(idx),0) FROM @ret;

        -- Check if @Counter was set / NULL for RFID and US traceability
        IF @COUNTER is NULL
            SET @COUNTER = @REAL_COUNTER / 2;

        -- Check if Counter == Data_Array.size()
        IF NOT(@COUNTER * 2 = @REAL_COUNTER) BEGIN
            RAISERROR('WRONG DATA AMOUNT! (%d*2) != %d', @err_sev, 11, @COUNTER, @REAL_COUNTER);
        END

        -- =============================================
        -- DEBUG 2: DATA PARSING
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- DATA PARSING ---'
            PRINT 'REAL_COUNTER (pares*2): ' + CAST(@REAL_COUNTER as varchar)
            PRINT 'COUNTER (pares):        ' + CAST(@COUNTER as varchar)
            SELECT 'ret_table' AS [Section], Idx, SplitedLine, Size FROM @ret ORDER BY Idx
        END

        SET @LastStep = '2 - Data parsing';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 2;

        -- IF OP was NULL
        IF @StationOP is NULL SET @StationOP = dbo._TA_GetStationOP(@StationID);

        -- IF ID was NULL
        IF @StationID is NULL SET @StationID = dbo._TA_GetStationID(@StationOP);

        -- IF Status was NULL
        IF @Status is NULL SET @Status = dbo._TA_GetBitStatus(@StationOP,@PLC_Status);

        -- GET OpId from TA_LINE_OPERATION
        SET @LineOpId = dbo._TA_GetLineOp(@StationOP);

        -- GET GroupID from TA_LINE_OPERATION
        SET @GroupID = dbo._TA_GetGroupID(@LineOpId);

        -- GET mainSN for OP
        SET @mainSN = dbo._TA_GetAssemblyName(@GroupID);

        -- Check if part is on master parts list
        SET @isMasterPart = dbo.isMasterPart(@GroupID, @Serial);

        -- Check if operation is defined in TA_LINE_OPERATION
        IF @LineOpId IS NULL BEGIN
            RAISERROR('UNDEFINED OPERATION !', @err_sev, 10);
        END

        -- Get options for Group
        SELECT @Force_UTT_Check = Force_UTT_Check, @Force_EmptySerials = Force_EmptySerials
        FROM dbo.TA_LINE_GROUP WHERE id = @GroupID

        -- =============================================
        -- DEBUG 3: STATION RESOLUTION
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- STATION RESOLUTION ---'
            PRINT 'StationOP  (resuelto): ' + ISNULL(CAST(@StationOP as varchar), 'NULL')
            PRINT 'StationID  (resuelto): ' + ISNULL(@StationID, 'NULL')
            PRINT 'LineOpId:              ' + ISNULL(CAST(@LineOpId as varchar), 'NULL')
            PRINT 'GroupID:               ' + ISNULL(CAST(@GroupID as varchar), 'NULL')
            PRINT 'mainSN:                ' + ISNULL(@mainSN, 'NULL')
            PRINT 'isMasterPart:          ' + ISNULL(CAST(@isMasterPart as varchar), 'NULL')
            PRINT 'Force_EmptySerials:    ' + ISNULL(CAST(@Force_EmptySerials as varchar), 'NULL')
            PRINT 'Force_UTT_Check:       ' + ISNULL(CAST(@Force_UTT_Check as varchar), 'NULL')
        END

        SET @LastStep = '3 - Station resolution';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 3;

        -- isValidSerial returns a 0 if the serial is empty, invalid value or invalid length
        -- Master Parts do not need to be validated; they can have non standard length.
        IF (dbo.isValidSerial(@Serial,@mainSN) = 0) AND (@isMasterPart = 0) BEGIN

            -- isValidSerial returns 0 if the Serial is empty
            -- Setting the 2nd parameter to NULL causes the serial length audit to be skipped.
            IF (   @Force_EmptySerials = 1 AND dbo.isValidSerial(@Serial,NULL) = 0 ) BEGIN
                SET @Serial = 'Empty serial ' + CONVERT(varchar, @TIMESTAMP, 121);

            -- _TA_Parameter checks to see if serial length audit is True
            END ELSE IF (   dbo._TA_Parameter('Save_invalid_serials',0) = 1 ) BEGIN
                SET @OriginalSerialNumber = @Serial;
                SET @Serial = 'Invalid serial ' + CONVERT(varchar, @TIMESTAMP, 121);
                SET @Processing_Error = -1

            END ELSE IF @Force_UTT_Check = 1 BEGIN

                DECLARE @FTQ_UTT_Reason as varchar(255);
                DECLARE @HEADER_NAME varchar(100);

                SELECT @HEADER_NAME = NAME_IN_HEADER
                FROM [dbo].[TA_LINE_OPERATION_MAPPING]
                WHERE LINE_OPERATION = @LineOpId AND NAME_IN_TABLE = (SELECT FTQ_DATA_UTT FROM [dbo].[TA_LINE_OPERATION] WHERE ID = @LineOpId);

                SELECT @FTQ_UTT_Reason = splitedline FROM @ret WHERE idx = (SELECT idx+1 FROM @ret WHERE splitedline = @HEADER_NAME);

                IF @FTQ_UTT_Reason IS NOT NULL BEGIN

                    DECLARE @EmptySerial varchar(100);

                    IF (   dbo.isValidSerial(@Serial, NULL) = 0 ) BEGIN
                        SET @OriginalSerialNumber = @Serial;
                        SET @EmptySerial = 'Empty serial ' + CONVERT(VARCHAR, @TIMESTAMP, 121);
                    END ELSE BEGIN
                        SET @EmptySerial = @Serial;
                    END

                    INSERT INTO [dbo].[_TRACEABILITY] (Timestamp,PLCID,StationOP,StationID,DataFunction,Serial,Status,
                                            PLC_Status,Model,PN,StationName,FTQ_Result,FTQ_ErrorGroup,FTQ_UTT,MasterPart,OrigSerial)
                    OUTPUT Inserted.ID INTO @tab
                    VALUES (@TIMESTAMP,@PLCID,@StationOP,@StationID,@DATAFUNCTION,@EmptySerial,0,
                            @PLC_STATUS,@MODEL,@PN,dbo._TA_GetStationName(@StationOP),'UTT','UTT',@FTQ_UTT_Reason,@isMasterPart,@OriginalSerialNumber);

                    BEGIN TRY
                        INSERT INTO TA_BUFFER_TABLE_DONE
                                ([Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA])
                        SELECT [Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA]
                        FROM TA_BUFFER_TABLE WHERE ID=@ID;

                        --NexTrace Summary Insertion
                        IF((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                                BEGIN
                                    UPDATE dbo.NexTrace_summary
                                    SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP, NexTraceProject = 'Ford', StationName = @StationName
                                    WHERE StationID = @StationID
                                    END
                                ELSE
                                    BEGIN
                                        INSERT INTO dbo.NexTrace_summary(StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                                        VALUES (@StationID, GETDATE(), @TIMESTAMP, 'Ford', @StationName)
                                    END
                        DELETE FROM TA_BUFFER_TABLE WHERE ID=@ID;
                    END TRY
                    BEGIN CATCH
                        SET @msg = ERROR_MESSAGE();
                        RAISERROR('ERROR MOVING TO BUFFER DONE! [%s]', @err_sev, 80, @msg);
                    END CATCH

                    IF @GUID IS NOT NULL BEGIN
BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE

                        --Gets ID of new Traceability record
                        SELECT @inserted_Id = MAX(ID) FROM @tab

                        --Update Traceability_ID in cross reference table
                        INSERT into [dbo].[GUID_TRACEABILITY_CROSS_REFERENCE]
                        (
                                [GUID],
                                [Traceability_ID],
                                [Buffer_ID],
                                [StationID],
                                [Serial],
                                [Timestamp],
                                [Buffer_type]
                        )
                        VALUES
                        (       @Guid,       -- GUID - uniqueidentifier
                                @inserted_Id,       -- Traceability_ID - int
                                NULL,       -- Buffer_ID - int
                                @StationID,       -- StationID - varchar(50)
                                @Serial,       -- Serial - varchar(100)
                                @TIMESTAMP,       -- Timestamp - datetime2(3)
                                1 -- Buffer_type - tinyint
                                )
                    END TRY
                    BEGIN CATCH
                        SET @Error_MSG_Char = 'Insert into GUID_TRACEABILITY_CROSS_REFERENCE failed : ' +LTRIM(RTRIM(ERROR_MESSAGE()))

                        INSERT INTO [dbo].[Pre_Proc_Asm_Messages]
                                ( [Server]
                                , [DBName]
                                , [TableName]
                                , [StationID]
                                , [Serial]
                                , [TimeStamp]
                                , [Severity]
                                , [Error_Message]
                                , [Error_MSG_Date])
                          VALUES
                                ( @@SERVERNAME
                                , DB_NAME()
                                , 'GUID_TRACEABILITY_CROSS_REFERENCE'
                                , @StationID
                                , @Serial
                                , @TimeStamp
                                , 126
                                , @Error_MSG_Char
                                , GETDATE())
                    END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
END

                    RETURN -79 --Why Exit Procedure IF @FTQ_UTT_Reason IS NOT NULL???

                END ELSE BEGIN
                    RAISERROR('Missing UTT Description!', @err_sev, 40);
                END

            END ELSE BEGIN

                SELECT @msg = 'Wrong serial length! [ Defined: ' + COALESCE(CAST(SerialLength as varchar(100)),'N/A') + ' ] <> '
                        + CAST(LEN(dbo._TA_RemoveControlChars(@Serial)) as varchar(100))
                FROM     [dbo].[TA_ASSEMBLY_DEF] WHERE Name = @mainSN;

                RAISERROR(@msg, @err_sev, 60);
            END
        END

        -- =============================================
        -- DEBUG 4: SERIAL VALIDATION
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- SERIAL VALIDATION ---'
            PRINT 'Serial final:     ' + ISNULL(@Serial, 'NULL')
            PRINT 'OrigSerial:       ' + ISNULL(@OriginalSerialNumber, 'NULL')
            PRINT 'Processing_Error: ' + CAST(@Processing_Error as varchar)
        END

        SET @LastStep = '4 - Serial validation';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 4;

        -- GET StationName
        SET @StationName = dbo._TA_GetStationName(@StationOP);

        DECLARE @i int = 0;
        DECLARE @j int = 0;
        DECLARE @num varchar(3);
        DECLARE @columnname varchar(max);
        DECLARE @columndata varchar(max);
        DECLARE @columndataSize int;
        DECLARE @isNumeric bit;
        DECLARE @Multiplier float;
        DECLARE @isFTC bit;



        --FTQ - STEP 1 - START
        DECLARE @op_GROUP as varchar(max);
        DECLARE @prevStation as varchar(255);
        DECLARE @prevTime as datetime;

        DECLARE @FTQ_Result as varchar(255);
        DECLARE @FTQ_Desc as varchar(255);
        DECLARE @FTQ_ErrorGroup as varchar(255);
        DECLARE @FTQ_UTT as varchar(255);
        DECLARE @FTQ_FirstTime as tinyint;
        DECLARE @FTQ_PreviousRun as varchar(255);
        DECLARE @FTQ_Failed_OP varchar(255);
        DECLARE @FTQ_ErrorCode varchar(255);

        DECLARE @FTQ_Data_Result as varchar(25);
        DECLARE @FTQ_Data_UTT as varchar(25);


        DECLARE @FTC as tinyint;
        DECLARE @FTC_Query nvarchar(max) = '';

        -- Check IF it was before?
        SELECT TOP 1 @prevTime=[Timestamp], @prevStation=[StationID]
        FROM [dbo].[_GEN_TRACEABILITY]
        WHERE Group_ID = @GroupID AND Serial = @Serial
        ORDER BY [Timestamp] DESC;

        IF (@prevStation is NULL) BEGIN
            SET @FTQ_FirstTime = 1;
            SET @FTQ_PreviousRun = '';
        END
        ELSE BEGIN
            SET @FTQ_FirstTime = 0;
            SET @FTQ_PreviousRun = @prevStation + '   ' + CONVERT(varchar, CONVERT(datetime, @prevTime),120);
            SET @FTC = 0;
        END

        --FTQ - STEP 1 - STOP

        -- =============================================
        -- DEBUG 5: FTQ STEP 1 - PREVIOUS RUN
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- FTQ STEP 1: PREVIOUS RUN ---'
            PRINT 'FTQ_FirstTime:   ' + CAST(@FTQ_FirstTime as varchar)
            PRINT 'FTQ_PreviousRun: ' + ISNULL(@FTQ_PreviousRun, 'NULL')
            PRINT 'prevStation:     ' + ISNULL(@prevStation, 'NULL')
            PRINT 'prevTime:        ' + ISNULL(CONVERT(varchar, @prevTime, 121), 'NULL')
        END

        SET @LastStep = '5 - FTQ Step 1 (previous run)';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 5;

        --FTQ - STEP 2 - START
        SET @FTQ_Desc = '';
        SET @FTQ_ErrorGroup = '';
        SET @FTQ_UTT = '';

        -- Test status Pass/Fail ?
        IF @Status = 1 BEGIN
            SET @FTQ_Result = 'Pass';

        END ELSE BEGIN
            -- FTQ columns
            DECLARE @Complex_FTQ bit;
            -- NOTE: @debug bit removed — conflicts with @Debug parameter (SQL Server is case-insensitive)
            --       The child SPs _TA_GetFTQ_* accept @debug as their last positional arg;
            --       we pass @Debug directly instead.

            DECLARE @Out_Result_Code int;

            -- GET FTQ columns from TA_LINE_OPERATION
            SELECT @FTQ_Data_Result=FTQ_DATA_Result, @FTQ_Data_UTT=FTQ_DATA_UTT, @Complex_FTQ=Complex_FTQ
            FROM [dbo].[TA_LINE_OPERATION]
            WHERE ID = @LineOpId;

            SET @FTQ_Result = 'Fail';

            IF (@Complex_FTQ = 'True') BEGIN
                EXEC dbo._TA_GetFTQ_Failed_OP @StationID, @Serial, @TIMESTAMP, @LineOpId,
                                             @PLC_Status, @DATA, @FTQ_Failed_OP OUTPUT,
                                             @Out_Result_Code OUTPUT, @Debug;
                EXEC dbo._TA_GetFTQ_ErrorCode @StationID, @Serial, @TIMESTAMP, @LineOpId,
                                             @PLC_Status, @DATA, @FTQ_ErrorCode OUTPUT,
                                             @Out_Result_Code OUTPUT, @Debug;
            END

        END

        --FTQ - STEP 2 - STOP

        -- =============================================
        -- DEBUG 6: FTQ STEP 2 - PASS/FAIL
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- FTQ STEP 2: PASS/FAIL ---'
            PRINT 'FTQ_Result:    ' + ISNULL(@FTQ_Result, 'NULL')
            PRINT 'FTQ_Failed_OP: ' + ISNULL(@FTQ_Failed_OP, 'NULL')
            PRINT 'FTQ_ErrorCode: ' + ISNULL(@FTQ_ErrorCode, 'NULL')
            PRINT 'Complex_FTQ:   ' + ISNULL(CAST(@Complex_FTQ as varchar), 'NULL')
        END

        SET @LastStep = '6 - FTQ Step 2 (Pass/Fail)';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 6;

        -- Prepare INSERT statement _TRACEABILITY
        SET @STRSQL = 'INSERT INTO [dbo].[_TRACEABILITY] ('
                + '[Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],'
                + '[PLC_Status],[Model],[PN],[StationName],[FTQ_Failed_OP],[FTQ_ErrorCode],[FTQ_FirstTime],'
                + '[FTQ_PreviousRun],[MasterPart]';
        SET @STRSQL2='   VALUES ('''
            + CONVERT(varchar(50), @TIMESTAMP, 121) + ''',' + COALESCE('''' + @PLCID + '''','NULL') + ','
            + CAST(@StationOP as varchar(100)) + ',''' + @StationID + ''',' + COALESCE('''' + @DataFunction + '''','NULL')
            + ',''' + @Serial + ''',' + CAST(@Status as varchar(1)) + ',' + COALESCE('''' + @PLC_Status + '''','NULL')
            + ',' + COALESCE('''' + @Model + '''','NULL') + ',' + COALESCE('''' + @PN + '''','NULL') + ','
            + COALESCE('''' + @StationName + '''','NULL') + ',' + COALESCE(''''+ @FTQ_Failed_OP +'''','NULL') + ','
            + COALESCE('''' + @FTQ_ErrorCode + '''','NULL') + ',' + CAST(@FTQ_FirstTime as varchar(1))
            + ',''' + @FTQ_PreviousRun + ''',' + CAST(@isMasterPart as varchar(1));

        SET @strsql_EXT = '';
        SET @strsql2_EXT = '';

        -- Load all [Type] fields from LINE_OPERATION_MAPPING
        INSERT INTO @TYPE_TABLE (TypeName, NAME_IN_TABLE, Defined_Length)
        SELECT TypeName, NAME_IN_TABLE, Defined_Length FROM dbo.getTypeFields(@LineOpId);

        -- Process data
        DECLARE @ValuesTab AS table (
            DataName varchar(100), Name varchar(100), Num varchar(10), Value varchar(max), Size int,
            FTC bit, FTQ bit, FTQ_ErrorGroup varchar(255), FTQ_TestOrder smallint, AssemblyName varchar(5)
        );
        DECLARE @errCounter int = 0;

        -- Check for duplicated data's keys
        IF (   dbo._TA_Parameter('Check_duplicates',0) = 1 ) BEGIN
            IF (   dbo._TA_Parameter('Check_duplicates_action','') = 'RENAME' ) BEGIN
                WITH tab(Idx, RN) AS (
                    SELECT  [Idx],   ROW_NUMBER() OVER(PARTITION BY [SplitedLine] ORDER BY [Idx])
                    FROM    @ret
                    WHERE   [Idx] % 2 = 1
                )
                UPDATE  @ret
                SET     [SplitedLine] = [SplitedLine] + ' [' + CAST(RN AS varchar) + ']'
                FROM    @ret JOIN
                        tab ON [tab].Idx = [@ret].Idx
                WHERE   [tab].RN > 1;
            END ELSE

            IF (   dbo._TA_Parameter('Check_duplicates_action','') = 'REMOVE' ) BEGIN
                WITH tab(Idx, RN) AS (
                    SELECT  [Idx],ROW_NUMBER() OVER(PARTITION BY [SplitedLine] ORDER BY [Idx])
                    FROM    @ret
                    WHERE   [Idx] % 2 = 1
                )
                DELETE  @ret
                WHERE   [Idx] IN (
                    SELECT [Idx]    FROM [tab] WHERE RN>1 UNION ALL
                    SELECT [Idx]+1    FROM [tab] WHERE RN>1
                );
            END
        END;

        -- JOIN Name & Value / Load MAPPING information
        INSERT INTO @ValuesTab (   [DataName], [Name], [Num], [Value], [Size], [FTC],
                   [FTQ], [FTQ_ErrorGroup], [FTQ_TestOrder], [AssemblyName] )
        SELECT       A.[SplitedLine], -- DataName - varchar(100)
                   C.[DISPLAY_NAME], -- Name - varchar(100)
                   C.[NAME_IN_TABLE], -- Num - varchar(10)
                   dbo._TA_ParseDataValue(B.[SplitedLine], [C].[Numeric], [C].[Multiplier]), -- Value - varchar(max)
                   B.[Size], -- Size - int
                   C.[FTC], -- FTC - bit
                   C.[FTQ_Error], -- FTQ - bit
                   C.[FTQ_ErrorGroup], -- FTQ_ErrorGroup - varchar(255)
                   C.[FTQ_TestOrder],     -- FTQ_TestOrder - smallint
                   C.[AssemblyName] -- AssemblyName - varchar(5)
        FROM    @ret A JOIN
                @ret B ON B.idx = A.idx + 1 LEFT JOIN
                [dbo].[TA_LINE_OPERATION_MAPPING] C ON [C].[LINE_OPERATION] = @LineOpId AND A.[SplitedLine] = C.[NAME_IN_HEADER]
        WHERE A.idx % 2 = 1;


        -- Check if there are any new columns
        IF EXISTS ( SELECT * FROM @ValuesTab WHERE [Name] IS NULL ) BEGIN
            SELECT @msg = COALESCE(@msg,'') + ',' + [DataName]
            FROM       @ValuesTab
            WHERE     [Name] IS NULL;

            SET @msg = 'UNKNOWN COLUMN(s) ' + REPLACE(STUFF(@msg,1,1,''),'%','%%') + '.';
            RAISERROR(@msg, @err_sev, 12);
        END

        -- Stop if any non-numeric value was in the numeric column
        IF EXISTS ( SELECT * FROM @ValuesTab WHERE [Value] IS NULL ) BEGIN
            IF ((@Status = 1) AND (   dbo._TA_Parameter('Prevent_NonNumeric',0) = 1 )) BEGIN
                SELECT @msg = COALESCE(@msg,'') + ',' + [DataName]
                FROM       @ValuesTab
                WHERE     [Value] IS NULL;

                SET @msg = 'NON-NUMERIC VALUE(s) ' + REPLACE(STUFF(@msg,1,1,''),'%','%%') + '.';
                RAISERROR(@msg, @err_sev, 22);
            END
        END

        -- Check if any field is longer than defined value
        IF (SELECT MAX(Size) FROM @ValuesTab) > COL_LENGTH('dbo._TRACEABILITY','Data000') BEGIN
            IF @Status = 0 OR (   dbo._TA_Parameter('Force_String_Truncation',0) = 1 ) BEGIN
                UPDATE  @ValuesTab
                SET     [Value] = LEFT([Value],COL_LENGTH('dbo._TRACEABILITY','Data000')-3) + '...', [Size] = LEN([Value])
                WHERE   [Size] > COL_LENGTH('dbo._TRACEABILITY','Data000');
            END ELSE BEGIN
                SELECT  @msg = COALESCE(@msg,'') + ',[' + [DataName] + ']:' + CAST([Size] as varchar)
                FROM    @ValuesTab
                WHERE   [Size] > COL_LENGTH('dbo._TRACEABILITY','Data000');

                SET @msg = 'DATA STRING(s) IS/ARE LONGER THAN ALLOWED ' + REPLACE(STUFF(@msg,1,1,''),'%','%%') + '.';
                RAISERROR(@msg, @err_sev, 21);
            END
        END

        -- Build FTC Query based on TA_LINE_OPERATION_MAPPING.FTC flag
        SELECT @FTC_Query += '   OR ' + QUOTENAME('Data'+[Num]) + '=' + COALESCE('''' + [Value] + '''','NULL')
        FROM       @ValuesTab
        WHERE     [FTC] = 1 AND [Size] > 0;

        -- Build _TRACEABILITY insert query [Data000 - Data399]
        SELECT @strsql += ',' + QUOTENAME('Data' + [Num]),
               @strsql2 += ',' + COALESCE('''' + [Value] + '''','NULL')
        FROM       @ValuesTab
        WHERE     [Num] <= 399;

        -- ..._TRACEABILIT_EXT starting from Data400
        SELECT @strsql_EXT += ',' + QUOTENAME('Data' + [Num]),
               @strsql2_EXT += ',' + COALESCE('''' + [Value] + '''','NULL')
        FROM       @ValuesTab
        WHERE     [Num] >= 400;

        -- Update Type_Table columns with values
        UPDATE A
        SET         A.[Value] = B.[Value], A.[Value_Length] = B.[Size]
        FROM       @TYPE_TABLE A JOIN
               @ValuesTab B ON B.[Num] = A.[NAME_IN_TABLE];

        -- Remove invalid serials
        DELETE FROM @TYPE_TABLE WHERE dbo.isValidSerial([Value],NULL) = 0 OR [Value] IN ('NOASM','REWORK');

        -- =============================================
        -- DEBUG 7: DATA MAPPING (ValuesTab)
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- DATA MAPPING (ValuesTab) ---'
            SELECT 'values_tab' AS [Section], DataName, Name, Num, Value, Size, FTC, FTQ, FTQ_ErrorGroup, AssemblyName
            FROM @ValuesTab ORDER BY Num
        END

        SET @LastStep = '7 - Data Mapping (ValuesTab)';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 7;

        --FTQ - STEP 4 - LAST
        IF @FTQ_Data_Result IS NOT NULL BEGIN
            SELECT @FTQ_Result = Value
            FROM       @ValuesTab
            WHERE     [Num] = @FTQ_Data_Result;

            SELECT @FTQ_UTT = Value
            FROM       @ValuesTab
            WHERE     [Num] = @FTQ_Data_UTT;


            IF @FTQ_Result IN ('Fail','Fault') BEGIN
                DECLARE @count int;

                SET @FTQ_Result = 'Fail';
                SET @FTQ_Desc = 'Not found';
                SET @FTQ_UTT = '';

                SELECT @count = COUNT(*)
                FROM       @ValuesTab
                WHERE     [FTQ] = 1 AND [Value] = 'Fail';

                IF @count > 0 BEGIN
                    SELECT TOP(1) @FTQ_Desc = [Name], @FTQ_ErrorGroup = [FTQ_ErrorGroup]
                    FROM @ValuesTab
                    WHERE [FTQ] = 1 AND [Value] = 'Fail'
                    ORDER BY [FTQ_TestOrder];

                    IF @count > 1 BEGIN
                        SET @FTQ_Desc = @FTQ_Desc + ' (Multiple)';
                    END
                END

            END ELSE IF @FTQ_Result = 'UTT' BEGIN
                SET @FTQ_Desc = 'UTT_' + SUBSTRING(@FTQ_UTT,CHARINDEX('*M',@FTQ_UTT),6);
                SET @FTQ_ErrorGroup = 'UTT';

            END ELSE BEGIN
                RAISERROR('Unknown status in FTQ_DATA_Result [Data%s: %s]', @err_sev, 41, @FTQ_Data_Result, @FTQ_Result);
            END
        END
        --FTQ - STOP
        --debug
        SET @PerfStart = SYSDATETIME();

        IF @FTC IS NULL BEGIN
            IF (   dbo._TA_Parameter('FTC_Enabled',1) = 1 ) AND @FTC_Query <> '' BEGIN

                SET @FTC_Query = 'IF EXISTS (   ' +
                                '   SELECT A.ID ' +
                                '   FROM [dbo].[_TRACEABILITY] A WITH (NOLOCK) ' +
                                '   LEFT JOIN [dbo].[_TRACEABILITY_EXT] B ON A.ID = B.ID ' +
                                '   WHERE A.[StationOP] in (' +
                                '   SELECT StationOP FROM [dbo].[TA_LINE_OPERATION] ' +
                                '   WHERE id_GROUP = ' + CAST(@GroupID AS varchar(30)) +
                                '   ) ' +
                                '   AND A.[ID] >= (   ' +
                                '   SELECT TOP(1) [ID] ' +
                                '   FROM [dbo].[_TRACEABILITY] ' +
                                '   WHERE [Timestamp] >= DATEADD(DAY,-' + dbo.[_TA_Parameter]('FTC_TimeSpan',30) + ',@Timestamp) ' +
                                '   ) AND (' + STUFF(@FTC_Query,1,4,'') + ')   ' +
                                ') SELECT @result = 0 ELSE SELECT @result = 1;';

                BEGIN TRY
                    EXEC sp_executesql    @FTC_Query, N'@result bit OUTPUT, @Timestamp datetime2(3)',
                                        @result = @FTC OUTPUT, @Timestamp = @TIMESTAMP;
                END TRY
                BEGIN CATCH
                    SET @msg = ERROR_MESSAGE();
                    RAISERROR('ERROR EXECUTING FTC QUERY! [%s]', @err_sev, 81, @msg);
                END CATCH

            END ELSE BEGIN
                SET @FTC = 1;
            END
        END

        -- =============================================
        -- DEBUG 8: FTC RESULT
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- FTC CHECK ---'
            PRINT 'FTC result: ' + ISNULL(CAST(@FTC as varchar), 'NULL')
            IF @FTC_Query <> ''
                PRINT 'FTC Query (primeros 300 chars): ' + LEFT(@FTC_Query, 300)
        END

        SET @LastStep = '8 - FTC check';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 8;

        SET @strsql =   @strsql + ',[FTQ_Result],[FTQ_Desc],[FTQ_ErrorGroup],[FTQ_UTT],[FTC]';
        SET @strsql2 =     @strsql2 + ',''' + @FTQ_Result + ''',''' + @FTQ_Desc + ''',''' +
                @FTQ_ErrorGroup + ''',''' + @FTQ_UTT + ''',' + CAST(@FTC AS varchar);

        --
        IF @OriginalSerialNumber IS NOT NULL BEGIN
            SET @strsql     = @strsql + ',[OrigSerial]';
            SET @strsql2   = @strsql2 + ',''' + @OriginalSerialNumber + '''';
        END

        -- GET Inserted ID
        --DECLARE @tab table(id int); --Moved to top of procedure because the variables are used new code
        --DECLARE @inserted_Id int;       --Moved to top of procedure because the variables are used new code

        -- === INSERT estatico parametrizado (reemplaza EXEC(@strsql) dinamico) ===
        DECLARE @p001 VARCHAR(1500);
DECLARE @p002 VARCHAR(1500);
DECLARE @p003 VARCHAR(1500);
DECLARE @p004 VARCHAR(1500);
DECLARE @p005 VARCHAR(1500);
DECLARE @p006 VARCHAR(1500);
DECLARE @p007 VARCHAR(1500);
DECLARE @p008 VARCHAR(1500);
DECLARE @p009 VARCHAR(1500);
DECLARE @p010 VARCHAR(1500);
DECLARE @p011 VARCHAR(1500);
DECLARE @p012 VARCHAR(1500);
DECLARE @p013 VARCHAR(1500);
DECLARE @p014 VARCHAR(1500);
DECLARE @p015 VARCHAR(1500);
DECLARE @p016 VARCHAR(1500);
DECLARE @p017 VARCHAR(1500);
DECLARE @p018 VARCHAR(1500);
DECLARE @p019 VARCHAR(1500);
DECLARE @p020 VARCHAR(1500);
DECLARE @p021 VARCHAR(1500);
DECLARE @p022 VARCHAR(1500);
DECLARE @p023 VARCHAR(1500);
DECLARE @p024 VARCHAR(1500);
DECLARE @p025 VARCHAR(1500);
DECLARE @p026 VARCHAR(1500);
DECLARE @p027 VARCHAR(1500);
DECLARE @p028 VARCHAR(1500);
DECLARE @p029 VARCHAR(1500);
DECLARE @p030 VARCHAR(1500);
DECLARE @p031 VARCHAR(1500);
DECLARE @p032 VARCHAR(1500);
DECLARE @p033 VARCHAR(1500);
DECLARE @p034 VARCHAR(1500);
DECLARE @p035 VARCHAR(1500);
DECLARE @p036 VARCHAR(1500);
DECLARE @p037 VARCHAR(1500);
DECLARE @p038 VARCHAR(1500);
DECLARE @p039 VARCHAR(1500);
DECLARE @p040 VARCHAR(1500);
DECLARE @p041 VARCHAR(1500);
DECLARE @p042 VARCHAR(1500);
DECLARE @p043 VARCHAR(1500);
DECLARE @p044 VARCHAR(1500);
DECLARE @p045 VARCHAR(1500);
DECLARE @p046 VARCHAR(1500);
DECLARE @p047 VARCHAR(1500);
DECLARE @p048 VARCHAR(1500);
DECLARE @p049 VARCHAR(1500);
DECLARE @p050 VARCHAR(1500);
        SELECT @p001 = MAX(CASE WHEN [Num] = '001' THEN [Value] END) FROM @ValuesTab;
SELECT @p002 = MAX(CASE WHEN [Num] = '002' THEN [Value] END) FROM @ValuesTab;
SELECT @p003 = MAX(CASE WHEN [Num] = '003' THEN [Value] END) FROM @ValuesTab;
SELECT @p004 = MAX(CASE WHEN [Num] = '004' THEN [Value] END) FROM @ValuesTab;
SELECT @p005 = MAX(CASE WHEN [Num] = '005' THEN [Value] END) FROM @ValuesTab;
SELECT @p006 = MAX(CASE WHEN [Num] = '006' THEN [Value] END) FROM @ValuesTab;
SELECT @p007 = MAX(CASE WHEN [Num] = '007' THEN [Value] END) FROM @ValuesTab;
SELECT @p008 = MAX(CASE WHEN [Num] = '008' THEN [Value] END) FROM @ValuesTab;
SELECT @p009 = MAX(CASE WHEN [Num] = '009' THEN [Value] END) FROM @ValuesTab;
SELECT @p010 = MAX(CASE WHEN [Num] = '010' THEN [Value] END) FROM @ValuesTab;
SELECT @p011 = MAX(CASE WHEN [Num] = '011' THEN [Value] END) FROM @ValuesTab;
SELECT @p012 = MAX(CASE WHEN [Num] = '012' THEN [Value] END) FROM @ValuesTab;
SELECT @p013 = MAX(CASE WHEN [Num] = '013' THEN [Value] END) FROM @ValuesTab;
SELECT @p014 = MAX(CASE WHEN [Num] = '014' THEN [Value] END) FROM @ValuesTab;
SELECT @p015 = MAX(CASE WHEN [Num] = '015' THEN [Value] END) FROM @ValuesTab;
SELECT @p016 = MAX(CASE WHEN [Num] = '016' THEN [Value] END) FROM @ValuesTab;
SELECT @p017 = MAX(CASE WHEN [Num] = '017' THEN [Value] END) FROM @ValuesTab;
SELECT @p018 = MAX(CASE WHEN [Num] = '018' THEN [Value] END) FROM @ValuesTab;
SELECT @p019 = MAX(CASE WHEN [Num] = '019' THEN [Value] END) FROM @ValuesTab;
SELECT @p020 = MAX(CASE WHEN [Num] = '020' THEN [Value] END) FROM @ValuesTab;
SELECT @p021 = MAX(CASE WHEN [Num] = '021' THEN [Value] END) FROM @ValuesTab;
SELECT @p022 = MAX(CASE WHEN [Num] = '022' THEN [Value] END) FROM @ValuesTab;
SELECT @p023 = MAX(CASE WHEN [Num] = '023' THEN [Value] END) FROM @ValuesTab;
SELECT @p024 = MAX(CASE WHEN [Num] = '024' THEN [Value] END) FROM @ValuesTab;
SELECT @p025 = MAX(CASE WHEN [Num] = '025' THEN [Value] END) FROM @ValuesTab;
SELECT @p026 = MAX(CASE WHEN [Num] = '026' THEN [Value] END) FROM @ValuesTab;
SELECT @p027 = MAX(CASE WHEN [Num] = '027' THEN [Value] END) FROM @ValuesTab;
SELECT @p028 = MAX(CASE WHEN [Num] = '028' THEN [Value] END) FROM @ValuesTab;
SELECT @p029 = MAX(CASE WHEN [Num] = '029' THEN [Value] END) FROM @ValuesTab;
SELECT @p030 = MAX(CASE WHEN [Num] = '030' THEN [Value] END) FROM @ValuesTab;
SELECT @p031 = MAX(CASE WHEN [Num] = '031' THEN [Value] END) FROM @ValuesTab;
SELECT @p032 = MAX(CASE WHEN [Num] = '032' THEN [Value] END) FROM @ValuesTab;
SELECT @p033 = MAX(CASE WHEN [Num] = '033' THEN [Value] END) FROM @ValuesTab;
SELECT @p034 = MAX(CASE WHEN [Num] = '034' THEN [Value] END) FROM @ValuesTab;
SELECT @p035 = MAX(CASE WHEN [Num] = '035' THEN [Value] END) FROM @ValuesTab;
SELECT @p036 = MAX(CASE WHEN [Num] = '036' THEN [Value] END) FROM @ValuesTab;
SELECT @p037 = MAX(CASE WHEN [Num] = '037' THEN [Value] END) FROM @ValuesTab;
SELECT @p038 = MAX(CASE WHEN [Num] = '038' THEN [Value] END) FROM @ValuesTab;
SELECT @p039 = MAX(CASE WHEN [Num] = '039' THEN [Value] END) FROM @ValuesTab;
SELECT @p040 = MAX(CASE WHEN [Num] = '040' THEN [Value] END) FROM @ValuesTab;
SELECT @p041 = MAX(CASE WHEN [Num] = '041' THEN [Value] END) FROM @ValuesTab;
SELECT @p042 = MAX(CASE WHEN [Num] = '042' THEN [Value] END) FROM @ValuesTab;
SELECT @p043 = MAX(CASE WHEN [Num] = '043' THEN [Value] END) FROM @ValuesTab;
SELECT @p044 = MAX(CASE WHEN [Num] = '044' THEN [Value] END) FROM @ValuesTab;
SELECT @p045 = MAX(CASE WHEN [Num] = '045' THEN [Value] END) FROM @ValuesTab;
SELECT @p046 = MAX(CASE WHEN [Num] = '046' THEN [Value] END) FROM @ValuesTab;
SELECT @p047 = MAX(CASE WHEN [Num] = '047' THEN [Value] END) FROM @ValuesTab;
SELECT @p048 = MAX(CASE WHEN [Num] = '048' THEN [Value] END) FROM @ValuesTab;
SELECT @p049 = MAX(CASE WHEN [Num] = '049' THEN [Value] END) FROM @ValuesTab;
SELECT @p050 = MAX(CASE WHEN [Num] = '050' THEN [Value] END) FROM @ValuesTab;

        INSERT INTO [dbo].[_TRACEABILITY] (
            [Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],
            [PLC_Status],[Model],[PN],[StationName],[FTQ_Result],[FTQ_Desc],[FTQ_ErrorGroup],
            [FTQ_Failed_OP],[FTQ_ErrorCode],[FTQ_FirstTime],[FTQ_PreviousRun],[FTC],
            [MasterPart],[OrigSerial],
            [Data001],
            [Data002],
            [Data003],
            [Data004],
            [Data005],
            [Data006],
            [Data007],
            [Data008],
            [Data009],
            [Data010],
            [Data011],
            [Data012],
            [Data013],
            [Data014],
            [Data015],
            [Data016],
            [Data017],
            [Data018],
            [Data019],
            [Data020],
            [Data021],
            [Data022],
            [Data023],
            [Data024],
            [Data025],
            [Data026],
            [Data027],
            [Data028],
            [Data029],
            [Data030],
            [Data031],
            [Data032],
            [Data033],
            [Data034],
            [Data035],
            [Data036],
            [Data037],
            [Data038],
            [Data039],
            [Data040],
            [Data041],
            [Data042],
            [Data043],
            [Data044],
            [Data045],
            [Data046],
            [Data047],
            [Data048],
            [Data049],
            [Data050]
        )
        OUTPUT inserted.ID INTO @tab
        VALUES (
            @TIMESTAMP,@PLCID,@StationOP,@StationID,@DataFunction,@Serial,@Status,
            @PLC_Status,@Model,@PN,@StationName,@FTQ_Result,@FTQ_Desc,@FTQ_ErrorGroup,
            @FTQ_Failed_OP,@FTQ_ErrorCode,@FTQ_FirstTime,@FTQ_PreviousRun,@FTC,
            @isMasterPart,@OriginalSerialNumber,
            @p001,
            @p002,
            @p003,
            @p004,
            @p005,
            @p006,
            @p007,
            @p008,
            @p009,
            @p010,
            @p011,
            @p012,
            @p013,
            @p014,
            @p015,
            @p016,
            @p017,
            @p018,
            @p019,
            @p020,
            @p021,
            @p022,
            @p023,
            @p024,
            @p025,
            @p026,
            @p027,
            @p028,
            @p029,
            @p030,
            @p031,
            @p032,
            @p033,
            @p034,
            @p035,
            @p036,
            @p037,
            @p038,
            @p039,
            @p040,
            @p041,
            @p042,
            @p043,
            @p044,
            @p045,
            @p046,
            @p047,
            @p048,
            @p049,
            @p050
        );
        SELECT @inserted_Id = ID FROM @tab;
        -- === FIN INSERT estatico ===

        -- =============================================
        -- DEBUG 9: TRACEABILITY INSERT
        -- =============================================
        IF @Debug = 1 BEGIN
            PRINT '--- TRACEABILITY INSERT ---'
            PRINT 'Inserted _TRACEABILITY ID: ' + ISNULL(CAST(@inserted_Id as varchar), 'NULL')
            PRINT 'FTQ_Result:    ' + ISNULL(@FTQ_Result, 'NULL')
            PRINT 'FTQ_Desc:      ' + ISNULL(@FTQ_Desc, 'NULL')
            PRINT 'FTQ_ErrorGroup:' + ISNULL(@FTQ_ErrorGroup, 'NULL')
            PRINT 'FTQ_UTT:       ' + ISNULL(@FTQ_UTT, 'NULL')
            PRINT 'FTC:           ' + ISNULL(CAST(@FTC as varchar), 'NULL')
            PRINT 'SQL generado (primeros 500 chars): ' + LEFT(@strsql, 500)
        END

        SET @LastStep = '9 - Traceability INSERT (_TRACEABILITY)';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 9;

        --check if more than 400 data
        IF @strsql_EXT <> '' BEGIN

            SET @strsql_EXT ='INSERT INTO _TRACEABILITY_EXT ([ID]' + @strsql_EXT;
            SET @strsql2_EXT =') VALUES (' + CAST(@inserted_Id as varchar(30)) + @strsql2_EXT;

            SET @strsql_EXT=@strsql_EXT+@strsql2_EXT+')';

            BEGIN TRY
                exec(@strsql_EXT);
            END TRY
            BEGIN CATCH
                DELETE FROM dbo._TRACEABILITY WHERE [ID] = @inserted_Id;

                SET @msg = ERROR_MESSAGE();
                RAISERROR('CRITICAL ERROR ON INSERT INTO _TRACEABILITY_EXT [%s]', @err_sev, 84, @msg);
            END CATCH
        END

        -- Assembly Operation
        BEGIN TRY
            SET @PerfStart = SYSDATETIME();
            BEGIN TRAN ASSEMBLY_OPERATION;

                DECLARE @GenealogyTable table (Data_ID int, Name varchar(5), idx int identity);
                DECLARE @Parent_Data_ID int;
                DECLARE @Data_ID int;

                -- Check if it's the 'Assembly Operation' [dbo.TA_LINE.GROUP_isAsmOP_or_FTC]
                IF dbo.isAssemblyOP(@GroupID) = 'True' AND @FTQ_Result <> 'UTT' BEGIN

                    -- =============================================
                    -- DEBUG 10: ASSEMBLY OPERATION — INICIO
                    -- =============================================
                    IF @Debug = 1 BEGIN
                        PRINT '--- ASSEMBLY OPERATION (isAssemblyOP = True) ---'
                        PRINT 'parentSN:    ' + ISNULL(@parentSN, 'NULL')
                        PRINT 'Assembly_ID: ' + ISNULL(CAST(@Assembly_ID as varchar), 'NULL')
                    END

                    SET @LastStep = '10 - Assembly Operation (inicio)';
                    UPDATE @StepLog SET status = 'OK' WHERE idx = 10;

                    -- Get all components / Omit NOASM, REWORK values
                    INSERT INTO @SN_TABLE (AssemblyName, SN)
                    SELECT AssemblyName, Value
                    FROM       @ValuesTab
                    WHERE     AssemblyName IS NOT NULL
                            AND Value NOT IN ('NOASM','REWORK');

                    -- Check if all components has valid serials
                    IF EXISTS(   SELECT * FROM @SN_TABLE WHERE dbo.isValidSerial(SN,NULL) = 0 ) BEGIN
                        IF (@Force_EmptySerials = 1 OR @Status = 1)
                            UPDATE @SN_TABLE SET SN = 'Empty child ' + CONVERT(varchar,DATEADD(ms,id,@TIMESTAMP),121)
                            WHERE dbo.isValidSerial(SN,NULL) = 0;
                        ELSE
                            DELETE FROM @SN_TABLE WHERE dbo.isValidSerial(SN,NULL) = 0;
                    END;

                    -- Add AssemblyName (mainSN) from Serial field to SN_TABLE
                    INSERT INTO @SN_TABLE (AssemblyName, SN) VALUES (@mainSN, @Serial);

                    -- Get Assembly_ID, Asm_ID for all active components (from ASSEMBLY_TABLE)
                    UPDATE A SET A.Assembly_ID = B.Assembly_ID, A.Asm_ID = B.id
                    FROM @SN_TABLE as A LEFT JOIN [dbo]._ASSEMBLY_TABLE as B
                    ON A.AssemblyName = B.Assembly_Name AND A.SN = B.Assembly_Data;

                    -- Build genealogy tree
                    DECLARE @tree AS table (Name varchar(5), Parent varchar(5), Lvl int, Tree varchar(max));

                    WITH Levels(Name,Parent,Lvl,Tree) AS (
                        SELECT Name, Parent, 0, CAST('0' AS varchar(MAX))
                        FROM       [dbo].[TA_ASSEMBLY_DEF]
                        WHERE     MainSerial = 1 AND Parent is NULL

                        UNION ALL

                        SELECT ad.[Name], ad.[Parent], l.[Lvl] + 1,
                               Tree + '.' + CAST(ROW_NUMBER() OVER (ORDER BY (SELECT 1)) AS varchar(30))
                        FROM       [dbo].[TA_ASSEMBLY_DEF] ad JOIN
                               Levels l ON l.Name = ad.[Parent] AND ad.[MainSerial] = 1
                    )
                    INSERT INTO @tree
                    SELECT Name,Parent,Lvl,Tree FROM Levels;

                    -- Get component with lowest level and save it as a parent
                    SELECT TOP(1) @parentSN = t.Name
                    FROM    @SN_TABLE sn JOIN
                            @tree t ON sn.AssemblyName = t.Name
                    ORDER BY t.Lvl;

                    -- Check if all serials have Assembly_ID
                    -- If not add new row to _ASSEMBLY_TABLE
                    IF EXISTS ( SELECT * FROM @SN_TABLE WHERE Assembly_ID is NULL ) BEGIN

                        SET @idx = 1;

                        WHILE (@idx <= (SELECT MAX(id) FROM @SN_TABLE)) BEGIN

                            IF (SELECT Assembly_ID FROM @SN_TABLE WHERE id = @idx) is not NULL BEGIN

                                INSERT INTO @GenealogyTable (Data_ID,Name)
                                SELECT id, Name FROM dbo._GEN_DATA WHERE Asm_ID = (SELECT Asm_ID FROM @SN_TABLE WHERE id = @idx);

                                SET @idx = @idx + 1;
                                CONTINUE;
                            END

                            --
                            DELETE FROM @id_T;

                            -- Generate new Assembly_ID
                            SELECT @Assembly_ID = COALESCE(MAX(Assembly_ID)+1,1) FROM dbo._ASSEMBLY_TABLE;

                            -- Insert new row
                            INSERT INTO dbo._ASSEMBLY_TABLE (Assembly_ID, Assembly_Name, Assembly_Data, [Timestamp])
                            OUTPUT inserted.id INTO @id_T
                            SELECT @Assembly_ID, AssemblyName, SN, @TIMESTAMP FROM @SN_TABLE WHERE id = @idx;

                            --
                            UPDATE @SN_TABLE SET Assembly_ID = @Assembly_ID, Asm_ID = (SELECT id FROM @id_T)
                            WHERE id = @idx;

                            --
                            INSERT INTO dbo._GEN_DATA (Name,Data,Asm_ID) OUTPUT inserted.id,inserted.Name INTO @GenealogyTable
                            SELECT AssemblyName,SN,(SELECT id FROM @id_T) FROM @SN_TABLE WHERE id = @idx;

                            INSERT INTO dbo._GEN_ASSEMBLY (Data_ID) SELECT TOP 1 Data_ID FROM @GenealogyTable ORDER BY idx DESC;

                            SET @idx = @idx + 1;
                        END
                    END ELSE BEGIN
                        INSERT INTO @GenealogyTable (Data_ID,Name)
                        SELECT id, Name FROM dbo._GEN_DATA WHERE Asm_ID IN (SELECT Asm_ID FROM @SN_TABLE);

                    END

                    -- GET Assembly_ID and Parent_Data_ID for Parent
                    SELECT @Assembly_ID = Assembly_ID FROM @SN_TABLE WHERE AssemblyName = @parentSN;
                    SELECT @Parent_Data_ID = Data_ID FROM @GenealogyTable WHERE Name = @parentSN;
                    SELECT @Data_ID = Data_ID FROM @GenealogyTable WHERE Name = @mainSN;

                    -- GET all data for all Assembly_ID
                    INSERT INTO @OLD_TABLE (id, Assembly_ID, Assembly_Name, Assembly_Data, [Timestamp])
                    SELECT id,Assembly_ID,Assembly_Name,Assembly_Data,[Timestamp]
                    FROM _ASSEMBLY_TABLE WHERE Assembly_ID in (SELECT Assembly_ID FROM @SN_TABLE);

                    -- Check if rework
                    IF EXISTS(SELECT * FROM @OLD_TABLE GROUP BY Assembly_Name HAVING count(*)>1) BEGIN

                        DECLARE @actualName varchar(5);
                        DECLARE @previousName varchar(5);
                        DECLARE @actualParent varchar(5);
                        DECLARE @childCursor tinyint;
                        DECLARE @queueOrder table (id int identity, id_sn_table int);
                        DECLARE @NEW_TABLE as table (id int, Assembly_ID int, Assembly_Name varchar(5), Assembly_Data varchar(255),
                                                [Timestamp] datetime2(3), Iteration int, Lvl int, Tree varchar(max));
                        DECLARE @new_AssID int;

                        -- Process data in valid order
                        INSERT INTO @queueOrder (   [id_sn_table] )
                        SELECT id
                        FROM       @SN_TABLE sn JOIN
                               @tree t ON t.[Name] = sn.[AssemblyName]
                        ORDER BY t.[Lvl] DESC;

                        -- Reset iterator
                        SET @idx = 1;


                        -- Loop thru all assemblies in @SN_TABLE
                        WHILE @idx <= (SELECT MAX(id) FROM @queueOrder) BEGIN

                            -- Keep assembly name from previous cycle
                            SET @previousName = @actualName;

                            -- Load new AssemblyName & Parent
                            SELECT  @actualName = sn.[AssemblyName], @actualParent = t.[Parent]
                            FROM    @SN_TABLE sn JOIN
                                    @tree t ON t.Name = sn.[AssemblyName]
                            WHERE   sn.id = (SELECT [id_sn_table] FROM @queueOrder WHERE id = @idx);

                            -- Load data into NEW_TABLE
                            -- a) Do not load if actual Assembly_ID is equal to Assembly_ID of his parent
                            -- b) Do not load if component is on the list
                            INSERT INTO @NEW_TABLE (   [id], [Assembly_ID], [Assembly_Name],
                                                   [Assembly_Data], [Timestamp], [Iteration], [Lvl], [Tree] )
                            SELECT  ot.[id], ot.[Assembly_ID], ot.[Assembly_Name],
                                    ot.[Assembly_Data], ot.[Timestamp], @idx, t.[Lvl], t.[Tree]
                            FROM    @OLD_TABLE ot JOIN
                                    @tree t ON t.[Name] = [ot].[Assembly_Name]
                            WHERE       [Assembly_ID] IN (
                                SELECT sn.[Assembly_ID]
                                FROM       @SN_TABLE sn JOIN
                                       @queueOrder uq ON [uq].[id_sn_table] = [sn].[id]
                                WHERE     uq.[id] in (@idx)
                                        AND sn.[Assembly_ID] <> COALESCE((SELECT [Assembly_ID] FROM @SN_TABLE WHERE [AssemblyName] = @actualParent),-1)
                                ) AND NOT EXISTS(
                                    SELECT * FROM @NEW_TABLE WHERE [Assembly_ID] = [ot].[Assembly_ID] AND [Assembly_Name] = [ot].[Assembly_Name]
                            );

                            -- Check if child component has parent already
                            -- Omit this step for last cycle
                            IF (@actualName <> @parentSN) AND EXISTS(
                                SELECT * FROM @NEW_TABLE WHERE [Iteration] = @idx AND [Assembly_Name] = @actualParent) BEGIN

                                --
                                DELETE FROM @id_T;

                                UPDATE dbo._GEN_ASSEMBLY SET Active = 0 OUTPUT inserted.id INTO @id_T
                                WHERE Data_ID = (SELECT Data_ID FROM @GenealogyTable WHERE Name = @actualName) AND Active = 1;

                                INSERT INTO dbo._GEN_ASSEMBLY (Data_ID,Parent_Data_ID)
                                SELECT Data_ID,NULL FROM dbo._GEN_ASSEMBLY WHERE id = (SELECT TOP(1) id FROM @id_T);

                                -- Disassembly actual parent
                                DELETE FROM @NEW_TABLE
                                WHERE [Iteration] = @idx
                                        AND Assembly_Name <> @actualName
                                        AND PATINDEX((SELECT Tree FROM @tree WHERE [Name] = @actualName)+'.%',[Tree]) = 0;

                            END
                            --

                            -- Check if component has any duplicated children
                            IF EXISTS ( SELECT * FROM @NEW_TABLE GROUP BY [Assembly_Name] HAVING COUNT(*) > 1) BEGIN

                                -- Find first iteration
                                SELECT  @childCursor = MIN([Iteration])
                                FROM    @NEW_TABLE
                                WHERE   [Lvl] >= (
                                    SELECT  [Lvl]
                                    FROM    @tree
                                    WHERE   [Name] = @previousName
                                );

                                WHILE (@childCursor < @idx) BEGIN

                                    -- Check if both iterations have any duplicated values
                                    IF EXISTS(SELECT * FROM @NEW_TABLE WHERE [Iteration] IN (@childCursor,@idx)
                                                            GROUP BY [Assembly_Name] HAVING COUNT(*) > 1) BEGIN

                                        -- Get child name
                                        SELECT @previousName = [AssemblyName]
                                        FROM @SN_TABLE WHERE id = (SELECT [id_sn_table] FROM @queueOrder WHERE id = @childCursor);

                                        -- Generate new Assembly_ID
                                        SELECT @new_AssID = max(Assembly_ID)+1 FROM dbo._ASSEMBLY_TABLE;

                                        -- Disassembly previous component from parent
                                        UPDATE  _ASSEMBLY_TABLE
                                        SET     Assembly_ID = @new_AssID
                                        WHERE   Assembly_ID = (SELECT [Assembly_ID] FROM @SN_TABLE WHERE AssemblyName = @actualName)
                                                AND Assembly_ID <> @new_AssID
                                                AND [Assembly_Name] IN (
                                                    SELECT @previousName UNION ALL
                                                    SELECT [Assembly_Name]
                                                    FROM       @NEW_TABLE
                                                    WHERE     [Iteration] = @idx
                                                            AND PATINDEX(
                                                                (SELECT Tree FROM @tree WHERE [Name] = @previousName)+'.%',[Tree]
                                                            ) > 0
                                        );

                                        --
                                        DELETE FROM @id_T;

                                        UPDATE dbo._GEN_ASSEMBLY SET Active = 0 OUTPUT inserted.id INTO @id_T
                                        WHERE     Data_ID = (
                                                SELECT gd.[id]
                                                FROM @NEW_TABLE nt JOIN
                                                      [dbo].[_GEN_DATA] gd ON gd.[Asm_ID] = [nt].[id]
                                                WHERE nt.[Iteration] = @idx AND nt.[Assembly_Name] = @previousName
                                            )
                                            AND Active = 1;

                                        INSERT INTO dbo._GEN_ASSEMBLY (Data_ID,Parent_Data_ID)
                                        SELECT Data_ID,NULL FROM dbo._GEN_ASSEMBLY WHERE id = (SELECT TOP(1) id FROM @id_T);

                                        -- Remove old children from new assembly
                                        DELETE FROM @NEW_TABLE
                                        WHERE [Iteration] = @idx
                                                AND (   Assembly_Name = @previousName
                                                OR PATINDEX((SELECT Tree FROM @tree WHERE [Name] = @previousName)+'.%',[Tree]) > 0);

                                    END

                                    SET @childCursor += 1;
                                END

                            END

                            SET @idx += 1;

                        END

                        -- UPDATE Assembly_Table based on reworked parts
                        UPDATE at
                        SET         Assembly_ID = @Assembly_ID
                        FROM       dbo._ASSEMBLY_TABLE at JOIN
                               @NEW_TABLE nt ON nt.Assembly_ID = at.Assembly_ID AND nt.Assembly_Name = at.Assembly_Name
                        WHERE     at.Assembly_ID <> @Assembly_ID;

                    END ELSE BEGIN

                        -- UPDATE Assembly_Table (PREVs)
                        UPDATE dbo._ASSEMBLY_TABLE
                        SET         Assembly_ID = @Assembly_ID
                        WHERE     Assembly_ID IN (
                                SELECT Assembly_ID FROM @SN_TABLE WHERE AssemblyName <> @parentSN
                            ) AND Assembly_ID <> @Assembly_ID;
                    END;


                    UPDATE  ga
                    SET     Parent_Data_ID = gt2.[Data_ID]
                    FROM    dbo._GEN_ASSEMBLY ga JOIN
                            @GenealogyTable gt ON gt.[Data_ID] = ga.[Data_ID] AND ga.[Active] = 1 JOIN
                            dbo.TA_ASSEMBLY_DEF ad ON ad.[Name] = gt.[Name] JOIN
                            @GenealogyTable gt2  ON gt2.[Name] = ad.[Parent]
                    WHERE   gt.[Name] <> @parentSN;

                END ELSE BEGIN

                    -- GET Assembly_ID from Assembly_Table
                    SELECT @Assembly_ID = Assembly_ID, @Data_ID = id FROM dbo._ASSEMBLY_TABLE WHERE Assembly_Name = @mainSN AND Assembly_Data = @Serial;

                    -- Check if Assembly_ID is NULL
                    IF @Assembly_ID is NULL BEGIN

                        -- Insert new Assembly row
                        INSERT INTO dbo._ASSEMBLY_TABLE (Assembly_Name, Assembly_Data, [Timestamp]) OUTPUT inserted.id INTO @id_T
                        VALUES (@mainSN, @Serial, @TIMESTAMP);

                        -- Save Assembly_ID to Assembly_ID
                        SELECT @Assembly_ID = max(Assembly_ID)+1 FROM dbo._ASSEMBLY_TABLE;

                        -- Update Assembly_ID
                        UPDATE dbo._ASSEMBLY_TABLE SET Assembly_ID = @Assembly_ID WHERE id = (SELECT id FROM @id_T);

                        --
                        INSERT INTO dbo._GEN_DATA (Name,Data,Asm_ID) OUTPUT inserted.id,inserted.Name INTO @GenealogyTable
                        SELECT @mainSN, @Serial, id FROM @id_T;

                        INSERT INTO dbo._GEN_ASSEMBLY (Data_ID,Parent_Data_ID) SELECT Data_id,NULL FROM @GenealogyTable;
                    END ELSE BEGIN

                        INSERT INTO @GenealogyTable (Data_ID,Name)
                        SELECT id, Name FROM dbo._GEN_DATA WHERE Asm_ID = @Data_ID;

                    END

                    SELECT @Parent_Data_ID = Data_ID, @Data_ID = Data_ID FROM @GenealogyTable WHERE Name = @mainSN;

                END

                -- =============================================
                -- DEBUG 11: GENEALOGY — ESTADO FINAL
                -- =============================================
                IF @Debug = 1 BEGIN
                    PRINT '--- GENEALOGY — resultado final ---'
                    PRINT 'Assembly_ID:       ' + ISNULL(CAST(@Assembly_ID as varchar), 'NULL')
                    PRINT 'Data_ID:           ' + ISNULL(CAST(@Data_ID as varchar), 'NULL')
                    PRINT 'Parent_Data_ID:    ' + ISNULL(CAST(@Parent_Data_ID as varchar), 'NULL')
                    SELECT 'sn_table' AS [Section], id, AssemblyName, SN, Assembly_ID, Asm_ID FROM @SN_TABLE
                    SELECT 'genealogy_table' AS [Section], Data_ID, Name, idx FROM @GenealogyTable
                END

                SET @LastStep = '11 - Genealogy / Assembly tree';
                UPDATE @StepLog SET status = 'OK' WHERE idx = 11;

                IF EXISTS(SELECT * FROM @TYPE_TABLE) AND @FTQ_Result <> 'UTT' BEGIN
                    UPDATE A SET A.Data_ID = B.id
                    FROM @TYPE_TABLE A
                    LEFT JOIN dbo._GEN_DATA B ON A.TypeName = B.Name AND A.Value = B.Data;

                    IF EXISTS ( SELECT * FROM @TYPE_TABLE WHERE Data_ID is NULL ) BEGIN
                        INSERT INTO dbo._GEN_DATA (Name,Data)
                        SELECT TypeName,Value FROM @TYPE_TABLE WHERE Data_ID is NULL;

                        UPDATE A SET A.Data_ID = B.id
                        FROM @TYPE_TABLE A
                        LEFT JOIN dbo._GEN_DATA B ON A.TypeName = B.Name AND A.Value = B.Data
                        WHERE A.Data_ID IS NULL;
                    END


                    DECLARE @actualTable TABLE (Name varchar(5), Data varchar(150), Data_ID int, id int);

                    INSERT INTO @actualTable
                    SELECT B.Name,B.Data,A.Data_ID,A.id
                    FROM dbo._GEN_ASSEMBLY A
                    JOIN dbo._GEN_DATA B on A.Data_ID = B.id
                    WHERE A.Parent_Data_ID = @Data_ID AND A.Active = 1 AND A.MainSerial = 0;


                    UPDATE A
                    SET A.flag = CASE A.Value WHEN B.Data THEN 1 ELSE 0 END
                    FROM @TYPE_TABLE A
                    JOIN @actualTable B ON A.TypeName = B.Name

                    IF EXISTS ( SELECT * FROM @TYPE_TABLE WHERE flag IS NULL OR flag = 0 ) BEGIN

                        INSERT INTO dbo._GEN_ASSEMBLY (Data_ID,Parent_Data_ID,MainSerial)
                        SELECT Data_ID,@Data_ID,0 FROM @TYPE_TABLE WHERE flag is NULL;

                        UPDATE dbo._GEN_ASSEMBLY SET Active = 0
                        WHERE id in (SELECT id FROM @actualTable WHERE Name in (SELECT TypeName FROM @TYPE_TABLE WHERE flag = 0));

                        INSERT INTO dbo._GEN_ASSEMBLY (Data_ID,Parent_Data_ID,MainSerial)
                        SELECT Data_ID,@Data_ID,0 FROM @TYPE_TABLE WHERE flag = 0;
                    END

                END
                --

                INSERT INTO dbo._GEN_TRACEABILITY (Data_ID,Genealogy_ID,Traceability_ID,Group_ID,StationOP,StationID,Serial,Status,Timestamp)
                SELECT Data_ID,id,@inserted_Id,@GroupID,@StationOP,@StationID,@Serial,@Status,@TIMESTAMP
                FROM dbo._GEN_ASSEMBLY WHERE Data_ID = @Data_ID AND Active = 1;

            COMMIT TRAN ASSEMBLY_OPERATION;
        END TRY
        BEGIN CATCH
            ROLLBACK TRAN ASSEMBLY_OPERATION;

            DELETE FROM _TRACEABILITY      WHERE [ID] = @inserted_Id;
            DELETE FROM _TRACEABILITY_EXT WHERE [ID] = @inserted_Id;

            SET @msg = ERROR_MESSAGE() + ' (LINE:' + CAST(ERROR_LINE() as varchar(30)) + ')';
            RAISERROR('ERROR ON GENEALOGY ASSEMBLY FUNCTION [%s]', @err_sev, 85, @msg);
        END CATCH

        BEGIN TRY
            INSERT INTO TA_BUFFER_TABLE_DONE
                    ([Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA],[PROCESSING_ERROR])
            SELECT [Timestamp],[PLCID],[StationOP],[StationID],[DataFunction],[Serial],[Status],[PLC_Status],[Model],[PN],[COUNTER],[DATA],@Processing_Error
            FROM TA_BUFFER_TABLE WHERE ID=@ID;

            --NexTrace Summary Insertion
                    IF((SELECT COUNT(*) FROM dbo.NexTrace_summary WHERE StationID = @StationID) > 0)
                                BEGIN
                                    UPDATE dbo.NexTrace_summary
                                    SET LastUpdate = GETDATE(), LastRecordTimestamp = @TIMESTAMP, NexTraceProject = 'Ford', StationName = @StationName
                                    WHERE StationID = @StationID
                                    END
                                ELSE
                                    BEGIN
                                        INSERT INTO dbo.NexTrace_summary(StationID, LastUpdate, LastRecordTimestamp, NexTraceProject, StationName)
                                        VALUES (@StationID, GETDATE(), @TIMESTAMP, 'Ford', @StationName)
                                    END

            DELETE FROM TA_BUFFER_TABLE WHERE ID=@ID;

            -- =============================================
            -- DEBUG 12: BUFFER MOVE
            -- =============================================
            IF @Debug = 1 BEGIN
                PRINT '--- BUFFER MOVE ---'
                PRINT 'Registro ID=' + CAST(@ID as varchar) + ' movido de TA_BUFFER_TABLE → TA_BUFFER_TABLE_DONE'
                PRINT 'NexTrace_summary actualizado para StationID: ' + ISNULL(@StationID, 'NULL')
                PRINT 'Processing_Error guardado: ' + CAST(@Processing_Error as varchar)
            END

            SET @LastStep = '12 - Buffer move (TA_BUFFER_TABLE_DONE)';
            UPDATE @StepLog SET status = 'OK' WHERE idx = 12;

        END TRY
        BEGIN CATCH
            SET @msg = ERROR_MESSAGE();
            RAISERROR('ERROR MOVING TO BUFFER DONE! [%s]', @err_sev, 80, @msg);
        END CATCH

        IF @GUID IS NOT NULL BEGIN
BEGIN TRY --GUID_TRACEABILITY_CROSS_REFERENCE

        INSERT into [dbo].[GUID_TRACEABILITY_CROSS_REFERENCE]
            (
                [GUID],
                [Traceability_ID],
                [Buffer_ID],
                [StationID],
                [Serial],
                [Timestamp],
                [Buffer_type]
            )
            VALUES
            (       @Guid,       -- GUID - uniqueidentifier
                    @inserted_Id,       -- Traceability_ID - int
                    NULL,       -- Buffer_ID - int
                    @StationID,       -- StationID - varchar(50)
                    @Serial,       -- Serial - varchar(100)
                    @TIMESTAMP,       -- Timestamp - datetime2(3)
                    1 -- Buffer_type - tinyint
                    )

        END TRY
        BEGIN CATCH

            SET @Error_MSG_Char = 'Insert Into GUID_TRACEABILITY_CROSS_REFERENCE failed : ' +LTRIM(RTRIM(ERROR_MESSAGE()))

            INSERT INTO [dbo].[Pre_Proc_Asm_Messages]
                    ( [Server]
                    , [DBName]
                    , [TableName]
                    , [StationID]
                    , [Serial]
                    , [TimeStamp]
                    , [Severity]
                    , [Error_Message]
                    , [Error_MSG_Date])
              VALUES
                    ( @@SERVERNAME
                    , DB_NAME()
                    , 'GUID_TRACEABILITY_CROSS_REFERENCE'
                    , @StationID
                    , @Serial
                    , @TimeStamp
                    , 136
                    , @Error_MSG_Char
                    , GETDATE())

        END CATCH --GUID_TRACEABILITY_CROSS_REFERENCE
END

        ----------- START -----------  Process Stability Monitoring ----------- START ------------

        IF (   dbo._TA_Parameter('PSM_Module',0) = 1 )
            AND
            (   @isMasterPart = 0 )
            AND
            (   @FTQ_Result <> 'UTT' )
            AND
            (   EXISTS(SELECT * FROM psm.[ControlLimits] WHERE [operation_id] = @LineOpId AND [Active] = 1) )   BEGIN

            BEGIN TRY
                DECLARE @UseGenericPN bit;
                DECLARE @DiscardZeroValues bit;
                DECLARE @QueryPN varchar(30);
                DECLARE @Mapping AS table(name varchar(255));
                DECLARE @TraceColumns AS nvarchar(max);
                DECLARE @TraceMonitoring AS table ( Name varchar(100), Value varchar(max), N tinyint, Trace_ID int);
                DECLARE @Alerts AS table (param_id int, test varchar(25), period char(1), alert_id int, action char(3), severity tinyint)

                -- Increment counters
                UPDATE psm.[ControlLimits]
                SET         [ShortCounter] += 1,
                        [LongCounter]     += 1
                WHERE     [operation_id] = @LineOpId;

                -- Use Generic PartNumber ?
                SELECT @UseGenericPN =     UseGenericPN,
                        @QueryPN = CASE UseGenericPN WHEN 1 THEN '' ELSE 'AND [PN] = @PN ' END,
                        @DiscardZeroValues = DiscardZeroValues
                FROM       psm.[ControlLimits]
                WHERE     [operation_id] = @LineOpId;

                -- Get all tracked parameters and save them as string
                INSERT INTO @Mapping (   [name] )
                SELECT [Parameter]
                FROM       psm.[ControlLimits_Params]
                WHERE     [operation_id] = @LineOpId AND [Active] = 1;

                SET @TraceColumns = STUFF((SELECT ',' + QUOTENAME([name]) FROM @Mapping FOR XML PATH('')),1,1,'');

                -- Build & run query string to get last 12 data' rows from traceability table
                SET @sqlStm =     'SELECT [Name],[Value],[N],[ID]
                        FROM (
                            SELECT   TOP(12) ' + @TraceColumns + ',ROW_NUMBER() OVER(ORDER BY [Timestamp] DESC) as [N], A.[ID]
                            FROM           [dbo].[_TRACEABILITY] A WITH (NOLOCK) LEFT JOIN
                                     [dbo].[_TRACEABILITY_EXT] B WITH (NOLOCK) ON A.ID = B.ID
                             WHERE   [StationOP] = @StationOP AND [Timestamp] >= DATEADD(DAY,-60,GETDATE()) ' + @QueryPN + '
                                     AND [MasterPart] = 0 AND [FTQ_Result] <> ''UTT''
                            ORDER BY [Timestamp] DESC
                        ) AS DataSource
                        UNPIVOT (
                         Value FOR Name IN (' + @TraceColumns + ')
                        ) AS Unpvt';
                SET @sqlPrm = '@StationOP int, @PN varchar(255)';

                INSERT INTO @TraceMonitoring (   [Name], [Value], [N], [Trace_ID] )
                EXEC sp_executesql @sqlStm,@sqlPrm, @StationOP = @StationOP, @PN = @PN;


                -- Perform tests & save alerts in Alert table
                WITH Calculate AS (
                        SELECT     A.[Name], A.[N], C.[Period], B.[id] AS [param_id], a.[Trace_ID],
                                Sigma, Average, Samples, LastUpdate, CAST(Value AS float) AS [Value], UCL,
                                CASE WHEN [A].[Value] > C.Sigma1_P THEN 1 ELSE 0 END AS [Sigma1_P],
                                CASE WHEN [A].[Value] < C.Sigma1_N THEN 1 ELSE 0 END AS [Sigma1_N],
                                CASE WHEN [A].[Value] > C.Sigma2_P THEN 1 ELSE 0 END AS [Sigma2_P],
                                CASE WHEN [A].[Value] < C.Sigma2_N THEN 1 ELSE 0 END AS [Sigma2_N],
                                CASE WHEN [A].[Value] > C.Sigma3_P THEN 1 ELSE 0 END AS [Sigma3_P],
                                CASE WHEN [A].[Value] < C.Sigma3_N THEN 1 ELSE 0 END AS [Sigma3_N],
                                CASE WHEN [A].[Value] > C.Average     THEN 1 ELSE -1 END AS [Upper]
                        FROM    @TraceMonitoring A JOIN
                                psm.[ControlLimits_Params] B ON B.operation_id = @LineOpId AND B.Parameter = A.[Name] JOIN
                                psm.[ControlLimits_Values] C ON C.param_id = B.id
                                AND C.PN = CASE @UseGenericPN WHEN 1 THEN 'GenericPN' ELSE @PN END
                                AND (@DiscardZeroValues = 0 OR A.[Value] <> CAST(0 AS float))
                ),   Test1 AS (
                    SELECT param_id,'Test1' AS [Test],[Period],MIN([Trace_ID]) AS [Trace_ID]
                    FROM [Calculate]
                    WHERE N = 1
                    GROUP BY param_id,Period
                    HAVING SUM([Sigma3_P]) = 1 OR SUM([Sigma3_N]) = 1
                ),   Test5 AS (
                    SELECT param_id,'Test5' AS [Test],[Period],MIN([Trace_ID]) AS [Trace_ID]
                    FROM [Calculate]
                    WHERE N < 4
                    GROUP BY param_id,Period
                    HAVING SUM([Sigma2_P]) = 2 OR SUM([Sigma2_N]) = 2
                ),   Test6 AS (
                    SELECT param_id,'Test6' AS [Test],[Period],MIN([Trace_ID]) AS [Trace_ID]
                    FROM [Calculate]
                    WHERE N < 6
                    GROUP BY param_id,Period
                    HAVING SUM([Sigma1_P]) = 4 OR SUM([Sigma1_N]) = 4
                ),   Test2 AS (
                    SELECT param_id,'Test2' AS [Test],[Period],MIN([Trace_ID]) AS [Trace_ID]
                    FROM [Calculate]
                    GROUP BY param_id,Period
                    HAVING ABS(SUM([Upper])) = 12
                ),   MovingRange AS (
                    SELECT A.param_id,'iMR' AS [Test],A.[Period],MIN(B.[Trace_ID]) AS [Trace_ID]
                    FROM [Calculate] A JOIN
                          [Calculate] B ON B.N = 2 AND B.param_id = A.param_id
                    WHERE A.N = 1 AND A.UCL > 0 AND ABS(A.[Value]-B.[Value]) > A.UCL
                    GROUP BY A.param_id,A.Period
                ),   Cumulative AS (
                    SELECT * FROM [Test1] UNION ALL
                    SELECT * FROM [Test2] UNION ALL
                    SELECT * FROM [MovingRange] UNION ALL

                    SELECT  t.*
                    FROM    [Test5] t JOIN [Calculate] c ON
                            c.N = 1 AND c.[param_id] = t.[param_id] AND c.[Period] = t.[Period]
                    WHERE   ([Sigma2_P]+[Sigma2_N]) = 1

                    UNION ALL

                    SELECT  t.*
                    FROM    [Test6] t JOIN [Calculate] c ON
                            c.N = 1 AND c.[param_id] = t.[param_id] AND c.[Period] = t.[Period]
                    WHERE   ([Sigma1_P]+[Sigma1_N]) = 1
                )
                INSERT INTO @Alerts (   [param_id], [test], [period], [alert_id], [action], [severity] )
                SELECT C.[param_id], C.[Test], C.[Period], A.[id],
                        CASE
                            WHEN A.[id] IS NULL THEN 'NEW'
                            WHEN C.[Trace_ID] <= A.[traceability_id] THEN 'OLD'
                        END AS [Action],
                        COALESCE(S.Severity, 0) AS [severity]
                FROM     Cumulative C LEFT JOIN
                        psm.[Alerts_Severity] S ON S.param_id = C.param_id AND S.Test = C.Test
                OUTER APPLY (
                    SELECT TOP(1) id, traceability_id
                    FROM     psm.[Alerts]
                    WHERE   [param_id] = C.[param_id] AND [Timestamp] >= DATEADD(DAY,-7,@TIMESTAMP) AND
                            [Test] = C.[Test] AND [PN] = @PN
                )   AS A;


                IF EXISTS(SELECT * FROM @Alerts) BEGIN

                    -- NEW
                    INSERT INTO psm.[Alerts] (   [param_id], [Test], [Period], [PN],
                                            [traceability_id], [Timestamp], [Severity], [DataXML] )
                    SELECT
                            A.param_id, A.Test, A.Period, @PN,
                            @inserted_Id, @TIMESTAMP, A.severity, C.DataXML
                    FROM
                            @Alerts A
                    CROSS APPLY (
                            SELECT DataXML = (
                                SELECT CAST(
                                        CASE [Period] WHEN 'S' THEN '<s>' ELSE '<l>' END +
                                            '<average>' + CAST(Average AS varchar(100)) + '</average>' +
                                            '<sigma>' + CAST(Sigma AS varchar(100)) + '</sigma>' +
                                            '<samples>' + CAST(Samples AS varchar(100)) + '</samples>' +
                                            '<mr>' + CAST(MR AS varchar(100)) + '</mr>' +
                                            '<lastUpdate>' + CAST(LastUpdate AS varchar(100)) + '</lastUpdate>' +
                                        CASE [Period] WHEN 'S' THEN '</s>' ELSE '</l>' END AS xml)
                                FROM
                                        psm.[ControlLimits_Values]
                                WHERE
                                        param_id = A.[param_id] AND PN = @PN
                                FOR     XML PATH('')
                                )
                    )   C
                    WHERE
                            A.[action] = 'NEW';


                    -- OLD
                    UPDATE psm.[Alerts]
                    SET         [traceability_id] = @inserted_Id, [Counter] += 1
                    WHERE     [id] IN (
                        SELECT [alert_id] FROM @Alerts WHERE     [action] = 'OLD'
                    );

                END

                -- =============================================
                -- DEBUG 13: PSM RESULTS
                -- =============================================
                IF @Debug = 1 BEGIN
                    PRINT '--- PSM (Process Stability Monitoring) ---'
                    PRINT 'UseGenericPN:           ' + ISNULL(CAST(@UseGenericPN as varchar), 'NULL')
                    PRINT 'DiscardZeroValues:      ' + ISNULL(CAST(@DiscardZeroValues as varchar), 'NULL')
                    PRINT 'Parametros monitoreados:'
                    SELECT 'psm_mapping' AS [Section], name FROM @Mapping
                    PRINT 'Ultimos 12 registros usados para SPC:'
                    SELECT 'psm_trace_monitoring' AS [Section], Name, Value, N, Trace_ID FROM @TraceMonitoring ORDER BY N
                    PRINT 'Alertas generadas:'
                    SELECT 'psm_alerts' AS [Section], param_id, test, period, alert_id, action, severity FROM @Alerts
                END

                SET @LastStep = '13 - PSM (Process Stability Monitoring)';
                UPDATE @StepLog SET status = 'OK' WHERE idx = 13;

            END TRY
            BEGIN CATCH
                INSERT INTO    dbo.TX_Log ([Message_Type], [Message])
                VALUES ('PSM', ERROR_MESSAGE() + ' | Line: ' + CAST(ERROR_LINE() AS VARCHAR));
            END CATCH
        END

        ------------ END ------------- Process Stability Monitoring ------------ END -------------

        ----------- START -------------------- Simple Alerts ------------------- START ------------
        IF (   dbo._TA_Parameter('SimpleAlerts_Module',0) = 1 )
            AND
            (   @isMasterPart = 0 )
            AND
            (   EXISTS(SELECT * FROM sa.[Operation] WHERE [operation_id] = @LineOpId AND [Active] = 1) )   BEGIN

            BEGIN TRY
                DECLARE @Limit AS int;
                DECLARE @TimeSpan AS int;
                DECLARE @GroupByPN bit;
                DECLARE @GroupByModel bit;
                DECLARE @SimpleAlertTab table ([num] varchar(4), [value] int);
                DECLARE @ConditionTab table ([column_num] varchar(4), [value] varchar(128), [Limit] int,
                                       [output_num] varchar(4), [query_key] varbinary(16), [filter_id] int);
                DECLARE @filterTab table ([id] int, query varchar(max));

                -- Add Status & PLC_Status to @ValuesTab
                INSERT  @ValuesTab (   [Name], [Num], [Value] )
                VALUES     ('Status', 'Stat', @Status),
                        ('PLC_Status', 'PLC',   @PLC_Status);

                -- Check conditions
                INSERT     @ConditionTab (   [column_num], [value], [Limit], [output_num], [filter_id] )
                SELECT  c.[column_num], c.[value], c.[Limit], c.[output_num], c.[filter_id]
                FROM    sa.[Condition] c JOIN
                        @ValuesTab vt ON vt.[Num] = c.[column_num] AND vt.[Value] = c.[value]
                WHERE   c.[operation_id] = @LineOpId
                        AND     (   c.[filter_id] IS NULL
                                OR   NOT EXISTS (
                                        SELECT     1
                                        FROM       [sa].[FilterData] f LEFT JOIN
                                               @ValuesTab v ON v.[Num] = f.[column_num] AND v.[Value] = f.[value]
                                        WHERE       [f].[filter_id] = c.[filter_id]
                                        GROUP BY f.[column_num]
                                        HAVING      MAX(v.[Num]) IS NULL
                                    )
                                );


                IF EXISTS(SELECT * FROM @ConditionTab) BEGIN
                    DECLARE @sqlWhere nvarchar(max) = '';
                    DECLARE @sqlPivot nvarchar(max) = '';
                    DECLARE @sqlGroupBy nvarchar(max) = '';

                    SET @sqlStm = '';

                    -- Load operation settings
                    SELECT  @TimeSpan = [TimeSpan], @GroupByPN = [GroupByPN], @GroupByModel = [GroupByModel]
                    FROM    sa.[Operation]
                    WHERE   [operation_id] = @LineOpId;

                    -- Build filterTab
                    WITH filter(id,n) AS (
                        SELECT  [filter_id] AS [id], [column_num]
                        FROM    [sa].[FilterData]
                        WHERE   [filter_id] IN (SELECT [filter_id] FROM @ConditionTab)
                        GROUP BY [filter_id], [column_num]
                    ),   joined AS (
                        SELECT  [f].[id], sa._QuoteName(f.n) + ' IN (' + STUFF(v.v,1,1,'') + ')' AS q
                        FROM    filter f
                            CROSS APPLY (
                                SELECT  ',' + QUOTENAME([value],CHAR(39))
                                FROM    [sa].[FilterData]
                                WHERE   [filter_id] = f.[id] AND [column_num] = f.[n]
                                FOR XML PATH('')
                            ) v(v)
                    )
                    INSERT INTO @filterTab (   [id], [query] )
                    SELECT DISTINCT id, '(' + STUFF(v.v,1,5,'') + ')'
                    FROM    [filter] f
                        CROSS APPLY (
                            SELECT  ' AND ' + j.q
                            FROM    [joined] j
                            WHERE   f.[id] = j.[id]
                            FOR XML PATH('')
                        ) v(v);

                    -- GroupBy
                    IF @GroupByPN = 1
                        SET @sqlGroupBy += ' AND [PN] ' + COALESCE('= ' + QUOTENAME(@PN,CHAR(39)), 'IS NULL');

                    IF @GroupByModel = 1
                        SET @sqlGroupBy += ' AND [Model] ' + COALESCE('= ' + QUOTENAME(@Model,CHAR(39)), 'IS NULL');

                    SELECT  @sqlGroupBy += ' AND ' + sa._QuoteName(gb.[column_num])
                                        +     COALESCE('=' + QUOTENAME([vt].[Value],CHAR(39)), ' IS NULL')
                    FROM    sa.[GroupBy] gb JOIN
                            @ValuesTab vt ON vt.[Num] = gb.[column_num]
                    WHERE   [operation_id] = @LineOpId;

                    -- Generate query key
                    UPDATE  @ConditionTab
                    SET     [query_key] = HASHBYTES('MD5', @sqlGroupBy + [column_num] + [value]);

                    -- Build query
                    SELECT  @sqlStm     += ',SUM(CASE WHEN t.[ID] > ' + COALESCE(a.[tid],'0')
                                    +     ' AND ' + sa._QuoteName(c.[column_num]) + ' = ' + QUOTENAME(c.[value],CHAR(39))
                                    +     ' THEN 1 ELSE 0 END) as ' + QUOTENAME(c.[column_num]),
                            @sqlWhere += ' OR (' + sa._QuoteName(c.[column_num]) + '=' + QUOTENAME(c.[value],CHAR(39))
                                    +     COALESCE(' AND ' + f.[query],'') + ')',
                            @sqlPivot += ',' + QUOTENAME(c.[column_num])
                    FROM    @ConditionTab c LEFT JOIN
                            @filterTab f ON f.[id] = c.[filter_id]
                        OUTER APPLY (
                            SELECT TOP(1) CAST([traceability_id] AS varchar(30)) AS [tid]
                            FROM    sa.[Alerts]
                            WHERE   [operation_id] = @LineOpId
                                    AND [timestamp] >= DATEADD(MINUTE,-@TimeSpan,@TIMESTAMP)
                                    AND     [query_key] = c.[query_key]
                            ORDER BY [id] DESC
                        ) a;

                    -- Combine all
                    SET @sqlStm =   ' SELECT Name,Value'
                            +   ' FROM ('
                            +   '   SELECT ' + STUFF(@sqlStm,1,1,'')
                            +   '   FROM     [dbo].[_TRACEABILITY] t WITH (NOLOCK) LEFT JOIN'
                            +   '                 [dbo].[_TRACEABILITY_EXT] e WITH (NOLOCK) ON e.ID = t.ID'
                            +   '   WHERE [StationOP] = @StationOP'
                            +   '         AND [Timestamp] > DATEADD(MINUTE,-@TimeSpan,@TIMESTAMP)'
                            +   '         AND [Timestamp] <= @TIMESTAMP' + @sqlGroupBy
                            +   '         AND (' + STUFF(@sqlWhere,1,4,'') + ')'
                            +   '         AND [MasterPart] = 0'
                            +   '   ) as dataSource'
                            +   '   UNPIVOT ('
                            +   '     Value FOR Name IN (' + STUFF(@sqlPivot,1,1,'') + ')'
                            +   '   ) as up'
                            +   '   WHERE Value > 0';

                    SET @sqlPrm     = '@StationOP int, @TimeSpan int, @TIMESTAMP datetime2(3)';

                    -- Execute query
                    INSERT INTO @SimpleAlertTab (   [num], [value] )
                    EXEC sp_executesql @sqlStm, @sqlPrm, @StationOP = @StationOP,
                                       @TimeSpan = @TimeSpan, @Timestamp = @Timestamp;

                    -- Log error
                    INSERT INTO sa.Alerts (operation_id, condition, traceability_id,
                                       [timestamp], query_key, output_message)
                    SELECT  @LineOpId, [vt].[Name] + ':' + [vt].[Value],
                            @inserted_Id, @TIMESTAMP, [ct].[query_key], [oa].[Value]
                    FROM    @SimpleAlertTab sa JOIN
                            @ConditionTab ct ON [ct].[column_num] = [sa].[num] JOIN
                            @ValuesTab vt ON [vt].[Num] = [sa].[num]
                        OUTER APPLY (
                            SELECT  vto.[Value] AS [Value]
                            FROM    @ValuesTab vto
                            WHERE   [ct].output_num IS NOT NULL
                                    AND [vto].[Num] = [ct].output_num
                        ) oa
                    WHERE   [sa].[value] % [ct].[Limit] = 0;

                END

            END TRY
            BEGIN CATCH
                INSERT INTO    dbo.TX_Log ([Message_Type], [Message])
                VALUES ('SA', ERROR_MESSAGE() + ' | Line: ' + CAST(ERROR_LINE() AS VARCHAR));
            END CATCH

        END
        SET @LastStep = '14 - Simple Alerts';
        UPDATE @StepLog SET status = 'OK' WHERE idx = 14;
        ------------ END --------------------  Simple Alerts -------------------- END -------------

        ----------- START ------------------- Trend Alerts -------------------- START ------------
        /*
        IF (   dbo._TA_Parameter('TrendAlerts_Module',0) = 1 )
            AND
            (   @isMasterPart = 0 )
            AND
            (   @FTQ_Result <> 'UTT' )
            AND
            (   EXISTS(SELECT * FROM [trnd].[Operation] WHERE [operation_id] = @LineOpId AND [Active] = 1) )   BEGIN

            BEGIN TRY

                    DECLARE @TrendOutput AS table (id int, idx tinyint IDENTITY);

                    UPDATE  [trnd].[Counter]
                    SET     [counter] += 1,
                            [last_update] = @Timestamp
                    OUTPUT  [Inserted].[counter] INTO @TrendOutput
                    WHERE   [operation_id] = @LineOpId
                            AND [pn] = COALESCE(@PN,'');

                    IF @@ROWCOUNT = 0 BEGIN
                        INSERT INTO [trnd].[Counter] (   [operation_id], [pn], [counter], [first_id], [last_update], [previous_range_id] )
                        VALUES     (   @LineOpId, COALESCE(@PN,''), 1, @inserted_Id, @TIMESTAMP, 0 );

                    END

                    ELSE IF (SELECT [id] FROM @TrendOutput) = 1 BEGIN
                        UPDATE  [trnd].[Counter]
                        SET     [first_id] = @inserted_Id
                        WHERE   [operation_id] = @LineOpId
                                AND [pn] = COALESCE(@PN,'');

                    END

                    ELSE IF (SELECT [id] FROM @TrendOutput) >= (SELECT [sampleSize] FROM [trnd].[Operation] WHERE [operation_id] = @LineOpId) BEGIN
                        INSERT INTO [trnd].[Range] (   [operation_id], [pn], [first_id], [last_id], [previous_range_id] )
                        OUTPUT  [Inserted].[id] INTO @TrendOutput
                        SELECT  @LineOpId, [pn], [first_id], @inserted_Id, [previous_range_id]
                        FROM    [trnd].[Counter]
                        WHERE   [operation_id] = @LineOpId
                                AND [pn] = COALESCE(@PN,'');

                        UPDATE  [trnd].[Counter]
                        SET     [counter] = 0,
                                [previous_range_id] = (SELECT [id] FROM @TrendOutput WHERE [idx] = 2)
                        WHERE   [operation_id] = @LineOpId
                                AND [pn] = COALESCE(@PN,'');

                    END

            END TRY
            BEGIN CATCH
                INSERT INTO    dbo.TX_Log ([Message_Type], [Message])
                VALUES ('TRND', ERROR_MESSAGE());
            END CATCH

        END
        */
        ------------ END --------------------  Trend Alerts -------------------- END -------------

        -- En modo debug revertimos todo — ningun dato fue guardado
        IF @Debug = 1 BEGIN
            IF @@TRANCOUNT > 0 ROLLBACK TRAN _DEBUG_WRAP
            PRINT '==============================='
            PRINT '>>> DEBUG MODE: ROLLBACK aplicado'
            PRINT '>>> Ningun dato fue insertado en ninguna tabla'
            PRINT '>>> inserted_Id simulado: ' + ISNULL(CAST(@inserted_Id as varchar), 'NULL')
            PRINT '==============================='
        END

    END TRY
    BEGIN CATCH

        PRINT '==============================='
        PRINT '!!! SP FALLO EN PASO: ' + @LastStep
        PRINT '!!! ERROR:  ' + ERROR_MESSAGE()
        PRINT '!!! LINEA:  ' + CAST(ERROR_LINE() as varchar)
        PRINT '!!! ESTADO: ' + CAST(ERROR_STATE() as varchar)
        PRINT '!!! PROC:   ' + ISNULL(ERROR_PROCEDURE(), 'interno')
        PRINT '==============================='

        -- Marcar paso fallido y pasos omitidos en el log
        DECLARE @_failIdx tinyint = ISNULL((SELECT MAX(idx) FROM @StepLog WHERE status = 'OK'), -1) + 1;
        UPDATE @StepLog SET status = 'FALLO'   WHERE idx = @_failIdx;
        UPDATE @StepLog SET status = 'OMITIDO' WHERE idx > @_failIdx;

        IF @Debug = 1 BEGIN
            -- En debug: revertir la transaccion externa si aun esta abierta
            IF @@TRANCOUNT > 0 ROLLBACK TRAN
            PRINT '>>> DEBUG MODE: ROLLBACK por error - ningun dato guardado'
        END ELSE BEGIN
            UPDATE  TA_BUFFER_TABLE
            SET     [PROCESSING_ERROR] = ERROR_STATE(), [ERROR_MESSAGE] = ERROR_MESSAGE()
            WHERE   ID=@ID;
        END

    END CATCH

    -- Resumen de pasos (siempre se imprime, con o sin error)
    DECLARE @_summary varchar(max) = CHAR(13) + CHAR(10) + '===============================' + CHAR(13) + CHAR(10);
    SET @_summary += '=== RESUMEN DE PASOS ===' + CHAR(13) + CHAR(10);
    SET @_summary += '===============================' + CHAR(13) + CHAR(10);
    SELECT @_summary += '  [' + status + ']' + REPLICATE(' ', 10 - LEN(status)) + name + CHAR(13) + CHAR(10)
    FROM @StepLog ORDER BY idx;
    SET @_summary += '===============================';
    PRINT @_summary;

IF(@inserted_Id IS NULL)
begin
    PRINT 'ID: ' + CONVERT(VARCHAR, @ID) + ', Timestamp: ' + CONVERT(VARCHAR, @TIMESTAMP) + ', StationID: ' + @StationID + ', Serial: ' + @Serial
end
RETURN @inserted_Id

END
