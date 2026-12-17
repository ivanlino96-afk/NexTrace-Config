import { useCallback, useEffect, useState } from 'react';
import { ApiService } from '../../data/datasources/api';
import type { AppRole, RoleAssignment } from '../../domain/entities';
import type { ToastType } from '../components/Toast';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function useUserAccess(onToast: (msg: string, type: ToastType) => void) {
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AppRole>('viewer');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setAssignments(await ApiService.getRoleAssignments());
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error loading user access', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { void reload(); }, [reload]);

  const emailValid = EMAIL_PATTERN.test(email.trim());

  const upsert = useCallback(async (targetEmail: string, targetRole: AppRole) => {
    setSaving(true);
    try {
      const saved = await ApiService.assignRole(targetEmail, targetRole);
      setAssignments(prev => [...prev.filter(a => a.email !== saved.email), saved].sort((a, b) => a.email.localeCompare(b.email)));
      onToast(`${saved.email} is now ${saved.role}`, 'success');
      return true;
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error saving role', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [onToast]);

  const add = useCallback(async () => {
    if (!emailValid || saving) return;
    if (await upsert(email.trim(), role)) setEmail('');
  }, [email, emailValid, role, saving, upsert]);

  const revoke = useCallback(async (targetEmail: string) => {
    setSaving(true);
    try {
      await ApiService.revokeRole(targetEmail);
      setAssignments(prev => prev.filter(a => a.email !== targetEmail));
      onToast(`Access removed for ${targetEmail}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error removing access', 'error');
    } finally {
      setSaving(false);
    }
  }, [onToast]);

  return { assignments, loading, saving, email, setEmail, role, setRole, emailValid, add, upsert, revoke, reload };
}
