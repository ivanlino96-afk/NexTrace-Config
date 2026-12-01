import { useState, useCallback } from 'react';
import { TraceMappingRow } from '../../domain/entities';
import { getTraceMappingForGroupUseCase, updateMappingRowUseCase, deleteMappingRowUseCase } from '../../di';
import { ToastType } from '../components/Toast';

interface UseMappingEditViewModelProps {
  showToast: (msg: string, type: ToastType) => void;
}

const esc = (s: string) => s.replace(/'/g, "''");

export function useMappingEditViewModel({ showToast }: UseMappingEditViewModelProps) {
  const [rows, setRows] = useState<TraceMappingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingAll, setEditingAll] = useState(false);
  const [editingRowId, setEditingRowId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const loadRows = useCallback(async (groupId: number, targetDb: string) => {
    setLoading(true);
    try {
      const data = await getTraceMappingForGroupUseCase.execute(groupId, targetDb);
      setRows(data);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error loading mapping rows', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const startEditRow = useCallback((id: number) => {
    const row = rows.find(r => r.ID === id);
    setDrafts(prev => ({ ...prev, [id]: row?.DISPLAY_NAME ?? '' }));
    setEditingRowId(id);
    setEditingAll(false);
  }, [rows]);

  const startEditAll = useCallback(() => {
    const next: Record<number, string> = {};
    rows.forEach(r => { next[r.ID] = r.DISPLAY_NAME ?? ''; });
    setDrafts(next);
    setEditingAll(true);
    setEditingRowId(null);
  }, [rows]);

  const cancelEdit = useCallback(() => {
    setEditingAll(false);
    setEditingRowId(null);
    setDrafts({});
  }, []);

  const setDraft = useCallback((id: number, value: string) => {
    setDrafts(prev => ({ ...prev, [id]: value }));
  }, []);

  const buildSaveRowSql = useCallback((id: number, targetDb: string, newName: string) => {
    return `UPDATE [${targetDb}].[dbo].[TA_LINE_OPERATION_MAP]\nSET [DISPLAY_NAME] = '${esc(newName)}'\nWHERE [ID] = ${id};`;
  }, []);

  const buildSaveAllSql = useCallback((targetDb: string, changed: { id: number; newName: string }[]) => {
    return changed
      .map(c => `UPDATE [${targetDb}].[dbo].[TA_LINE_OPERATION_MAP]\nSET [DISPLAY_NAME] = '${esc(c.newName)}'\nWHERE [ID] = ${c.id};`)
      .join('\n\n');
  }, []);

  const buildDeleteRowSql = useCallback((id: number, targetDb: string) => {
    return `DELETE FROM [${targetDb}].[dbo].[TA_LINE_OPERATION_MAP]\nWHERE [ID] = ${id};`;
  }, []);

  const commitSaveRow = useCallback(async (id: number, targetDb: string, newName: string) => {
    await updateMappingRowUseCase.execute(id, newName, targetDb);
  }, []);

  const commitSaveAll = useCallback(async (targetDb: string, changed: { id: number; newName: string }[]) => {
    for (const c of changed) {
      await updateMappingRowUseCase.execute(c.id, c.newName, targetDb);
    }
  }, []);

  const commitDeleteRow = useCallback(async (id: number, targetDb: string) => {
    await deleteMappingRowUseCase.execute(id, targetDb);
  }, []);

  return {
    rows,
    loading,
    editingAll,
    editingRowId,
    drafts,
    loadRows,
    startEditRow,
    startEditAll,
    cancelEdit,
    setDraft,
    buildSaveRowSql,
    buildSaveAllSql,
    buildDeleteRowSql,
    commitSaveRow,
    commitSaveAll,
    commitDeleteRow,
  };
}
