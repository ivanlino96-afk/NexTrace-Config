import { useState, useEffect } from 'react';
import { getGroupComponentsUseCase } from '../../di';
import { GroupComponentItem } from '../../domain/entities';

export function useGroupComponentsViewModel(groupId: number | null) {
  const [lotComponents, setLotComponents] = useState<GroupComponentItem[]>([]);
  const [assembledComponents, setAssembledComponents] = useState<GroupComponentItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (groupId == null) {
      setLotComponents([]);
      setAssembledComponents([]);
      return;
    }

    let cancelled = false;
    setLoading(true);

    getGroupComponentsUseCase.execute(groupId)
      .then(result => {
        if (cancelled) return;
        setLotComponents(result.lot_components);
        setAssembledComponents(result.assembled_components);
      })
      .catch(() => {
        if (cancelled) return;
        setLotComponents([]);
        setAssembledComponents([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [groupId]);

  return { lotComponents, assembledComponents, loading };
}
