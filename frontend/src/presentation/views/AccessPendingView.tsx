import { motion } from 'motion/react';
import { Loader2, LogOut, Mail, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';

interface AccessPendingViewProps {
  status: 'loading' | 'unassigned' | 'error';
  email: string | null;
  name: string | null;
  requestEmail: string | null;
  errorMessage: string | null;
  onRetry: () => void;
  onLogout: () => void;
}

export default function AccessPendingView({ status, email, name, requestEmail, errorMessage, onRetry, onLogout }: AccessPendingViewProps) {
  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950">
        <Loader2 className="w-6 h-6 text-[#DC0202] animate-spin" />
      </div>
    );
  }

  const isError = status === 'error';
  const Icon = isError ? WifiOff : ShieldAlert;
  const requestHref = requestEmail
    ? `mailto:${requestEmail}?subject=${encodeURIComponent('NexTrace access request')}&body=${encodeURIComponent(
        `Hello,\n\nPlease assign me a role in NexTrace.\n\nName: ${name ?? ''}\nAccount: ${email ?? ''}\n\nThank you.`,
      )}`
    : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-6">
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-110 bg-white dark:bg-slate-900 rounded-3xl shadow-xl shadow-slate-900/10 dark:shadow-black/40 overflow-hidden text-center"
      >
        <div className="h-1.25 bg-linear-to-r from-[#DC0202] to-[#0B192C]" />

        <div className="px-8 sm:px-10 pt-8 pb-7 space-y-5">
          <img
            src="/logo.png"
            alt="Nexteer Automotive"
            className="w-32 mx-auto dark:rounded-md dark:bg-white dark:p-1"
          />

          <div className="w-13 h-13 mx-auto rounded-full bg-red-50 dark:bg-red-950/30 flex items-center justify-center">
            <Icon className="w-6 h-6 text-[#DC0202]" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
              {isError ? "We couldn't verify your access" : 'No user role assigned yet'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {isError
                ? (errorMessage ?? 'Your sign-in was successful, but the NexTrace server did not respond to the access check. Please try again in a moment.')
                : 'You signed in successfully, but this account has not been given a role in NexTrace. Please ask an administrator to assign you permissions.'}
            </p>
            {!isError && email && (
              <p className="inline-block text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full">
                {email}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onRetry}
              className="bg-[#DC0202] hover:bg-[#B80000] text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md shadow-red-600/25 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              {isError ? 'Try again' : 'Check again'}
            </button>
            {!isError && requestHref && (
              <a
                href={requestHref}
                className="rounded-full px-5 py-2.5 text-xs font-bold text-[#DC0202] border border-[#DC0202]/30 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all flex items-center gap-1.5"
              >
                <Mail className="w-4 h-4" />
                Request access
              </a>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="rounded-full px-5 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 py-3 text-[10.5px] font-semibold uppercase tracking-widest text-slate-400">
          NexTrace · Hierarchy Configurator
        </div>
      </motion.div>
    </div>
  );
}
