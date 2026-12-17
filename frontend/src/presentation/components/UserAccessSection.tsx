import { Loader2, ShieldCheck, Trash2, UserPlus } from 'lucide-react';

import type { AppRole } from '../../domain/entities';
import { useUserAccess } from '../viewmodels/useUserAccess';
import { useAuth } from '../context/AuthContext';
import type { ToastType } from './Toast';

interface UserAccessSectionProps {
  onToast: (msg: string, type: ToastType) => void;
}

const ROLE_OPTIONS: { value: AppRole; label: string; hint: string }[] = [
  { value: 'viewer', label: 'Viewer', hint: 'Monitor, Report, Lookup and Trace Audit › Buffer Dashboard' },
  { value: 'admin', label: 'Admin', hint: 'Full access, including Settings and role management' },
];

export default function UserAccessSection({ onToast }: UserAccessSectionProps) {
  const vm = useUserAccess(onToast);
  const { account } = useAuth();
  const myEmail = account?.username.toLowerCase();

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
      <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
        <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">User Access</h2>
        <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
          {vm.assignments.length}
        </span>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Users sign in with SSO, then the app checks this list. Emails that are not registered see an "access pending" screen.
      </p>

      <form
        onSubmit={(e) => { e.preventDefault(); void vm.add(); }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="email"
          value={vm.email}
          onChange={(e) => vm.setEmail(e.target.value)}
          placeholder="name@company.com"
          className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-full px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-sky-500"
        />
        <select
          value={vm.role}
          onChange={(e) => vm.setRole(e.target.value as AppRole)}
          className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-full px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-sky-500 cursor-pointer"
        >
          {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button
          type="submit"
          disabled={!vm.emailValid || vm.saving}
          className="bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {vm.saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
          Add
        </button>
      </form>
      <p className="text-[10px] text-slate-400 -mt-3 px-1">
        {ROLE_OPTIONS.find(o => o.value === vm.role)?.hint}
      </p>

      {vm.loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="w-5 h-5 text-sky-500 animate-spin" />
        </div>
      ) : vm.assignments.length === 0 ? (
        <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
          No emails registered yet. Only administrators defined in Microsoft Entra can sign in.
        </div>
      ) : (
        <div className="space-y-2">
          {vm.assignments.map(a => {
            const isSelf = a.email === myEmail;
            return (
              <div
                key={a.email}
                className="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {a.email}{isSelf && <span className="ml-2 text-[10px] font-bold text-slate-400">(you)</span>}
                  </p>
                  {a.assigned_by && (
                    <p className="text-[10px] text-slate-400 truncate">Assigned by {a.assigned_by}</p>
                  )}
                </div>
                <select
                  value={a.role}
                  disabled={vm.saving || isSelf}
                  onChange={(e) => { void vm.upsert(a.email, e.target.value as AppRole); }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer"
                >
                  {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <button
                  type="button"
                  title="Remove access"
                  disabled={vm.saving || isSelf}
                  onClick={() => { void vm.revoke(a.email); }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
