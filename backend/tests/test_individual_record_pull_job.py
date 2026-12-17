from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock

import pytest

from app.data.database import DatabaseManager
from app.domain.entities import IndividualRecordPullJobSetup
from app.domain.exceptions import EntityInUseError


def setup_job(**overrides):
    return replace(IndividualRecordPullJobSetup(
        station_id="SD802450X01", area="Column Assembly Manual C", source_id=2, destination_id=1,
        data_functions="10, 12", records_per_pull=1000, interval_seconds=30, start_time="06:05",
        initial_cursor=6470473,
    ), **overrides)


def result(**values):
    return Mock(**{method: Mock(return_value=value) for method, value in values.items()})


DEFAULT_JOB_NAME = "RecPullGroup_Column Assembly Manual C_SD802450X01"


@pytest.mark.parametrize("assignment", [None, 50])
@pytest.mark.parametrize("job_name", [None, "CD6 Manual A – Jackets"])
def test_setup_creates_disabled_job_and_only_removes_selected_assignment(assignment, job_name):
    manager = DatabaseManager()
    conn = Mock()
    calls = [Mock(), result(first=SimpleNamespace(name_in_use=False)), result(fetchall=[]), []]
    tail = ([result(first=SimpleNamespace(ID=7))] if assignment else []) + [result(scalar_one=21), Mock(), Mock()]
    conn.execute.side_effect = [*calls, *tail] + ([Mock()] if assignment else [])
    order = []

    def register_job(*args):
        order.append(conn.execute.call_count)
        assert args == (conn, job_name or DEFAULT_JOB_NAME, 21, 2, 30, 60500, False)

    manager._add_record_pull_agent_job = register_job
    saved = manager._create_individual_record_pull_job(conn, setup_job(migrate_assignment_id=assignment, job_name=job_name))

    statements = [str(call.args[0]) for call in conn.execute.call_args_list]
    assert saved.group_id == 21
    assert saved.job_name == (job_name or DEFAULT_JOB_NAME)
    assert not any("DELETE" in query for query in statements[:order[0]])
    assert bool(assignment) == any("DELETE FROM dbo.RecordPullStations" in query for query in statements)
    insert_call = next(call for call in conn.execute.call_args_list if "OUTPUT INSERTED.ID INTO @Inserted" in str(call.args[0]))
    assert "SELECT ID FROM @Inserted" in str(insert_call.args[0])
    params = insert_call.args[1]
    assert params["cursor"] == 6470473 and params["functions"] == "10,12"
    assert params["description"] == "Column Assembly Manual C_SD802450X01"
    assert not any("UPDATE dbo.RecordPullGroups SET Description" in statement for statement in statements)
    legacy_job = next(call for call in conn.execute.call_args_list if "sp_update_jobstep" in str(call.args[0]))
    assert legacy_job.args[1]["legacy_name"] == "RecPullGroup_21"
    assert "@enabled=0" in str(legacy_job.args[0])
    assert "This compatibility job transfers no records." in str(legacy_job.args[0])


def test_setup_rejects_second_group_for_same_station_and_source():
    manager = DatabaseManager()
    conn = Mock()
    conn.execute.side_effect = [Mock(), result(first=SimpleNamespace(name_in_use=False)), result(fetchall=[SimpleNamespace(ID=21)])]
    with pytest.raises(EntityInUseError, match="already has an individual group"):
        manager._create_individual_record_pull_job(conn, setup_job())
    assert conn.execute.call_count == 3


def test_job_name_collision_stops_before_inserting_a_group():
    manager = DatabaseManager()
    conn = Mock()
    conn.execute.side_effect = [Mock(), result(first=SimpleNamespace(name_in_use=True))]
    with pytest.raises(EntityInUseError, match="different area for this source"):
        manager._create_individual_record_pull_job(conn, setup_job())
    assert conn.execute.call_count == 2


def test_migration_refuses_a_running_shared_job_before_creating_anything():
    manager = DatabaseManager()
    conn = Mock()
    conn.execute.side_effect = [
        Mock(), result(first=SimpleNamespace(name_in_use=False)), result(fetchall=[]),
        [SimpleNamespace(command="EXEC sp_Pull @Input_RecordPullGroupsID=7;", enabled=False, running=True, queued=False)],
        result(first=SimpleNamespace(ID=7)),
    ]
    with pytest.raises(EntityInUseError, match="wait for the current batch"):
        manager._create_individual_record_pull_job(conn, setup_job(migrate_assignment_id=50))
    assert conn.execute.call_count == 5


def test_disable_reports_a_run_that_is_still_finishing(monkeypatch):
    manager = DatabaseManager()
    manager.is_simulation = False
    engine = MagicMock()
    conn = engine.begin.return_value.__enter__.return_value
    conn.execute.side_effect = [Mock(), result(first=SimpleNamespace(
        job_name='Manual C', enabled=False, running=True, queued=False,
    ))]
    monkeypatch.setattr(manager, '_build_remote_engine', lambda **kwargs: engine)

    status = manager.toggle_sql_agent_job('Manual C', False)

    assert status == {'success': True, 'job_name': 'Manual C', 'enabled': False, 'running': True, 'queued': False}
    assert conn.execute.call_args_list[0].args[1] == {'name': 'Manual C', 'enabled': 0}
