IF OBJECT_ID(N'dbo.NHC_ParseJobRun', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.NHC_ParseJobRun (
        run_id bigint IDENTITY PRIMARY KEY,
        job_id uniqueidentifier NOT NULL,
        agent_session_id int NOT NULL,
        job_started_at datetime NOT NULL,
        previous_history_id int NOT NULL,
        processed_count int NOT NULL DEFAULT 0,
        error_count int NOT NULL DEFAULT 0,
        pending_count int NOT NULL,
        finished bit NOT NULL DEFAULT 0,
        CONSTRAINT UQ_NHC_ParseJobRun_Execution UNIQUE (job_id, agent_session_id, job_started_at),
        CONSTRAINT CK_NHC_ParseJobRun_Counts CHECK (
            error_count >= 0 AND processed_count >= error_count AND pending_count >= 0
        )
    );
    CREATE INDEX IX_NHC_ParseJobRun_History ON dbo.NHC_ParseJobRun (job_id, previous_history_id, job_started_at);
END
GO

CREATE OR ALTER PROCEDURE dbo.NHC_SaveParseJobRun
    @RunId bigint OUTPUT,
    @ProcessedDelta int,
    @ErrorDelta int,
    @Pending int,
    @Finished bit
AS
BEGIN
    SET NOCOUNT ON;

    BEGIN TRY
        IF @RunId IS NULL
        BEGIN
            DECLARE @JobId uniqueidentifier, @AgentSessionId int, @JobStartedAt datetime;
            DECLARE @PreviousHistoryId int;
            SELECT @JobId = j.job_id, @AgentSessionId = a.session_id, @JobStartedAt = a.start_execution_date
            FROM msdb.dbo.sysjobs j WITH (NOLOCK)
            JOIN msdb.dbo.sysjobactivity a WITH (NOLOCK) ON a.job_id = j.job_id
            WHERE j.name = REPLACE(DB_NAME(), '_', ' ') + N' - Parse Results'
              AND a.session_id = (SELECT MAX(session_id) FROM msdb.dbo.syssessions WITH (NOLOCK))
              AND a.start_execution_date IS NOT NULL AND a.stop_execution_date IS NULL
              AND UPPER(APP_NAME()) LIKE N'SQLAGENT - TSQL JOBSTEP (JOB '
                  + UPPER(CONVERT(varchar(34), CONVERT(binary(16), j.job_id), 1)) + N' : STEP %)';
            IF @JobId IS NULL RETURN;

            SELECT @RunId = run_id
            FROM dbo.NHC_ParseJobRun WITH (NOLOCK)
            WHERE job_id = @JobId AND agent_session_id = @AgentSessionId AND job_started_at = @JobStartedAt;

            IF @RunId IS NULL
            BEGIN
                SELECT @PreviousHistoryId = ISNULL(MAX(instance_id), 0)
                FROM msdb.dbo.sysjobhistory WITH (NOLOCK)
                WHERE job_id = @JobId AND step_id = 0 AND run_status <> 4;

                INSERT dbo.NHC_ParseJobRun (job_id, agent_session_id, job_started_at, previous_history_id, pending_count)
                VALUES (@JobId, @AgentSessionId, @JobStartedAt, @PreviousHistoryId, @Pending);
                SET @RunId = CONVERT(bigint, SCOPE_IDENTITY());
                RETURN;
            END
        END

        -- Deltas preserve prior attempts when SQL Agent retries a step in the same execution.
        UPDATE dbo.NHC_ParseJobRun
        SET processed_count = processed_count + @ProcessedDelta,
            error_count = error_count + @ErrorDelta,
            pending_count = @Pending,
            finished = @Finished
        WHERE run_id = @RunId;
    END TRY
    BEGIN CATCH
        SET @RunId = NULL;
        PRINT N'Parse Results: no se pudo guardar el avance.';
    END CATCH
END
GO
