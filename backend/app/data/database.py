import os
import re
import urllib.parse
from typing import Optional, Dict, Any
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker, Session
from .models import metadata, ta_line_cell, ta_assembly_def, ta_line_group, ta_line_operation, station_blacklist
from .nhc_models import nhc_metadata
from ..domain.exceptions import EntityInUseError

class DatabaseManager:
    def __init__(self):
        self.engine: Optional[Engine] = None
        self.SessionLocal: Optional[sessionmaker] = None
        self.nhc_engine: Optional[Engine] = None
        self.NHCSessionLocal: Optional[sessionmaker] = None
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
        self._nexttrace_engine_cache: Optional[Engine] = None
        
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
                self._init_nhc_engine()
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
        self._init_nhc_engine()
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

    def _init_nhc_engine(self):
        """Engine fijo a la BD 'NexTrace' (esquema dbo.NHC_*), independiente de la BD Settings-activa."""
        if self.is_simulation:
            db_path = "simulation_nhc.db"
            self.nhc_engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
            self.NHCSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.nhc_engine)
            nhc_metadata.create_all(bind=self.nhc_engine)
        else:
            cfg = self.current_config
            self.nhc_engine = self._build_remote_engine(
                server=cfg.get("host", ""),
                db="NexTrace",
                user=cfg.get("user", ""),
                password=cfg.get("pass", ""),
                driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
                port=cfg.get("port", ""),
            )
            self.NHCSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.nhc_engine)

    def get_nhc_session(self) -> Session:
        if not self.NHCSessionLocal:
            self._init_nhc_engine()
        return self.NHCSessionLocal()

    # ── Record Pull Sources ──────────────────────────────────────────────────

    def _build_remote_engine(self, server: str, db: str, user: str, password: str, driver: str, port: str = ""):
        safe_pass = urllib.parse.quote_plus(password)
        port_str = f":{port}" if port and str(port).strip() else ""
        url = f"mssql+pyodbc://{user}:{safe_pass}@{server}{port_str}/{db}?driver={driver}"
        return create_engine(url, connect_args={"timeout": 10}, pool_pre_ping=False)

    def _nexttrace_engine(self):
        """Engine pointing at [NexTrace] using the currently saved credentials."""
        cfg = self.current_config
        return self._build_remote_engine(
            server=cfg.get("host", ""),
            db="NexTrace",
            user=cfg.get("user", ""),
            password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )

    def _get_nexttrace_engine(self) -> Engine:
        """Persistent cached engine for NexTrace. Reuses the connection pool across calls."""
        if self._nexttrace_engine_cache is None:
            cfg = self.current_config
            self._nexttrace_engine_cache = self._build_remote_engine(
                server=cfg.get("host", ""),
                db="NexTrace",
                user=cfg.get("user", ""),
                password=cfg.get("pass", ""),
                driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
                port=cfg.get("port", ""),
            )
        return self._nexttrace_engine_cache

    def discover_remote_databases(self, server: str, user: str, password: str, driver: str) -> list:
        engine = self._build_remote_engine(server, 'master', user, password, driver)
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT name FROM sys.databases WITH (NOLOCK) "
                    "WHERE name NOT IN ('master', 'tempdb', 'model', 'msdb') "
                    "AND HAS_DBACCESS(name) = 1 ORDER BY name"
                )).fetchall()
                return [row[0] for row in res]
        finally:
            engine.dispose()

    def discover_remote_tables(self, server: str, db: str, user: str, password: str, driver: str) -> list:
        engine = self._build_remote_engine(server, db, user, password, driver)
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WITH (NOLOCK) "
                    "WHERE TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_SCHEMA, TABLE_NAME"
                )).fetchall()
                return [{'schema': row[0], 'table': row[1]} for row in res]
        finally:
            engine.dispose()

    def get_remote_server_name(self, server: str, db: str, user: str, password: str, driver: str) -> str:
        engine = self._build_remote_engine(server, db, user, password, driver)
        try:
            with engine.connect() as conn:
                result = conn.execute(text("SELECT @@SERVERNAME AS ServerName")).scalar()
                return result or server
        finally:
            engine.dispose()

    def discover_name_columns(self, server: str, db: str, schema: str, table: str,
                               user: str, password: str, driver: str) -> int:
        engine = self._build_remote_engine(server, db, user, password, driver)
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WITH (NOLOCK) "
                    "WHERE TABLE_CATALOG = :db AND TABLE_SCHEMA = :schema AND TABLE_NAME = :table "
                    "AND COLUMN_NAME LIKE 'NAME[0-9][0-9][0-9]'"
                ), {'db': db, 'schema': schema, 'table': table}).scalar()
                return int(res or 0)
        finally:
            engine.dispose()

    def get_record_pull_sources(self) -> list:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT ID, [Server], [Database], [Schema], [Table], IsStatus, IsNameData, "
                    "NumNameDataColumns, Username, [External] "
                    "FROM [dbo].[RecordPullSources] WITH (NOLOCK) ORDER BY ID"
                )).fetchall()
                return [dict(row._mapping) for row in res]
        except Exception as e:
            print(f"RecordPullSources read error: {e}")
            raise e
        finally:
            engine.dispose()

    def insert_record_pull_source(self, server: str, database: str, schema: str, table: str,
                                   num_name_cols: int, name_data_cols_string: str,
                                   username: Optional[str] = None, password: Optional[str] = None) -> int:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "INSERT INTO [NexTrace].[dbo].[RecordPullSources] "
                "([Server], [Database], [Schema], [Table], IsStatus, IsNameData, "
                "NumNameDataColumns, NameDataColumnsString, Username, [Password], [External]) "
                "OUTPUT INSERTED.ID "
                "VALUES (?, ?, ?, ?, 1, 0, ?, ?, '', '', 0)",
                (server, database, schema, table, num_name_cols, name_data_cols_string)
            )
            row = cursor.fetchone()
            if row is None or row[0] is None:
                raise ValueError("El INSERT en RecordPullSources no afectó ninguna fila")
            new_id = int(row[0])
            cursor.close()
            raw_conn.commit()
            return new_id
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def get_record_pull_groups(self) -> list:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT ID, Description, DataFunctions, NumRecsPull, SourceID, "
                    "DestinationID, Enabled, FreqSec, useModel, LastRecID, LastRunTime "
                    "FROM [dbo].[RecordPullGroups] WITH (NOLOCK) ORDER BY ID"
                )).fetchall()
                return [dict(row._mapping) for row in res]
        except Exception as e:
            print(f"RecordPullGroups read error: {e}")
            raise e
        finally:
            engine.dispose()

    def insert_record_pull_group(self, description: str, data_functions: str,
                                  num_recs_pull: str, source_id: int, freq_sec: int,
                                  destination_id: int = 1) -> int:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "DECLARE @Inserted TABLE (ID INT); "
                "INSERT INTO [NexTrace].[dbo].[RecordPullGroups] "
                "([Description], [DataFunctions], [NumRecsPull], [SourceID], [DestinationID], "
                "[Enabled], [FreqSec], [useModel]) "
                "OUTPUT INSERTED.ID INTO @Inserted "
                "VALUES (?, ?, ?, ?, ?, 0, ?, 0); "
                "SELECT ID FROM @Inserted;",
                (description, data_functions, num_recs_pull, source_id, destination_id, freq_sec)
            )
            row = cursor.fetchone()
            if row is None or row[0] is None:
                raise ValueError("El INSERT en RecordPullGroups no afectó ninguna fila")
            new_id = int(row[0])
            cursor.close()
            raw_conn.commit()
            return new_id
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def get_record_pull_stations(self) -> list:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT ID, RecordPullGroupsID, StationID, Enabled "
                    "FROM [dbo].[RecordPullStations] WITH (NOLOCK) ORDER BY ID"
                )).fetchall()
                return [dict(row._mapping) for row in res]
        except Exception as e:
            print(f"RecordPullStations read error: {e}")
            raise e
        finally:
            engine.dispose()

    def insert_record_pull_station(self, group_id: int, station_id: str, enabled) -> int:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "INSERT INTO [NexTrace].[dbo].[RecordPullStations] "
                "([RecordPullGroupsID], [StationID], [Enabled]) "
                "OUTPUT INSERTED.ID "
                "VALUES (?, ?, ?)",
                (group_id, station_id, enabled)
            )
            row = cursor.fetchone()
            if row is None or row[0] is None:
                raise ValueError("El INSERT en RecordPullStations no afectó ninguna fila")
            new_id = int(row[0])
            cursor.close()
            raw_conn.commit()
            return new_id
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def delete_record_pull_group(self, group_id: int) -> dict:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                count = conn.execute(text(
                    "SELECT COUNT(*) FROM [dbo].[RecordPullStations] WITH (NOLOCK) WHERE [RecordPullGroupsID] = :gid"
                ), {"gid": group_id}).scalar()
                if count:
                    raise EntityInUseError(f"No se puede eliminar el grupo: tiene {count} estación(es) asociada(s).")
                result = conn.execute(text(
                    "DELETE FROM [dbo].[RecordPullGroups] WHERE [ID] = :gid"
                ), {"gid": group_id})
                conn.commit()
                return {"success": True, "deleted": result.rowcount}
        finally:
            engine.dispose()

    def delete_record_pull_station(self, station_id: int) -> dict:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                result = conn.execute(text(
                    "DELETE FROM [dbo].[RecordPullStations] WHERE [ID] = :sid"
                ), {"sid": station_id})
                conn.commit()
                return {"success": True, "deleted": result.rowcount}
        finally:
            engine.dispose()

    def _check_sp_result_error(self, result_sets: list) -> None:
        """Raises if the SP's final result set reports an error via its [error]/[MSG] columns."""
        if not result_sets:
            return
        last_set = result_sets[-1]
        error_col = next((c for c in last_set["columns"] if c.lower() == "error"), None)
        if error_col is None:
            return
        msg_col = next((c for c in last_set["columns"] if c.lower() == "msg"), None)
        for row in last_set["rows"]:
            if row.get(error_col) not in (None, "0", "0.0", ""):
                raise ValueError(row.get(msg_col) if msg_col else f"El SP reportó error (campo [error]={row.get(error_col)})")

    def execute_sp_record_pull_debug(self, group_id: int, debug: int = 1) -> dict:
        def _ser(v):
            if v is None:
                return None
            if isinstance(v, bool):
                return '1' if v else '0'
            return str(v)

        engine = self._get_nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET ARITHABORT ON")  # match SSMS session settings → same query plan cache
            cursor.execute(
                "EXEC [dbo].[sp_Pre_Proc_Pull_Recs_By_RecID] @Input_RecordPullGroupsID=?, @Input_Debug=?",
                (group_id, debug)
            )
            result_sets = []
            while True:
                if cursor.description:
                    columns = [
                        (desc[0] if desc[0] else f"col_{i}")
                        for i, desc in enumerate(cursor.description)
                    ]
                    rows = [
                        {col: _ser(v) for col, v in zip(columns, row)}
                        for row in cursor.fetchall()
                    ]
                    result_sets.append({"columns": columns, "rows": rows})
                if not cursor.nextset():
                    break
            self._check_sp_result_error(result_sets)
            return {"result_sets": result_sets}
        except Exception as e:
            print(f"SP debug error: {e}")
            self._nexttrace_engine_cache = None  # reset cache on connection failure
            raise e
        finally:
            raw_conn.close()  # return connection to pool; do NOT dispose()

    def get_record_pull_pending_counts(self, group_id: int) -> dict:
        def _ser(v):
            if v is None:
                return None
            if isinstance(v, bool):
                return '1' if v else '0'
            return str(v)

        engine = self._get_nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET ARITHABORT ON")
            cursor.execute(
                "EXEC [dbo].[sp_Pre_Proc_Count_Pending_By_Station] @Input_RecordPullGroupsID=?",
                (group_id,)
            )
            columns = [
                (desc[0] if desc[0] else f"col_{i}")
                for i, desc in enumerate(cursor.description or [])
            ]
            rows = [
                {col: _ser(v) for col, v in zip(columns, row)}
                for row in cursor.fetchall()
            ]
            return {"columns": columns, "rows": rows}
        except Exception as e:
            print(f"Pending counts by station error: {e}")
            self._nexttrace_engine_cache = None
            raise e
        finally:
            raw_conn.close()

    def execute_sp_record_pull_manual(self, group_id: int, station_id: str,
                                       from_rec_id: int = None, debug: int = 0) -> dict:
        def _ser(v):
            if v is None:
                return None
            if isinstance(v, bool):
                return '1' if v else '0'
            return str(v)

        engine = self._get_nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET ARITHABORT ON")
            cursor.execute(
                "EXEC [dbo].[sp_Pre_Proc_Pull_Recs_By_Station_Manual] "
                "@Input_RecordPullGroupsID=?, @Input_StationID=?, @Input_FromRecID=?, @Input_Debug=?",
                (group_id, station_id, from_rec_id, debug)
            )
            result_sets = []
            while True:
                if cursor.description:
                    columns = [
                        (desc[0] if desc[0] else f"col_{i}")
                        for i, desc in enumerate(cursor.description)
                    ]
                    rows = [
                        {col: _ser(v) for col, v in zip(columns, row)}
                        for row in cursor.fetchall()
                    ]
                    result_sets.append({"columns": columns, "rows": rows})
                if not cursor.nextset():
                    break
            self._check_sp_result_error(result_sets)
            return {"result_sets": result_sets}
        except Exception as e:
            print(f"Manual station pull error: {e}")
            self._nexttrace_engine_cache = None
            raise e
        finally:
            raw_conn.close()

    def commit_record_pull_group_cursor(self, group_id: int, last_rec_id: int) -> dict:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute(
                "SELECT LastRecID FROM [NexTrace].[dbo].[RecordPullGroups] WHERE ID = ?",
                (group_id,)
            )
            row = cursor.fetchone()
            if row is None:
                raise ValueError(f"RecordPullGroups ID {group_id} no existe")
            current_last_rec_id = row[0] if row[0] is not None else 0
            if last_rec_id < current_last_rec_id:
                raise ValueError(
                    f"last_rec_id ({last_rec_id}) no puede ser menor al LastRecID actual ({current_last_rec_id})"
                )
            cursor.execute(
                "UPDATE [NexTrace].[dbo].[RecordPullGroups] "
                "SET LastRecID = ?, LastRunTime = GETDATE() WHERE ID = ?",
                (last_rec_id, group_id)
            )
            cursor.close()
            raw_conn.commit()
            return {"group_id": group_id, "last_rec_id": last_rec_id}
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def get_record_pull_models(self) -> list:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT ID, Model, DestinationID "
                    "FROM [dbo].[RecordPullModels] WITH (NOLOCK) ORDER BY ID"
                )).fetchall()
                return [dict(row._mapping) for row in res]
        except Exception as e:
            print(f"RecordPullModels read error: {e}")
            raise e
        finally:
            engine.dispose()

    def insert_record_pull_model(self, model: str, destination_id) -> int:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "INSERT INTO [NexTrace].[dbo].[RecordPullModels] "
                "([Model], [DestinationID]) "
                "OUTPUT INSERTED.ID "
                "VALUES (?, ?)",
                (model, destination_id)
            )
            row = cursor.fetchone()
            if row is None or row[0] is None:
                raise ValueError("El INSERT en RecordPullModels no afectó ninguna fila")
            new_id = int(row[0])
            cursor.close()
            raw_conn.commit()
            return new_id
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def get_nexttrace_server_name(self) -> str:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                return conn.execute(text("SELECT @@SERVERNAME")).scalar()
        finally:
            engine.dispose()

    def get_record_pull_destinations(self) -> list:
        engine = self._nexttrace_engine()
        try:
            with engine.connect() as conn:
                res = conn.execute(text(
                    "SELECT ID, [Server], [Database], [Schema], [Table] "
                    "FROM [NexTrace].[dbo].[RecordPullDestinations] WITH (NOLOCK) ORDER BY ID"
                )).fetchall()
                return [dict(row._mapping) for row in res]
        except Exception as e:
            print(f"RecordPullDestinations read error: {e}")
            raise e
        finally:
            engine.dispose()

    def insert_record_pull_destination(self, server: str, database: str, schema_name: str, table: str) -> int:
        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "INSERT INTO [NexTrace].[dbo].[RecordPullDestinations] "
                "([Server], [Database], [Schema], [Table]) "
                "OUTPUT INSERTED.ID "
                "VALUES (?, ?, ?, ?)",
                (server, database, schema_name, table)
            )
            row = cursor.fetchone()
            if row is None or row[0] is None:
                raise ValueError("El INSERT en RecordPullDestinations no afectó ninguna fila")
            new_id = int(row[0])
            cursor.close()
            raw_conn.commit()
            return new_id
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def create_sql_agent_job(self, job_name: str, group_id: int,
                              freq_subday_type: int, freq_subday_interval: int,
                              start_time_int: int, enabled: bool = True) -> dict:
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""), db="msdb",
            user=cfg.get("user", ""), password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON; SET ARITHABORT ON")
            step_cmd = (
                f"EXECUTE NexTrace.dbo.sp_Pre_Proc_Pull_Recs_By_RecID"
                f" @Input_RecordPullGroupsID = {group_id};"
            )
            enabled_int = 1 if enabled else 0
            cursor.execute("""
                BEGIN TRANSACTION
                DECLARE @ReturnCode INT = 0
                DECLARE @jobId BINARY(16)

                IF NOT EXISTS (SELECT name FROM msdb.dbo.syscategories
                               WHERE name=N'Data Collector' AND category_class=1)
                BEGIN
                    EXEC @ReturnCode = msdb.dbo.sp_add_category
                         @class=N'JOB', @type=N'LOCAL', @name=N'Data Collector'
                    IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback
                END

                EXEC @ReturnCode = msdb.dbo.sp_add_job
                     @job_name=?, @enabled=?,
                     @category_name=N'Data Collector', @job_id=@jobId OUTPUT
                IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

                EXEC @ReturnCode = msdb.dbo.sp_add_jobstep
                     @job_id=@jobId, @step_name=?, @step_id=1,
                     @on_success_action=1, @on_fail_action=2,
                     @subsystem=N'TSQL', @command=?, @database_name=N'NexTrace'
                IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

                EXEC @ReturnCode = msdb.dbo.sp_add_jobschedule
                     @job_id=@jobId, @name=?, @enabled=1,
                     @freq_type=4, @freq_interval=1,
                     @freq_subday_type=?, @freq_subday_interval=?,
                     @active_start_time=?
                IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

                EXEC @ReturnCode = msdb.dbo.sp_add_jobserver
                     @job_id=@jobId, @server_name=N'(local)'
                IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

                COMMIT TRANSACTION
                RETURN

                QuitWithRollback:
                    IF (@@TRANCOUNT > 0) ROLLBACK TRANSACTION
                    RAISERROR('create_sql_agent_job failed: @ReturnCode=%d', 16, 1, @ReturnCode)
            """, (
                job_name, enabled_int,
                f"{job_name} - Step 1",
                step_cmd,
                f"{job_name} - Schedule",
                freq_subday_type, freq_subday_interval, start_time_int,
            ))
            raw_conn.commit()
            return {"success": True, "job_name": job_name}
        except Exception as e:
            raw_conn.rollback()
            raise e
        finally:
            raw_conn.close()
            engine.dispose()

    def get_sql_agent_jobs(self) -> list:
        if self.is_simulation:
            return [
                {"job_id": "mock-uuid-1", "name": "RecPull_CD6_Group1",
                 "description": "Simulation mock job – Group 1", "enabled": True, "date_modified": "2025-07-01"},
                {"job_id": "mock-uuid-2", "name": "RecPull_CD6_Group2",
                 "description": "Simulation mock job – Group 2", "enabled": False, "date_modified": "2025-06-15"},
            ]
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""), db="msdb",
            user=cfg.get("user", ""), password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        try:
            with engine.connect() as conn:
                res = conn.execute(text("""
                    SELECT
                        CONVERT(VARCHAR(36), job_id) AS job_id,
                        name,
                        ISNULL(description, '') AS description,
                        CAST(enabled AS BIT) AS enabled,
                        CONVERT(VARCHAR(10), date_modified, 23) AS date_modified
                    FROM msdb.dbo.sysjobs WITH (NOLOCK)
                    ORDER BY name
                """)).fetchall()
                return [dict(row._mapping) for row in res]
        finally:
            engine.dispose()

    def toggle_sql_agent_job(self, job_name: str, enabled: bool) -> dict:
        if self.is_simulation:
            return {"success": True, "job_name": job_name, "enabled": enabled}
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""), db="msdb",
            user=cfg.get("user", ""), password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute("SET NOCOUNT ON")
            cursor.execute(
                "EXEC msdb.dbo.sp_update_job @job_name=?, @enabled=?",
                (job_name, 1 if enabled else 0)
            )
            raw_conn.commit()
            return {"success": True, "job_name": job_name, "enabled": enabled}
        except Exception as e:
            raw_conn.rollback()
            raise e
        finally:
            raw_conn.close()
            engine.dispose()

    def update_record_pull_group(self, group_id: int, enabled: Optional[bool] = None,
                                   freq_sec: Optional[int] = None, use_model: Optional[bool] = None,
                                   num_recs_pull: Optional[str] = None) -> dict:
        updates: Dict[str, Any] = {}
        if enabled is not None:
            updates["Enabled"] = 1 if enabled else 0
        if freq_sec is not None:
            updates["FreqSec"] = freq_sec
        if use_model is not None:
            updates["useModel"] = 1 if use_model else 0
        if num_recs_pull is not None:
            updates["NumRecsPull"] = num_recs_pull
        if not updates:
            raise ValueError("No hay campos para actualizar")

        engine = self._nexttrace_engine()
        raw_conn = engine.raw_connection()
        try:
            cursor = raw_conn.cursor()
            cursor.execute(
                "SELECT ID FROM [NexTrace].[dbo].[RecordPullGroups] WHERE ID = ?",
                (group_id,)
            )
            if cursor.fetchone() is None:
                raise ValueError(f"RecordPullGroups ID {group_id} no existe")

            set_clause = ", ".join(f"[{col}] = ?" for col in updates)
            params = list(updates.values()) + [group_id]
            cursor.execute(
                f"UPDATE [NexTrace].[dbo].[RecordPullGroups] SET {set_clause} WHERE ID = ?",
                params
            )
            cursor.close()
            raw_conn.commit()
            return {"group_id": group_id, **updates}
        except Exception:
            raw_conn.rollback()
            raise
        finally:
            raw_conn.close()
            engine.dispose()

    def get_record_pull_group_job_history(self, group_id: int, top: int = 5) -> dict:
        if self.is_simulation:
            return {
                "job_name": f"RecPull_CD6_Group{group_id}",
                "history": [
                    {"run_datetime": "2025-11-19 03:00:00", "run_status": 1, "duration_seconds": 4, "message": "The job succeeded."},
                    {"run_datetime": "2025-11-18 03:00:00", "run_status": 1, "duration_seconds": 5, "message": "The job succeeded."},
                ],
            }
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""), db="msdb",
            user=cfg.get("user", ""), password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        try:
            with engine.connect() as conn:
                like_pattern = f"%Input_RecordPullGroupsID = {group_id};%"
                job_row = conn.execute(text("""
                    SELECT TOP 1 j.job_id, j.name
                    FROM msdb.dbo.sysjobsteps s WITH (NOLOCK)
                    JOIN msdb.dbo.sysjobs j WITH (NOLOCK) ON j.job_id = s.job_id
                    WHERE s.command LIKE :pattern
                    ORDER BY (
                        SELECT MAX(h.run_date * 1000000 + h.run_time)
                        FROM msdb.dbo.sysjobhistory h WITH (NOLOCK)
                        WHERE h.job_id = j.job_id AND h.step_id = 0
                    ) DESC
                """), {"pattern": like_pattern}).fetchone()

                if job_row is None:
                    return {"job_name": None, "history": []}

                job_id, job_name = job_row[0], job_row[1]
                res = conn.execute(text("""
                    SELECT TOP (:top)
                        DATEADD(s,
                            (h.run_time / 10000) * 3600 +
                            ((h.run_time % 10000) / 100) * 60 +
                            (h.run_time % 100),
                            CAST(CAST(h.run_date AS varchar(8)) AS datetime)
                        ) AS run_datetime,
                        h.run_status,
                        (h.run_duration / 10000) * 3600 +
                        ((h.run_duration % 10000) / 100) * 60 +
                        (h.run_duration % 100) AS duration_seconds,
                        h.message
                    FROM msdb.dbo.sysjobhistory h WITH (NOLOCK)
                    WHERE h.job_id = :job_id
                      AND h.step_id = 0
                    ORDER BY h.run_date DESC, h.run_time DESC
                """), {"top": top, "job_id": job_id}).fetchall()

                history = [dict(row._mapping) for row in res]
                for r in history:
                    if r.get("run_datetime"):
                        r["run_datetime"] = str(r["run_datetime"])
                return {"job_name": job_name, "history": history}
        finally:
            engine.dispose()

    def get_record_pull_groups_job_status(self) -> dict:
        """Mapea cada RecordPullGroups.ID -> {job_name, enabled} del SQL Agent Job que lo ejecuta (si existe)."""
        if self.is_simulation:
            return {"groups": {}}
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""), db="msdb",
            user=cfg.get("user", ""), password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        try:
            with engine.connect() as conn:
                res = conn.execute(text("""
                    SELECT j.name AS job_name, CAST(j.enabled AS BIT) AS enabled, s.command
                    FROM msdb.dbo.sysjobsteps s WITH (NOLOCK)
                    JOIN msdb.dbo.sysjobs j WITH (NOLOCK) ON j.job_id = s.job_id
                    WHERE s.command LIKE '%Input_RecordPullGroupsID%'
                    ORDER BY j.date_modified DESC
                """)).fetchall()

                groups: Dict[str, Any] = {}
                for row in res:
                    m = re.search(r"Input_RecordPullGroupsID\s*=\s*(\d+)", row.command or "")
                    if not m:
                        continue
                    group_id = m.group(1)
                    if group_id in groups:
                        continue
                    groups[group_id] = {"job_name": row.job_name, "enabled": bool(row.enabled)}
                return {"groups": groups}
        finally:
            engine.dispose()

    def execute_quick_query(self, station_ids: list, database: str) -> dict:
        """Return the last _status_backup record per StationID using a CTE."""
        if self.is_simulation:
            mock_columns = ["StationID", "Timestamp", "Status", "rn"]
            mock_rows = [
                {"StationID": s, "Timestamp": "2025-07-28 08:00:00.000", "Status": "9999", "rn": "1"}
                for s in station_ids
            ]
            return {"result_sets": [{"columns": mock_columns, "rows": mock_rows}]}

        in_clause = ", ".join(f"'{sid}'" for sid in station_ids)
        cfg = self.current_config
        engine = self._build_remote_engine(
            server=cfg.get("host", ""),
            db=database,
            user=cfg.get("user", ""),
            password=cfg.get("pass", ""),
            driver=cfg.get("driver", "ODBC Driver 17 for SQL Server"),
            port=cfg.get("port", ""),
        )
        try:
            q = text(f"""
                WITH UltimoRegistro AS (
                    SELECT *,
                           ROW_NUMBER() OVER (
                               PARTITION BY StationID
                               ORDER BY [Timestamp] DESC
                           ) AS rn
                    FROM [{database}].[dbo].[_status_backup] WITH (NOLOCK)
                    WHERE StationID IN ({in_clause})
                )
                SELECT * FROM UltimoRegistro
                WHERE rn = 1
                ORDER BY StationID
            """)
            with engine.connect() as conn:
                result = conn.execute(q)
                columns = list(result.keys())
                rows = [
                    {col: (str(v) if v is not None else None) for col, v in zip(columns, row)}
                    for row in result.fetchall()
                ]
                return {"result_sets": [{"columns": columns, "rows": rows}]}
        finally:
            engine.dispose()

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
            raise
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

    def get_index_fragmentation(self) -> list[dict]:
        """
        Fragmentación de índices vía sys.dm_db_index_physical_stats.
        Compartida entre el endpoint manual (/index-fragmentation) y el loop
        periódico de index health (usecases/index_health_usecases.py).
        """
        if self.is_simulation:
            return []
        with self.engine.connect() as conn:
            conn.execute(text("SET LOCK_TIMEOUT 60000"))
            result = conn.execute(text("""
                SELECT
                    t.name                                               AS tabla,
                    ISNULL(i.name, '(HEAP)')                             AS indice,
                    i.type_desc                                          AS tipo,
                    CAST(s.avg_fragmentation_in_percent AS decimal(5,1)) AS frag_pct,
                    s.page_count                                         AS page_count
                FROM sys.indexes i
                JOIN sys.tables t ON i.object_id = t.object_id
                JOIN sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') s
                    ON i.object_id = s.object_id AND i.index_id = s.index_id
                WHERE s.page_count > 0
                ORDER BY s.avg_fragmentation_in_percent DESC, s.page_count DESC
            """))
            cols = list(result.keys())
            rows = [dict(zip(cols, row)) for row in result.fetchall()]
        return rows

    def get_dashboard_kpi_snapshot(
        self,
        db_name: str,
        cells_count: int,
        groups_count: int,
        machines_count: int,
        active_pct: float,
        mapped_pct: float,
    ) -> dict:
        """
        Lee el snapshot KPI cacheado previo (si existe) y sobreescribe el cache con el
        snapshot actual. Mismo patrón read-then-write que get_audit_comparison.
        """
        import json
        import re
        from datetime import datetime, timezone

        safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', db_name.strip())
        cache_filename = f"dashboard_kpi_cache_{safe_name}.json"

        previous = None
        if os.path.exists(cache_filename):
            try:
                with open(cache_filename, "r") as cf:
                    previous = json.load(cf)
            except Exception as ce:
                print(f"Error reading dashboard KPI cache file: {ce}")

        current = {
            "cellsCount": cells_count,
            "groupsCount": groups_count,
            "machinesCount": machines_count,
            "activePct": active_pct,
            "mappedPct": mapped_pct,
            "capturedAt": datetime.now(timezone.utc).isoformat(),
        }

        try:
            with open(cache_filename, "w") as cf:
                json.dump(current, cf, indent=4)
        except Exception as ce:
            print(f"Error writing dashboard KPI cache file: {ce}")

        return {"previous": previous, "current": current}

    def _station_ready_cache_path(self, db_name: str) -> str:
        import re
        safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', db_name.strip())
        return f"station_ready_cache_{safe_name}.json"

    def get_station_ready_ids(self, db_name: str) -> list[int]:
        """
        Lee el set de OP IDs marcados manualmente como 'up to date' en X-Trace
        para esta db (cache JSON, mismo patrón que dashboard_kpi_cache). No toca
        TA_LINE_OPERATION: es un flag de reporte, no un dato de la tabla real.
        """
        import json
        cache_filename = self._station_ready_cache_path(db_name)
        if not os.path.exists(cache_filename):
            return []
        try:
            with open(cache_filename, "r") as cf:
                data = json.load(cf)
            return [int(i) for i in data.get("readyOperationIds", [])]
        except Exception as ce:
            print(f"Error reading station ready cache file: {ce}")
            return []

    def set_station_ready(self, db_name: str, operation_id: int, ready: bool) -> list[int]:
        cache_filename = self._station_ready_cache_path(db_name)
        ids = set(self.get_station_ready_ids(db_name))
        if ready:
            ids.add(operation_id)
        else:
            ids.discard(operation_id)

        import json
        try:
            with open(cache_filename, "w") as cf:
                json.dump({"readyOperationIds": sorted(ids)}, cf, indent=4)
        except Exception as ce:
            print(f"Error writing station ready cache file: {ce}")
        return sorted(ids)

    def _mapping_audit_cache_path(self, db_name: str) -> str:
        import re
        safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', db_name.strip())
        return f"mapping_audit_cache_{safe_name}.json"

    def get_mapping_audit_keys(self, db_name: str) -> list[str]:
        """
        Lee el set de estaciones (StationOP_StationID) marcadas manualmente como
        'mapeadas' en Mapping Audit para esta db (cache JSON, mismo patrón que
        station_ready_cache). No toca ninguna tabla real: es un flag de auditoría.
        """
        import json
        cache_filename = self._mapping_audit_cache_path(db_name)
        if not os.path.exists(cache_filename):
            return []
        try:
            with open(cache_filename, "r") as cf:
                data = json.load(cf)
            return [str(k) for k in data.get("mappedStationKeys", [])]
        except Exception as ce:
            print(f"Error reading mapping audit cache file: {ce}")
            return []

    def set_mapping_audit_key(self, db_name: str, station_key: str, mapped: bool) -> list[str]:
        cache_filename = self._mapping_audit_cache_path(db_name)
        keys = set(self.get_mapping_audit_keys(db_name))
        if mapped:
            keys.add(station_key)
        else:
            keys.discard(station_key)

        import json
        try:
            with open(cache_filename, "w") as cf:
                json.dump({"mappedStationKeys": sorted(keys)}, cf, indent=4)
        except Exception as ce:
            print(f"Error writing mapping audit cache file: {ce}")
        return sorted(keys)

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
                raise e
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

                    check_sql = "SELECT 1 FROM [NexTrace].[dbo].[StationBlacklist] WITH (NOLOCK) WHERE [StationID] = :station_id;"
                    insert_sql = """
                    INSERT INTO [NexTrace].[dbo].[StationBlacklist]
                    ([StationID], [DatabaseContext], [Reason], [CreatedBy], [CreatedAt])
                    VALUES
                    (:station_id, :db_context, :reason, SUSER_SNAME(), GETDATE());
                    """
                    for st in station_ids:
                        row = conn.execute(text(check_sql), {"station_id": st}).first()
                        if not row:
                            result = conn.execute(text(insert_sql), {"station_id": st, "db_context": db_context, "reason": reason})
                            if result.rowcount != 1:
                                raise ValueError(f"El INSERT en StationBlacklist no afectó ninguna fila para StationID '{st}' (rowcount={result.rowcount})")
                    conn.commit()
                return True
            except Exception as e:
                print(f"Error adding to SQL Server blacklist: {e}")
                raise e

    def save_mapping_rows(self, rows: list[dict], target_db: str) -> dict:
        """
        Bulk-inserts mapping rows into TA_LINE_OPERATION_MAP in the target NexTrace database.
        """
        if not rows:
            return {"success": True, "inserted": 0}

        cols = ("id_GROUP","NAME_IN_HEADER","NAME_IN_TABLE","DISPLAY_NAME","POSITION","FTC","TYPE",
                "FTQ_Error","FTQ_ErrorGroup","FTQ_TestOrder","Report","AssemblyName","Numeric",
                "Multiplier","UOMCode","Y_Axis","X_Axis")

        def escape(v):
            if v is None:
                return "NULL"
            if isinstance(v, str):
                return f"'{v.replace(chr(39), chr(39)+chr(39))}'"
            return str(v)

        value_lines = []
        for r in rows:
            vals = ",".join(escape(r.get(c)) for c in cols)
            value_lines.append(f"({vals})")

        col_list = ",".join(f"[{c}]" for c in cols)
        sql = (f"INSERT INTO [{target_db}].[dbo].[TA_LINE_OPERATION_MAP] ({col_list})\n"
               f"VALUES {', '.join(value_lines)};")

        if self.is_simulation:
            print(f"[SIMULATION] save_mapping_rows — would execute:\n{sql}")
            return {"success": True, "inserted": len(rows)}

        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(sql))
                if result.rowcount != len(rows):
                    conn.rollback()
                    raise ValueError(f"El INSERT afectó {result.rowcount} fila(s), se esperaban {len(rows)}")
                conn.commit()
            return {"success": True, "inserted": len(rows)}
        except Exception as e:
            print(f"Error in save_mapping_rows: {e}")
            raise e

    def fetch_last_station_record(self, db_name: str, station_id: str) -> dict:
        """
        Fetches the last record for a given StationID from the target database.
        Auto-discovers the table containing a StationID column, then executes SELECT TOP 1.
        """
        if self.is_simulation:
            return {
                "success": True,
                "table_name": "_status_backup",
                "columns": ["StationID", "StationName", "Status", "Serial", "DateTime", "Result", "Operator", "Shift"],
                "row": {
                    "StationID": station_id,
                    "StationName": "MAIN ASSEMBLY OP 10",
                    "Status": "9999",
                    "Serial": "1234567890AB",
                    "DateTime": "2025-07-18 07:42:11.000",
                    "Result": "PASS",
                    "Operator": "EMP-00421",
                    "Shift": "1"
                },
                "total_count": 1234
            }

        table_name = "_status_backup"
        try:
            query_sql = f"SELECT TOP 1 * FROM [{db_name}].[dbo].[{table_name}] WITH (NOLOCK) WHERE [StationID] = '{station_id}' AND [Status] = '9999' ORDER BY [ID] DESC;"
            with self.engine.connect() as conn:
                result = conn.execute(text(query_sql))
                columns = list(result.keys())
                row_raw = result.fetchone()

            count_sql = f"SELECT COUNT(STATIONID) FROM [{db_name}].[dbo].[{table_name}] WITH (NOLOCK) WHERE STATIONID = '{station_id}' AND STATUS = '9999';"
            with self.engine.connect() as conn2:
                total_count = conn2.execute(text(count_sql)).scalar() or 0

            if row_raw is None:
                return {
                    "success": True,
                    "table_name": table_name,
                    "columns": [],
                    "row": None,
                    "total_count": total_count,
                    "message": f"No se encontró ningún registro para StationID '{station_id}' en [{table_name}]."
                }

            row_dict = {col: (str(val) if val is not None else None) for col, val in zip(columns, row_raw)}
            return {"success": True, "table_name": table_name, "columns": columns, "row": row_dict, "total_count": total_count}

        except Exception as e:
            print(f"Error in fetch_last_station_record: {e}")
            return {"success": False, "error": str(e)}

    def fetch_schema_variants(self, db_name: str, station_id: str, sample_size: int = 2000) -> list[dict]:
        import re
        name_re = re.compile(r'^Name\d{3}$', re.IGNORECASE)

        if self.is_simulation:
            return [
                {
                    "variant_id": 0,
                    "headers": ["Torque", "Angle", "RundownTime", "FinalTorque"],
                    "col_keys": ["Name000", "Name001", "Name002", "Name003"],
                    "first_seen": "2025-04-12 06:00:00",
                    "last_seen": "2025-07-18 07:42:11",
                    "record_count": 1204,
                    "sample_row": {
                        "Name000": "Torque", "Data000": "15.23",
                        "Name001": "Angle", "Data001": "127.5",
                        "Name002": "RundownTime", "Data002": "0.842",
                        "Name003": "FinalTorque", "Data003": "15.21",
                    },
                },
                {
                    "variant_id": 1,
                    "headers": ["Torque", "Angle", "RundownTime"],
                    "col_keys": ["Name000", "Name001", "Name002"],
                    "first_seen": "2024-01-01 00:00:00",
                    "last_seen": "2025-04-11 23:59:59",
                    "record_count": 3891,
                    "sample_row": {
                        "Name000": "Torque", "Data000": "14.98",
                        "Name001": "Angle", "Data001": "125.1",
                        "Name002": "RundownTime", "Data002": "0.791",
                    },
                },
            ]

        table_name = "_status_backup"
        try:
            query_sql = (
                f"SELECT TOP {sample_size} * FROM [{db_name}].[dbo].[{table_name}] WITH (NOLOCK) "
                f"WHERE [StationID] = '{station_id}' AND [Status] = '9999' ORDER BY [ID] DESC;"
            )
            with self.engine.connect() as conn:
                result = conn.execute(text(query_sql))
                columns = list(result.keys())
                rows_raw = result.fetchall()

            name_cols = [c for c in columns if name_re.match(c)]

            groups: dict[tuple, dict] = {}
            for row_raw in rows_raw:
                row = {col: (str(val) if val is not None else None) for col, val in zip(columns, row_raw)}
                sig = tuple(sorted(
                    (col, row[col]) for col in name_cols if row.get(col)
                ))
                if sig not in groups:
                    ts = row.get("DateTime") or row.get("Timestamp")
                    groups[sig] = {
                        "sig": sig,
                        "count": 0,
                        "first_seen": ts,
                        "last_seen": ts,
                        "sample_row": row,
                    }
                g = groups[sig]
                g["count"] += 1
                ts = row.get("DateTime") or row.get("Timestamp")
                if ts:
                    if g["first_seen"] is None or ts < g["first_seen"]:
                        g["first_seen"] = ts
                    if g["last_seen"] is None or ts > g["last_seen"]:
                        g["last_seen"] = ts

            sorted_groups = sorted(groups.values(), key=lambda g: g["last_seen"] or "", reverse=True)

            result_list = []
            for i, g in enumerate(sorted_groups):
                sig = g["sig"]
                col_keys = [k for k, _ in sig]
                headers = [v for _, v in sig]
                result_list.append({
                    "variant_id": i,
                    "headers": headers,
                    "col_keys": col_keys,
                    "first_seen": g["first_seen"],
                    "last_seen": g["last_seen"],
                    "record_count": g["count"],
                    "sample_row": g["sample_row"],
                })

            return result_list

        except Exception as e:
            print(f"Error in fetch_schema_variants: {e}")
            return []

    def get_mapped_group_ids(self) -> list[int]:
        if self.is_simulation:
            return []
        sql = "SELECT DISTINCT [id_GROUP] FROM [dbo].[TA_LINE_OPERATION_MAP] WITH (NOLOCK)"
        with self.engine.connect() as conn:
            rows = conn.execute(text(sql)).fetchall()
        return [int(row[0]) for row in rows if row[0] is not None]

    def get_mapping_headers_for_group(self, group_id: int) -> list[str]:
        if self.is_simulation:
            return []
        sql = "SELECT [NAME_IN_HEADER] FROM [dbo].[TA_LINE_OPERATION_MAP] WITH (NOLOCK) WHERE [id_GROUP] = :group_id ORDER BY [POSITION]"
        with self.engine.connect() as conn:
            rows = conn.execute(text(sql), {"group_id": group_id}).fetchall()
        return [row[0] for row in rows if row[0] is not None]

    def delete_mapping_for_group(self, group_id: int, target_db: str) -> dict:
        if self.is_simulation:
            return {"success": True, "deleted": 0}
        sql = f"DELETE FROM [{target_db}].[dbo].[TA_LINE_OPERATION_MAP] WHERE [id_GROUP] = {int(group_id)};"
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(sql))
                conn.commit()
            return {"success": True, "deleted": result.rowcount}
        except Exception as e:
            print(f"Error in delete_mapping_for_group: {e}")
            raise e

    def update_mapping_row_name(self, row_id: int, display_name: str, target_db: str) -> dict:
        if self.is_simulation:
            return {"success": True, "updated": 0}
        sql = f"UPDATE [{target_db}].[dbo].[TA_LINE_OPERATION_MAP] SET [DISPLAY_NAME] = :display_name WHERE [ID] = :row_id;"
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(sql), {"display_name": display_name, "row_id": row_id})
                conn.commit()
            return {"success": True, "updated": result.rowcount}
        except Exception as e:
            print(f"Error in update_mapping_row_name: {e}")
            raise e

    def delete_mapping_row(self, row_id: int, target_db: str) -> dict:
        if self.is_simulation:
            return {"success": True, "deleted": 0}
        sql = f"DELETE FROM [{target_db}].[dbo].[TA_LINE_OPERATION_MAP] WHERE [ID] = {int(row_id)};"
        try:
            with self.engine.connect() as conn:
                result = conn.execute(text(sql))
                conn.commit()
            return {"success": True, "deleted": result.rowcount}
        except Exception as e:
            print(f"Error in delete_mapping_row: {e}")
            raise e


db_manager = DatabaseManager()

# Dependency to get session in routers
def get_db_session():
    db = db_manager.get_session()
    try:
        yield db
    finally:
        db.close()

# Dependency to get a session fixed to the "NexTrace" database (dbo.NHC_* schema)
def get_nhc_session():
    db = db_manager.get_nhc_session()
    try:
        yield db
    finally:
        db.close()
