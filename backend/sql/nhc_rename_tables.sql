-- Renombra tablas NHC_* al estilo NHC_Pascalcase (ej. NHC_AREA -> NHC_Area)
-- Idempotente: solo renombra si el nombre viejo existe y el nuevo no.

DECLARE @renames TABLE (old_name NVARCHAR(128), new_name NVARCHAR(128));
INSERT INTO @renames (old_name, new_name) VALUES
    ('NHC_PLANT', 'NHC_Plant'),
    ('NHC_CLIENT', 'NHC_Client'),
    ('NHC_AREA', 'NHC_Area'),
    ('NHC_WORKFLOW_PROJECT', 'NHC_Workflow_Project'),
    ('NHC_WORKFLOW_NODE', 'NHC_Workflow_Node'),
    ('NHC_WORKFLOW_EDGE', 'NHC_Workflow_Edge'),
    ('NHC_WORKFLOW_NODE_MODEL', 'NHC_Workflow_Node_Model');

DECLARE @old NVARCHAR(128), @new NVARCHAR(128), @tmp NVARCHAR(128);
DECLARE cur CURSOR FOR SELECT old_name, new_name FROM @renames;
OPEN cur;
FETCH NEXT FROM cur INTO @old, @new;
WHILE @@FETCH_STATUS = 0
BEGIN
    -- OBJECT_ID() compara case-insensitive (collation default), por eso NHC_AREA
    -- y NHC_Area resuelven al mismo objeto y el rename nunca corría.
    -- sys.tables + COLLATE ..._CS_AS fuerza comparación exacta de mayúsculas/minúsculas.
    IF EXISTS (SELECT 1 FROM sys.tables WHERE SCHEMA_NAME(schema_id) = 'dbo' AND name COLLATE Latin1_General_CS_AS = @old COLLATE Latin1_General_CS_AS)
       AND NOT EXISTS (SELECT 1 FROM sys.tables WHERE SCHEMA_NAME(schema_id) = 'dbo' AND name COLLATE Latin1_General_CS_AS = @new COLLATE Latin1_General_CS_AS)
    BEGIN
        -- Rename de solo-mayúsculas requiere paso intermedio: en collation
        -- case-insensitive, sp_rename directo a un nombre que solo difiere en
        -- case lo ve como colisión consigo mismo y no aplica el cambio.
        SET @tmp = @old + N'_tmprn';
        EXEC sp_rename @old, @tmp;
        EXEC sp_rename @tmp, @new;
    END
    FETCH NEXT FROM cur INTO @old, @new;
END
CLOSE cur;
DEALLOCATE cur;
