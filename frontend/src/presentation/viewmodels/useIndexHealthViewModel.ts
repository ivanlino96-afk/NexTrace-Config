import { useEffect, useRef, useState } from 'react';
import { getIndexHealthAlertsUseCase } from '../../di';
import { IndexHealthAlertRecord } from '../../domain/entities';

const POLL_INTERVAL_MS = 5 * 60 * 1000;

export function useIndexHealthViewModel(): { alerts: IndexHealthAlertRecord[] } {
  const [alerts, setAlerts] = useState<IndexHealthAlertRecord[]>([]);

  const pollRef = useRef<() => void>(() => {});
  pollRef.current = () => {
    getIndexHealthAlertsUseCase.execute()
      .then((snapshot) => setAlerts(snapshot.alerts))
      .catch(() => {});
  };

  useEffect(() => {
    pollRef.current();
    const intervalId = setInterval(() => pollRef.current(), POLL_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, []);

  return { alerts };
}
