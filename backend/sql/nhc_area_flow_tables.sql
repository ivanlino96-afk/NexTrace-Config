-- Crea tablas NHC_Area_Flow_Node / NHC_Area_Flow_Edge en bases ya existentes.
-- Idempotente.

IF OBJECT_ID('dbo.NHC_Area_Flow_Node', 'U') IS NULL
CREATE TABLE dbo.NHC_Area_Flow_Node (
    id                  NVARCHAR(36) PRIMARY KEY,
    client_id           INT NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Client(id),
    type                NVARCHAR(30) NOT NULL,
    workflow_project_id NVARCHAR(36) NULL FOREIGN KEY REFERENCES dbo.NHC_Workflow_Project(id),
    position_x          FLOAT NOT NULL,
    position_y          FLOAT NOT NULL,
    data                NVARCHAR(MAX) NULL
);

IF OBJECT_ID('dbo.NHC_Area_Flow_Edge', 'U') IS NULL
CREATE TABLE dbo.NHC_Area_Flow_Edge (
    id            NVARCHAR(36) PRIMARY KEY,
    client_id     INT NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Client(id),
    source        NVARCHAR(36) NOT NULL,
    target        NVARCHAR(36) NOT NULL,
    source_handle NVARCHAR(50) NULL,
    target_handle NVARCHAR(50) NULL,
    label         NVARCHAR(150) NULL,
    type          NVARCHAR(30) NULL,
    animated      INT DEFAULT 0
);
