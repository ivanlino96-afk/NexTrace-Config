from unittest.mock import MagicMock, patch

from app.presentation.api.v1.trace_audit_router import get_data_raw


def test_wizard_distinguishes_missing_record_from_empty_data():
    conn = MagicMock()
    with patch('app.presentation.api.v1.trace_audit_router._sim_check'), patch(
        'app.presentation.api.v1.trace_audit_router._get_pyodbc_conn', return_value=conn
    ) as connect:
        conn.cursor.return_value.fetchone.return_value = None
        assert get_data_raw(123, 'NexTrace_CD6') == {'data': '', 'found': False}
        connect.assert_called_with(db_name='NexTrace_CD6')
        conn.cursor.return_value.fetchone.return_value = (None,)
        assert get_data_raw(123, 'NexTrace_CD6') == {'data': '', 'found': True}
        conn.cursor.return_value.fetchone.return_value = ('TORQUE,2,,YES', 'SD803466X01', 1255)
        assert get_data_raw(123, 'NexTrace_CD6', include_scope=True) == {
            'data': 'TORQUE,2,,YES', 'found': True,
            'scope': {'station_id': 'SD803466X01', 'station_op': 1255},
        }
