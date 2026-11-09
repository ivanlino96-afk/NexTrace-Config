-- Hace area_id nullable en NHC_Workflow_Project (ya existente con NOT NULL).
-- Idempotente.

IF COLUMNPROPERTY(OBJECT_ID('dbo.NHC_Workflow_Project'), 'area_id', 'AllowsNull') = 0
    ALTER TABLE dbo.NHC_Workflow_Project ALTER COLUMN area_id INT NULL;
