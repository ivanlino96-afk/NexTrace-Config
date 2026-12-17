from contextlib import contextmanager
from threading import Event, Lock


class ProcessPause:
    def __init__(self):
        self._running = Event()
        self._running.set()
        self._lock = Lock()
        self._workers = None

    def set_paused(self, paused: bool) -> None:
        with self._lock:
            if paused:
                self._running.clear()
                if self._workers is not None:
                    self._workers.clear()
            else:
                if self._workers is not None:
                    self._workers.set()
                self._running.set()

    def checkpoint(self) -> None:
        self._running.wait()

    @contextmanager
    def worker_gate(self, event):
        with self._lock:
            self._workers = event
            if self._running.is_set():
                event.set()
        try:
            yield event
        finally:
            with self._lock:
                self._workers = None
