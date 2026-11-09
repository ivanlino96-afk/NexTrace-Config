IF OBJECT_ID('dbo.NHC_Plant', 'U') IS NULL
CREATE TABLE dbo.NHC_Plant (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    name          NVARCHAR(100) NOT NULL UNIQUE,
    created_at    NVARCHAR(40) NOT NULL,
    updated_at    NVARCHAR(40) NOT NULL
);

IF OBJECT_ID('dbo.NHC_Client', 'U') IS NULL
CREATE TABLE dbo.NHC_Client (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    plant_id      INT NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Plant(id),
    name          NVARCHAR(100) NOT NULL,
    created_at    NVARCHAR(40) NOT NULL,
    updated_at    NVARCHAR(40) NOT NULL,
    CONSTRAINT UQ_NHC_CLIENT UNIQUE (plant_id, name)
);

IF OBJECT_ID('dbo.NHC_Area', 'U') IS NULL
CREATE TABLE dbo.NHC_Area (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    client_id     INT NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Client(id),
    name          NVARCHAR(100) NOT NULL,
    database_name NVARCHAR(128) NOT NULL,
    created_at    NVARCHAR(40) NOT NULL,
    updated_at    NVARCHAR(40) NOT NULL,
    CONSTRAINT UQ_NHC_AREA UNIQUE (client_id, name)
);

IF OBJECT_ID('dbo.NHC_Workflow_Project', 'U') IS NULL
CREATE TABLE dbo.NHC_Workflow_Project (
    id            NVARCHAR(36) PRIMARY KEY,
    name          NVARCHAR(150) NOT NULL,
    cell_id       INT NOT NULL,
    cell_name     NVARCHAR(100) NOT NULL,
    area_id       INT NULL FOREIGN KEY REFERENCES dbo.NHC_Area(id),
    theme         NVARCHAR(10) DEFAULT 'light',
    created_at    NVARCHAR(40) NOT NULL,
    updated_at    NVARCHAR(40) NOT NULL
);

IF OBJECT_ID('dbo.NHC_Workflow_Node', 'U') IS NULL
CREATE TABLE dbo.NHC_Workflow_Node (
    id            NVARCHAR(36) PRIMARY KEY,
    project_id    NVARCHAR(36) NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Workflow_Project(id) ON DELETE CASCADE,
    type          NVARCHAR(30) NOT NULL,
    position_x    FLOAT NOT NULL,
    position_y    FLOAT NOT NULL,
    data          NVARCHAR(MAX) NULL
);

IF OBJECT_ID('dbo.NHC_Workflow_Edge', 'U') IS NULL
CREATE TABLE dbo.NHC_Workflow_Edge (
    id            NVARCHAR(36) PRIMARY KEY,
    project_id    NVARCHAR(36) NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Workflow_Project(id) ON DELETE CASCADE,
    source        NVARCHAR(36) NOT NULL,
    target        NVARCHAR(36) NOT NULL,
    source_handle NVARCHAR(50) NULL,
    target_handle NVARCHAR(50) NULL,
    label         NVARCHAR(150) NULL,
    type          NVARCHAR(30) NULL,
    animated      INT DEFAULT 0
);

IF OBJECT_ID('dbo.NHC_Workflow_Node_Model', 'U') IS NULL
CREATE TABLE dbo.NHC_Workflow_Node_Model (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    node_id       NVARCHAR(36) NOT NULL FOREIGN KEY REFERENCES dbo.NHC_Workflow_Node(id) ON DELETE CASCADE,
    model_number  NVARCHAR(100) NOT NULL,
    created_at    NVARCHAR(40) NOT NULL,
    CONSTRAINT UQ_NHC_NODE_MODEL UNIQUE (node_id, model_number)
);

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
