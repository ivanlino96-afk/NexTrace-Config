import unittest
from datetime import datetime
from unittest.mock import MagicMock

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.core.security import AuthenticatedUser, get_current_user
from app.data.database import get_db_session
from app.data.repositories import server_health_repository as health
from app.presentation.api.v1.endpoints import router


class TestServerHealth(unittest.TestCase):
    def setUp(self):
        self.session = MagicMock(spec=Session)
        self.session.get_bind().dialect.name = "mssql"
        self.can_monitor = True
        self.permission = "VIEW SERVER PERFORMANCE STATE"
        self.session.execute.side_effect = self.execute
        self.repo = health.ServerHealthRepository(self.session)

    def execute(self, statement, parameters=None):
        sql = str(statement)
        result = MagicMock()
        if sql == health.IDENTITY_SQL:
            result.mappings.return_value.one.return_value = {
                "server": "SQL-TEST", "database": "ActiveDatabase",
                "sampled_at": datetime(2026, 12, 1, 18, 0),
                "version": "16.0", "log_reuse_wait": "ACTIVE_TRANSACTION",
                "required_permission": self.permission,
            }
        elif "HAS_PERMS_BY_NAME" in sql:
            self.assertEqual(parameters, {"permission": self.permission})
            result.scalar.return_value = int(self.can_monitor)
        elif sql == health.DATA_SPACE_SQL:
            result.mappings.return_value = [{"data_total_bytes": 8192, "data_used_bytes": 4096}]
        elif sql == health.ACTIVITY_SQL:
            self.assertTrue(self.can_monitor)
            result.mappings.return_value = []
        else:
            raise DBAPIError(statement, parameters, Exception("DMV unavailable"))
        return result

    def test_missing_permission_preserves_file_space_without_reporting_zero_activity(self):
        self.can_monitor = False
        self.permission = "VIEW SERVER STATE"
        snapshot = self.repo.get_snapshot()

        self.assertEqual(snapshot.database, "ActiveDatabase")
        self.assertEqual(snapshot.performance_permission, self.permission)
        self.assertEqual(snapshot.data_space.data_used_bytes, 4096)
        self.assertIsNone(snapshot.memory)
        self.assertIsNone(snapshot.activity)

    def test_visible_idle_database_reports_zero_activity(self):
        snapshot = self.repo.get_snapshot()

        self.assertIsNone(snapshot.performance_permission)
        self.assertEqual(snapshot.activity.active_count, 0)
        self.assertEqual(snapshot.activity.blocked_count, 0)
        self.assertEqual(snapshot.activity.requests, [])

    def test_endpoint_requires_auth_and_reports_simulation_without_sql_metrics(self):
        app = FastAPI()
        app.include_router(router, prefix="/api/v1", dependencies=[Depends(get_current_user)])
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)

        def simulation_session():
            with Session(engine) as session:
                yield session

        app.dependency_overrides[get_db_session] = simulation_session
        with TestClient(app) as client:
            path = "/api/v1/config/server-health"
            self.assertEqual(client.get(path).status_code, 401)

            app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
                oid="user", name=None, email=None, is_admin=False,
            )
            response = client.get(path)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
        snapshot = response.json()
        self.assertEqual(snapshot["mode"], "simulation")
        self.assertIsNone(snapshot["cpu"])
        self.assertIsNone(snapshot["activity"])
