import os
import urllib.parse
from typing import Optional, Dict, Any
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker, Session
from .models import metadata, ta_line_cell, ta_assembly_def, ta_line_group, ta_line_operation, station_blacklist

class DatabaseManager:
    def __init__(self):
        self.engine: Optional[Engine] = None
        self.SessionLocal: Optional[sessionmaker] = None
        self.is_simulation: bool = True
        self.current_config: Dict[str, Any] = {
            "host": "localhost",
            "port": "1433",
            "database": "NexTrace_CD6",
            "user": "sa",
            "pass": "",
            "driver": "ODBC Driver 17 for SQL Server",
            "status": "disconnected"
        }
        
    def initialize(self, config: Optional[Dict[str, Any]] = None):
        """
        Initializes the database engine.
        If config is provided and contains connection parameters, attempts to connect to SQL Server.
        Otherwise, or on failure, falls back to SQLite in-memory/local simulation mode.
        """
        if config:
            self.current_config.update(config)

        # Try to connect to SQL Server if it's not the default simulation parameters or if explicitly set to connect
        if config and config.get("status") == "connected" and config.get("host") != "localhost":
            try:
                host = config["host"]
                port = config.get("port")
                db = config["database"]
                user = config["user"]
                password = urllib.parse.quote_plus(config["pass"])
                driver = config["driver"]
                
                # Format URL: mssql+pyodbc://user:password@host[:port]/database?driver=driver_name
                port_str = f":{port}" if port and str(port).strip() else ""
                connection_url = f"mssql+pyodbc://{user}:{password}@{host}{port_str}/{db}?driver={driver}"
                
                engine = create_engine(
                    connection_url,
                    pool_pre_ping=True,
                    pool_recycle=3600
                )
                
                # Verify connection by running a quick ping query
                from sqlalchemy import text
                with engine.connect() as conn:
                    conn.execute(text("SELECT 1;"))
                
                self.engine = engine
                self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
                self.is_simulation = False
                self.current_config["status"] = "connected"
                port_log_str = f":{port}" if port else ""
                print(f"Connected to Production SQL Server at {host}{port_log_str}")
                return True
            except Exception as e:
                print(f"Failed to connect to SQL Server: {e}. Falling back to Simulation Mode.")
                # fall through to SQLite fallback
        
        # SQLite simulation database setup
        db = self.current_config.get("database") or "NexTrace_CD6"
        print(f"Initializing Database in Simulation Mode (SQLite) for database {db}...")
        db_path = f"simulation_{db}.db"
        self.engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
        self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
        self.is_simulation = True
        self.current_config["status"] = "disconnected" # in simulation, connection to SQL Server is offline
        
        # Create tables and seed mock data
        metadata.create_all(bind=self.engine)
        self._seed_mock_data()
        return False

    def test_connection(self, config: Dict[str, Any]) -> tuple[bool, str]:
        """
        Tests connection to SQL Server with given configuration without changing the active engine.
        Returns (success, message).
        """
        try:
            host = config["host"]
            port = config.get("port")
            db = config["database"]
            user = config["user"]
            password = urllib.parse.quote_plus(config["pass"])
            driver = config["driver"]
            
            port_str = f":{port}" if port and str(port).strip() else ""
            connection_url = f"mssql+pyodbc://{user}:{password}@{host}{port_str}/{db}?driver={driver}"
            
            test_engine = create_engine(
                connection_url,
                connect_args={"timeout": 5}, # Short timeout for response
                pool_pre_ping=False
            )
            
            with test_engine.connect() as conn:
                # Direct SQL Server connection test query
                from sqlalchemy import text
                conn.execute(text("SELECT 1;"))
            
            return True, "Ping exitoso. Conexión de red establecida con SQL Server."
        except Exception as e:
            return False, str(e)

    def discover_databases(self, config: Dict[str, Any]) -> list[str]:
        """
        Discovers all accessible databases on the server using given config parameters.
        """
        if config.get("is_simulation", True) or config.get("host") == "localhost":
            return ["NexTrace_CD6", "NexTrace_P702", "NexTrace_P708"]
            
        try:
            host = config["host"]
            port = config.get("port")
            db = config.get("database") or "master"
            user = config["user"]
            password = urllib.parse.quote_plus(config["pass"])
            driver = config["driver"]
            
            port_str = f":{port}" if port and str(port).strip() else ""
            connection_url = f"mssql+pyodbc://{user}:{password}@{host}{port_str}/{db}?driver={driver}"
            
            test_engine = create_engine(
                connection_url,
                connect_args={"timeout": 5},
                pool_pre_ping=False
            )
            
            with test_engine.connect() as conn:
                from sqlalchemy import text
                query = """
                SELECT name FROM sys.databases WITH (NOLOCK)
                WHERE name NOT IN ('master', 'tempdb', 'model', 'msdb')
                AND HAS_DBACCESS(name) = 1;
                """
                res = conn.execute(text(query)).fetchall()
                return [row[0] for row in res]
        except Exception as e:
            print("Error discovering databases:", e)
            raise e

    def get_session(self) -> Session:
        if not self.SessionLocal:
            self.initialize()
        return self.SessionLocal()

    def _seed_mock_data(self):
        """Seeds initial mock data in SQLite if the tables are empty."""
        db = self.current_config.get("database") or "NexTrace_CD6"
        session = self.SessionLocal()
        try:
            # 1. Cells
            if session.query(ta_line_cell).count() == 0:
                print(f"Seeding Cells for {db}...")
                session.execute(ta_line_cell.insert(), [
                    {"ID": 1, "NAME": f"POWER 1 ({db})"},
                    {"ID": 2, "NAME": f"CHASSIS LINE B ({db})"},
                    {"ID": 3, "NAME": f"WELDING CELL 5 ({db})"}
                ])
                session.commit()

            # 2. Assemblies
            if session.query(ta_assembly_def).count() == 0:
                print(f"Seeding AssemblyDefs for {db}...")
                session.execute(ta_assembly_def.insert(), [
                    {"id": 1, "Name": "T_BUSH", "Description": f"Tele Bushing Component Def for {db}", "Parent": None, "MainSerial": 1, "SerialLength": 12},
                    {"id": 2, "Name": "UJLBL", "Description": f"Upper Jacket Label Component for {db}", "Parent": "LJLBL", "MainSerial": 0, "SerialLength": 10},
                    {"id": 3, "Name": "LJLBL", "Description": f"Lower Jacket Label Component for {db}", "Parent": None, "MainSerial": 1, "SerialLength": 10},
                    {"id": 4, "Name": "BAT_MOD", "Description": f"Battery Module Pack Layer for {db}", "Parent": None, "MainSerial": 1, "SerialLength": 16}
                ])
                session.commit()

            # 3. Groups
            if session.query(ta_line_group).count() == 0:
                print(f"Seeding LineGroups for {db}...")
                session.execute(ta_line_group.insert(), [
                    {
                        "id": 101,
                        "id_CELL": 1,
                        "OP": 1610,
                        "Description": f"Assemble Tele Bushing - Station 2 ({db})",
                        "AssemblyName": "T_BUSH",
                        "isAsmOP_or_FTC": 1,
                        "Force_UTT_Check": 0,
                        "Force_EmptySerials": 0,
                        "PLC_PassValue": "9999"
                    },
                    {
                        "id": 102,
                        "id_CELL": 1,
                        "OP": 1615,
                        "Description": f"Main Circuit Calibration Node ({db})",
                        "AssemblyName": "LJLBL",
                        "isAsmOP_or_FTC": 0,
                        "Force_UTT_Check": 1,
                        "Force_EmptySerials": 0,
                        "PLC_PassValue": "9999"
                    },
                    {
                        "id": 103,
                        "id_CELL": 2,
                        "OP": 1820,
                        "Description": f"Underbody Carrier Assembly Group ({db})",
                        "AssemblyName": "UJLBL",
                        "isAsmOP_or_FTC": 1,
                        "Force_UTT_Check": 0,
                        "Force_EmptySerials": 0,
                        "PLC_PassValue": "9999"
                    },
                    {
                        "id": 104,
                        "id_CELL": 3,
                        "OP": 2110,
                        "Description": f"Robotic Spot Welding Group ({db})",
                        "AssemblyName": "BAT_MOD",
                        "isAsmOP_or_FTC": 0,
                        "Force_UTT_Check": 0,
                        "Force_EmptySerials": 1,
                        "PLC_PassValue": "1234"
                    }
                ])
                session.commit()

            # 4. Operations
            if session.query(ta_line_operation).count() == 0:
                print(f"Seeding LineOperations for {db}...")
                if "P702" in db:
                    ops = [
                        {
                            "ID": 201,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD702524A01",
                            "StationName": f"OP83A: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        },
                        {
                            "ID": 202,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD702524A02",
                            "StationName": f"OP83B: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        }
                    ]
                elif "P708" in db:
                    ops = [
                        {
                            "ID": 201,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD708524B01",
                            "StationName": f"OP83A: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        },
                        {
                            "ID": 202,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD708524B02",
                            "StationName": f"OP83B: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        }
                    ]
                else: # CD6 / Default
                    ops = [
                        {
                            "ID": 201,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD802524X02",
                            "StationName": f"OP83A: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        },
                        {
                            "ID": 202,
                            "id_GROUP": 101,
                            "StationOP": 1610,
                            "StationID": "SD802524X03",
                            "StationName": f"OP83B: Assemble Tele Bushing for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 0
                        },
                        {
                            "ID": 203,
                            "id_GROUP": 102,
                            "StationOP": 1615,
                            "StationID": "SD802524Y01",
                            "StationName": f"OP85: Calibration Node Alpha for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 1,
                            "FTQ_DATA_Result": 1,
                            "FTQ_DATA_UTT": 0,
                            "DoNotMove": 0
                        },
                        {
                            "ID": 204,
                            "id_GROUP": 103,
                            "StationOP": 1820,
                            "StationID": "CH8123A99",
                            "StationName": f"OP90: Underbody Carrier Mount for {db}",
                            "Deleted": 0,
                            "Complex_FTQ": 0,
                            "FTQ_DATA_Result": None,
                            "FTQ_DATA_UTT": None,
                            "DoNotMove": 1
                        }
                    ]
                session.execute(ta_line_operation.insert(), ops)
                session.commit()
        except Exception as e:
            session.rollback()
            print(f"Error seeding mock data: {e}")
        finally:
            session.close()

    def get_audit_comparison(self, nextrace_db: str, global_db: str, force_refresh: bool = False) -> dict:
        """
        Runs an audit between the given NexTrace database and the Global Traceability database.
        Applies validation rules (StationID must start with SD and have exactly 11 characters).
        Uses a local JSON file cache to prevent hitting database queries repeatedly unless forced.
        """
        import json
        nextrace_db = nextrace_db.strip()
        global_db = global_db.strip()
        cache_filename = f"audit_cache_{nextrace_db}_{global_db}.json"
        
        cached_data = None
        if not force_refresh and os.path.exists(cache_filename):
            try:
                with open(cache_filename, "r") as cf:
                    cached_data = json.load(cf)
                    print(f"Loaded raw audit stations from local JSON cache: {cache_filename}")
            except Exception as ce:
                print(f"Error reading audit cache file: {ce}")

        # Fetch blacklist exclusions from central NexTrace database (always live query, since it's light and changes on omission)
        blacklist_stations = []
        if self.is_simulation:
            session = self.get_session()
            try:
                blacklist_stmt = select(station_blacklist.c.StationID).where(
                    (station_blacklist.c.DatabaseContext == nextrace_db) | 
                    (station_blacklist.c.DatabaseContext == None)
                )
                blacklist_res = session.execute(blacklist_stmt).all()
                blacklist_stations = [row[0] for row in blacklist_res if row[0]]
            finally:
                session.close()
        else:
            blacklist_sql = f"""
            SELECT [StationID] 
            FROM [NexTrace].[dbo].[StationBlacklist] WITH (NOLOCK)
            WHERE [DatabaseContext] = '{nextrace_db}' OR [DatabaseContext] IS NULL;
            """
            try:
                with self.engine.connect() as conn:
                    res = conn.execute(text(blacklist_sql)).fetchall()
                    blacklist_stations = [row[0] for row in res if row[0]]
            except Exception as blacklist_err:
                print(f"Failed to query central blacklist: {blacklist_err}")

        global_stations_names = {}
        if cached_data:
            nextrace_stations = cached_data.get("nextrace_stations", [])
            global_stations = cached_data.get("global_stations", [])
            global_stations_names = cached_data.get("global_stations_names", {})
            nextrace_sql = cached_data.get("nextrace_sql", "")
            global_sql = cached_data.get("global_sql", "")
        else:
            # If not forced, do NOT run query on production database automatically!
            if not force_refresh:
                return {
                    "nextrace_db": nextrace_db,
                    "global_db": global_db,
                    "nextrace_stations_count": 0,
                    "global_stations_count": 0,
                    "missing_in_nextrace": [],
                    "nextrace_sql": "",
                    "global_sql": "",
                    "percent": 0,
                    "audited": False
                }
            
            # Query databases (either SQLite simulation or SQL Server production)
            blacklisted_keywords = ["RECOVERY", "RECUPERACION", "PRUEBA", "PRUEBAS", "TEST", "CALIDAD", "LANZAMIENTO", "ANALISIS", "ANÁLISIS"]
            
            if self.is_simulation:
                session = self.get_session()
                try:
                    result = session.execute(select(ta_line_operation.c.StationID)).all()
                    raw_nextrace_stations = [row[0] for row in result if row[0]]
                finally:
                    session.close()
                
                nextrace_stations = [st for st in raw_nextrace_stations if st.upper().startswith("SD") and len(st) == 11]
                
                if "CD6_Actuators" in global_db:
                    raw_global_stations = [
                        ("SD802524X02", "Main Assembly Op 1"),
                        ("SD802524X03", "Main Assembly Op 2"),
                        ("SD802524X04", "RECOVERY OP"),
                        ("SD802524X05", "Quality Check Test"),
                        ("SD802524Y02", "Pressing Op")
                    ]
                elif "CD6_FinalAssy_Manual" in global_db:
                    raw_global_stations = [
                        ("SD802524X02", "Manual Station"),
                        ("SD802524Y01", "Calidad Station"),
                        ("SD802524Y03", "Valid Station"),
                        ("CH8123A99", "Invalid length")
                    ]
                else:
                    raw_global_stations = [
                        ("SD802524X02", "Basic Op"),
                        ("SD802524Y01", "Lanzamiento Op")
                    ]
                
                global_stations = []
                for st_id, st_name in raw_global_stations:
                    if st_id.upper().startswith("SD") and len(st_id) == 11:
                        st_name_str = str(st_name).upper() if st_name else ""
                        if not any(kw in st_name_str for kw in blacklisted_keywords):
                            global_stations.append(st_id)
                            global_stations_names[st_id] = st_name
                            
                nextrace_sql = f"SELECT DISTINCT [StationID] FROM [{nextrace_db}].[dbo].[TA_LINE_OPERATION] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11;"
                global_sql = f"SELECT DISTINCT [StationID], [StationName] FROM [{global_db}].[dbo].[_status_backup] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11 AND [status] = '9999';"
            else:
                # Production SQL Server Mode
                nextrace_sql = f"SELECT DISTINCT [StationID] FROM [{nextrace_db}].[dbo].[TA_LINE_OPERATION] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11;"
                nextrace_stations = []
                try:
                    with self.engine.connect() as conn:
                        res = conn.execute(text(nextrace_sql)).fetchall()
                        nextrace_stations = [row[0] for row in res if row[0]]
                except Exception as e:
                    print(f"Error querying nextrace stations: {e}")
                    raise ValueError(f"No se pudo consultar la tabla TA_LINE_OPERATION en la base de datos {nextrace_db}: {str(e)}")

                global_table = "_status_backup"
                global_sql = f"SELECT DISTINCT [StationID], [StationName] FROM [{global_db}].[dbo].[{global_table}] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11 AND [status] = '9999';"
                global_stations = []
                
                try:
                    with self.engine.connect() as conn:
                        res = conn.execute(text(global_sql)).fetchall()
                        for row in res:
                            st_id = row[0]
                            st_name = row[1] if len(row) > 1 else ""
                            st_name_str = str(st_name).upper() if st_name else ""
                            if not any(kw in st_name_str for kw in blacklisted_keywords):
                                if st_id:
                                    global_stations.append(st_id)
                                    global_stations_names[st_id] = st_name
                except Exception as e:
                    print(f"Preferred table _status_backup not found or query failed. Performing auto-discovery. Error: {e}")
                    discover_query = f"""
                    SELECT t.name 
                    FROM [{global_db}].sys.tables t WITH (NOLOCK)
                    INNER JOIN [{global_db}].sys.columns c WITH (NOLOCK) ON t.object_id = c.object_id
                    WHERE LOWER(c.name) = 'stationid';
                    """
                    discovered_table = None
                    try:
                        with self.engine.connect() as conn:
                            res = conn.execute(text(discover_query)).fetchall()
                            if res:
                                discovered_table = res[0][0]
                    except Exception as discover_err:
                        print(f"Error discovering tables in global_db {global_db}: {discover_err}")
                    
                    if not discovered_table:
                        discovered_table = "TA_LINE_OPERATION"
                    
                    global_sql = f"SELECT DISTINCT [StationID], [StationName] FROM [{global_db}].[dbo].[{discovered_table}] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11 AND [status] = '9999';"
                    
                    try:
                        with self.engine.connect() as conn:
                            res = conn.execute(text(global_sql)).fetchall()
                            for row in res:
                                st_id = row[0]
                                st_name = row[1] if len(row) > 1 else ""
                                st_name_str = str(st_name).upper() if st_name else ""
                                if not any(kw in st_name_str for kw in blacklisted_keywords):
                                    if st_id:
                                        global_stations.append(st_id)
                                        global_stations_names[st_id] = st_name
                    except Exception as query_err:
                        try:
                            alt_sql = f"SELECT DISTINCT [StationID], [StationName] FROM [{global_db}].[dbo].[Tbl_Trazabilidad] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11 AND [status] = '9999';"
                            with self.engine.connect() as conn:
                                res = conn.execute(text(alt_sql)).fetchall()
                                for row in res:
                                    st_id = row[0]
                                    st_name = row[1] if len(row) > 1 else ""
                                    st_name_str = str(st_name).upper() if st_name else ""
                                    if not any(kw in st_name_str for kw in blacklisted_keywords):
                                        if st_id:
                                            global_stations.append(st_id)
                                            global_stations_names[st_id] = st_name
                                global_sql = alt_sql
                        except Exception as alt_e:
                            # Final absolute fallback to basic StationID select without status or StationName constraints
                            try:
                                fallback_basic_sql = f"SELECT DISTINCT [StationID] FROM [{global_db}].[dbo].[{discovered_table}] WITH (NOLOCK) WHERE [StationID] LIKE 'SD%' AND LEN([StationID]) = 11;"
                                with self.engine.connect() as conn:
                                    res = conn.execute(text(fallback_basic_sql)).fetchall()
                                    for row in res:
                                        if row[0]:
                                            global_stations.append(row[0])
                                            global_stations_names[row[0]] = ""
                                    global_sql = fallback_basic_sql
                            except Exception as final_e:
                                print(f"Both query attempts failed in global_db {global_db}: {final_e}")
                                raise ValueError(f"No se pudo encontrar o consultar una tabla con la columna StationID en la base de datos global {global_db}. Error principal: {str(query_err)}")

            # Save query results to local JSON cache file
            try:
                with open(cache_filename, "w") as cf:
                    json.dump({
                        "nextrace_stations": nextrace_stations,
                        "global_stations": global_stations,
                        "global_stations_names": global_stations_names,
                        "nextrace_sql": nextrace_sql,
                        "global_sql": global_sql
                    }, cf, indent=4)
                    print(f"Saved raw audit stations to local JSON cache: {cache_filename}")
            except Exception as ce:
                print(f"Error writing audit cache file: {ce}")

        # Calculate missing in NexTrace (excluding blacklist)
        missing_in_nextrace = [st for st in global_stations if st not in nextrace_stations and st not in blacklist_stations]
        missing_stations_details = []
        for st in missing_in_nextrace:
            missing_stations_details.append({
                "id": st,
                "name": global_stations_names.get(st, "") or ""
            })
        
        # Calculate percentage using formula: ((nextrace_stations + blacklisted_stations) * 100) / global_stations
        total_count = len(global_stations)
        blacklist_matching_global = [st for st in blacklist_stations if st in global_stations and st not in nextrace_stations]
        effective_nextrace_count = len(nextrace_stations) + len(blacklist_matching_global)
        
        percent = min(100, round((effective_nextrace_count * 100) / total_count)) if total_count > 0 else 100
        
        return {
            "nextrace_db": nextrace_db,
            "global_db": global_db,
            "nextrace_stations_count": len(nextrace_stations),
            "global_stations_count": total_count,
            "missing_in_nextrace": missing_in_nextrace,
            "missing_stations_details": missing_stations_details,
            "nextrace_sql": nextrace_sql,
            "global_sql": global_sql,
            "percent": percent,
            "blacklist_count": len(blacklist_stations)
        }

    def add_to_blacklist(self, station_ids: list[str], db_context: str, reason: str) -> bool:
        """
        Inserts one or more StationIDs into the centralized StationBlacklist table.
        """
        if self.is_simulation:
            session = self.get_session()
            import datetime
            try:
                for st in station_ids:
                    # check if already exists to prevent integrity errors
                    exist = session.query(station_blacklist).filter(station_blacklist.c.StationID == st).first()
                    if not exist:
                        session.execute(station_blacklist.insert().values(
                            StationID=st,
                            DatabaseContext=db_context,
                            Reason=reason,
                            CreatedBy="nxtrace_app_user",
                            CreatedAt=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                        ))
                session.commit()
                return True
            except Exception as e:
                session.rollback()
                print(f"Error adding to blacklist (simulation): {e}")
                return False
            finally:
                session.close()
        else:
            try:
                # Ensure the central NexTrace database and StationBlacklist table exist
                # Create it dynamically if missing to prevent connection crashes
                setup_sql = """
                IF NOT EXISTS (SELECT * FROM sys.databases WHERE name = 'NexTrace')
                BEGIN
                    CREATE DATABASE [NexTrace];
                END
                """
                with self.engine.connect() as conn:
                    # Use a try block since database creation requires sysadmin or database creator role
                    try:
                        conn.execute(text(setup_sql))
                        conn.commit()
                    except Exception as db_creation_err:
                        print(f"Could not check or create database NexTrace dynamically: {db_creation_err}")

                    table_setup_sql = """
                    IF NOT EXISTS (SELECT * FROM NexTrace.sys.tables WHERE name = 'StationBlacklist')
                    BEGIN
                        CREATE TABLE [NexTrace].[dbo].[StationBlacklist] (
                            [StationID]       VARCHAR(50)   NOT NULL,
                            [DatabaseContext] VARCHAR(100)  NULL,
                            [Reason]          VARCHAR(250)  NULL,
                            [CreatedBy]       VARCHAR(100)  CONSTRAINT [DF_StationBlacklist_User] DEFAULT (SUSER_SNAME()),
                            [CreatedAt]       DATETIME      CONSTRAINT [DF_StationBlacklist_Date] DEFAULT (GETDATE()),
                            CONSTRAINT [PK_StationBlacklist] PRIMARY KEY CLUSTERED ([StationID] ASC)
                        );
                    END
                    """
                    try:
                        conn.execute(text(table_setup_sql))
                        conn.commit()
                    except Exception as table_creation_err:
                        print(f"Could not check or create table NexTrace.dbo.StationBlacklist dynamically: {table_creation_err}")

                    for st in station_ids:
                        check_sql = f"SELECT 1 FROM [NexTrace].[dbo].[StationBlacklist] WITH (NOLOCK) WHERE [StationID] = '{st}';"
                        row = conn.execute(text(check_sql)).first()
                        if not row:
                            insert_sql = f"""
                            INSERT INTO [NexTrace].[dbo].[StationBlacklist] 
                            ([StationID], [DatabaseContext], [Reason], [CreatedBy], [CreatedAt])
                            VALUES 
                            ('{st}', '{db_context}', '{reason}', SUSER_SNAME(), GETDATE());
                            """
                            conn.execute(text(insert_sql))
                    conn.commit()
                return True
            except Exception as e:
                print(f"Error adding to SQL Server blacklist: {e}")
                raise e

db_manager = DatabaseManager()

# Dependency to get session in routers
def get_db_session():
    db = db_manager.get_session()
    try:
        yield db
    finally:
        db.close()
