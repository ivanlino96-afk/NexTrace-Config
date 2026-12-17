PROCESS_RETRY_DELAYS = (2, 5)
DEADLOCK_RETRY_DELAYS = (2, 5, 10, 20, 30)


def is_process_connection_error(error: Exception) -> bool:
    original = getattr(error, 'orig', error)
    state = str(original.args[0]).upper() if original.args else ''
    return state.startswith('08') or state in ('HYT00', 'HYT01')


def is_deadlock_error(error: Exception) -> bool:
    # SQL Server rolls back the deadlock victim's batch, so rerunning it is safe.
    original = getattr(error, 'orig', error)
    state = str(original.args[0]).upper() if original.args else ''
    return state == '40001' or '(1205)' in str(original)
