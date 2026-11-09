from sqlalchemy import MetaData, Table, Column, Integer, String, Float, Text, ForeignKey, UniqueConstraint

nhc_metadata = MetaData()

nhc_plant = Table(
    'NHC_Plant', nhc_metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('name', String(100), nullable=False, unique=True),
    Column('created_at', String(40), nullable=False),
    Column('updated_at', String(40), nullable=False)
)

nhc_client = Table(
    'NHC_Client', nhc_metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('plant_id', Integer, ForeignKey('NHC_Plant.id'), nullable=False),
    Column('name', String(100), nullable=False),
    Column('created_at', String(40), nullable=False),
    Column('updated_at', String(40), nullable=False),
    UniqueConstraint('plant_id', 'name', name='UQ_NHC_CLIENT')
)

nhc_area = Table(
    'NHC_Area', nhc_metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('client_id', Integer, ForeignKey('NHC_Client.id'), nullable=False),
    Column('name', String(100), nullable=False),
    Column('database_name', String(128), nullable=False),
    Column('created_at', String(40), nullable=False),
    Column('updated_at', String(40), nullable=False),
    UniqueConstraint('client_id', 'name', name='UQ_NHC_AREA')
)

nhc_workflow_project = Table(
    'NHC_Workflow_Project', nhc_metadata,
    Column('id', String(36), primary_key=True),
    Column('name', String(150), nullable=False),
    Column('cell_id', Integer, nullable=False),
    Column('cell_name', String(100), nullable=False),
    Column('area_id', Integer, ForeignKey('NHC_Area.id'), nullable=True),
    Column('theme', String(10), default="light"),
    Column('created_at', String(40), nullable=False),
    Column('updated_at', String(40), nullable=False)
)

nhc_workflow_node = Table(
    'NHC_Workflow_Node', nhc_metadata,
    Column('id', String(36), primary_key=True),
    Column('project_id', String(36), ForeignKey('NHC_Workflow_Project.id', ondelete='CASCADE'), nullable=False),
    Column('type', String(30), nullable=False),
    Column('position_x', Float, nullable=False),
    Column('position_y', Float, nullable=False),
    Column('data', Text, nullable=True)
)

nhc_workflow_edge = Table(
    'NHC_Workflow_Edge', nhc_metadata,
    Column('id', String(36), primary_key=True),
    Column('project_id', String(36), ForeignKey('NHC_Workflow_Project.id', ondelete='CASCADE'), nullable=False),
    Column('source', String(36), nullable=False),
    Column('target', String(36), nullable=False),
    Column('source_handle', String(50), nullable=True),
    Column('target_handle', String(50), nullable=True),
    Column('label', String(150), nullable=True),
    Column('type', String(30), nullable=True),
    Column('animated', Integer, default=0)
)

nhc_workflow_node_model = Table(
    'NHC_Workflow_Node_Model', nhc_metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('node_id', String(36), ForeignKey('NHC_Workflow_Node.id', ondelete='CASCADE'), nullable=False),
    Column('model_number', String(100), nullable=False),
    Column('created_at', String(40), nullable=False),
    UniqueConstraint('node_id', 'model_number', name='UQ_NHC_NODE_MODEL')
)

nhc_area_flow_node = Table(
    'NHC_Area_Flow_Node', nhc_metadata,
    Column('id', String(36), primary_key=True),
    Column('client_id', Integer, ForeignKey('NHC_Client.id'), nullable=False),
    Column('type', String(30), nullable=False),
    Column('workflow_project_id', String(36), ForeignKey('NHC_Workflow_Project.id'), nullable=True),
    Column('position_x', Float, nullable=False),
    Column('position_y', Float, nullable=False),
    Column('data', Text, nullable=True)
)

nhc_area_flow_edge = Table(
    'NHC_Area_Flow_Edge', nhc_metadata,
    Column('id', String(36), primary_key=True),
    Column('client_id', Integer, ForeignKey('NHC_Client.id'), nullable=False),
    Column('source', String(36), nullable=False),
    Column('target', String(36), nullable=False),
    Column('source_handle', String(50), nullable=True),
    Column('target_handle', String(50), nullable=True),
    Column('label', String(150), nullable=True),
    Column('type', String(30), nullable=True),
    Column('animated', Integer, default=0)
)
