from datetime import datetime

import pytest
from fastapi import HTTPException

from app.presentation.api.v1.endpoints import _parse_drain_bounds


def test_drain_range_accepts_dates_and_millisecond_timestamps():
    assert _parse_drain_bounds('2026-01-01', '2026-01-02') == (
        datetime(2026, 1, 1), datetime(2026, 1, 2)
    )
    assert _parse_drain_bounds('2026-01-01T23:59:59.999', '2026-01-02T00:00:00.000') == (
        datetime(2026, 1, 1, 23, 59, 59, 999000), datetime(2026, 1, 2)
    )


@pytest.mark.parametrize('value', [
    '2026-01-01T10:00:00.0001', '2026-01-01T10:00:00Z', '2026-02-30',
])
def test_drain_range_rejects_invalid_or_ambiguous_timestamp(value):
    with pytest.raises(HTTPException) as error:
        _parse_drain_bounds(value, None)
    assert error.value.status_code == 400


def test_drain_range_rejects_empty_or_reversed_interval():
    for end in ('2026-01-01', '2025-12-31'):
        with pytest.raises(HTTPException) as error:
            _parse_drain_bounds('2026-01-01', end)
        assert error.value.status_code == 400
