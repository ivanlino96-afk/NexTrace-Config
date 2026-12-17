from types import SimpleNamespace
from unittest.mock import Mock, call

import pytest

from app.data.database import DatabaseManager
from app.domain.entities import IndividualRecordPullSourceChange
from app.domain.exceptions import EntityInUseError


@pytest.fixture
def configured_job(monkeypatch):
    manager = DatabaseManager()
    enabled = SimpleNamespace(enabled=True, busy=False)
    disabled = SimpleNamespace(enabled=False, busy=False)
    activity = Mock(side_effect=[enabled, disabled])
    set_enabled = Mock()
    monkeypatch.setattr(manager, "_individual_record_pull_job_activity", activity)
    monkeypatch.setattr(manager, "_set_individual_record_pull_job_enabled", set_enabled)
    conn = Mock()
    conn.execute.side_effect = [
        Mock(first=Mock(return_value=SimpleNamespace(SourceID=24))),
        Mock(first=Mock(return_value=(12,))),
        [SimpleNamespace(job_id="job-id", name="Power L2", command="EXEC dbo.Pull @Input_RecordPullGroupsID = 104;")],
    ]
    return manager, conn, activity, set_enabled


@pytest.mark.parametrize("reset_cursor", [False, True])
def test_source_update_resets_cursor_only_when_selected(configured_job, reset_cursor):
    manager, conn, _, set_enabled = configured_job
    last_rec_id = None if reset_cursor else 789
    group_result = SimpleNamespace(SourceID=12, LastRecID=last_rec_id, NumRecsPull="5000")
    conn.execute.side_effect = [*conn.execute.side_effect, Mock(first=Mock(return_value=group_result))]

    saved = manager._save_individual_record_pull_source(conn, 104, IndividualRecordPullSourceChange(
        "NexTrace_CD6", "SD803923X01", "Power L2", expected_source_id=24, source_id=12,
        reset_last_rec_id=reset_cursor,
    ))

    query, params = conn.execute.call_args.args
    assert "THEN NULL ELSE g.LastRecID" in str(query)
    assert params["source_id"] == 12
    assert params["expected_source_id"] == 24
    assert params["reset_cursor"] == int(reset_cursor)
    assert (saved.source_id, saved.last_rec_id, saved.job_enabled) == (12, last_rec_id, True)
    assert set_enabled.call_args_list == [call(conn, "job-id", False), call(conn, "job-id", True)]
    assert conn.commit.call_count == 2


@pytest.mark.parametrize("started_during_save", [False, True])
def test_busy_job_never_writes_group(configured_job, started_during_save):
    manager, conn, activity, set_enabled = configured_job
    running = SimpleNamespace(enabled=not started_during_save, busy=True)
    activity.side_effect = [SimpleNamespace(enabled=True, busy=False), running] if started_during_save else [running]

    with pytest.raises(EntityInUseError, match="running or queued"):
        manager._save_individual_record_pull_source(conn, 104, IndividualRecordPullSourceChange(
            "NexTrace_CD6", "SD803923X01", "Power L2", expected_source_id=24, reset_last_rec_id=True,
        ))

    assert conn.execute.call_count == 3
    if started_during_save:
        conn.rollback.assert_called_once()
        assert set_enabled.call_args_list == [call(conn, "job-id", False), call(conn, "job-id", True)]
    else:
        conn.commit.assert_not_called()
        set_enabled.assert_not_called()
