import json
import sqlite3
import threading
from contextlib import closing
from pathlib import Path


class DrainStateStore:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.RLock()

    def _connect(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.execute('CREATE TABLE IF NOT EXISTS drain_runs (run_id TEXT PRIMARY KEY, payload TEXT NOT NULL)')
        return conn

    def put(self, run_id: str, payload: dict) -> None:
        with self.lock, closing(self._connect()) as conn, conn:
            conn.execute('INSERT OR REPLACE INTO drain_runs (run_id, payload) VALUES (?, ?)',
                         (run_id, json.dumps(payload)))

    def update(self, run_id: str, changes: dict) -> None:
        with self.lock, closing(self._connect()) as conn, conn:
            row = conn.execute('SELECT payload FROM drain_runs WHERE run_id = ?', (run_id,)).fetchone()
            if row is None:
                raise RuntimeError('Drain state not found')
            payload = json.loads(row[0])
            payload.update(changes)
            conn.execute('UPDATE drain_runs SET payload = ? WHERE run_id = ?', (json.dumps(payload), run_id))

    def get(self, run_id: str) -> dict | None:
        with self.lock, closing(self._connect()) as conn:
            row = conn.execute('SELECT payload FROM drain_runs WHERE run_id = ?', (run_id,)).fetchone()
            return json.loads(row[0]) if row else None

    def unfinished(self) -> list[dict]:
        with self.lock, closing(self._connect()) as conn:
            rows = conn.execute('SELECT payload FROM drain_runs').fetchall()
            return [payload for row in rows if (payload := json.loads(row[0])).get('state') in ('queued', 'running', 'interrupted', 'paused')]
