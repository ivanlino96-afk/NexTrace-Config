import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface LoginCardProps {
  onSignIn: () => void;
  isSigningIn?: boolean;
  error?: string | null;
}

function MicrosoftLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

export default function LoginCard({ onSignIn, isSigningIn = false, error = null }: LoginCardProps) {
  return (
    <div className="w-full text-white">
      <div className="mb-3 flex items-center gap-2.5 font-mono text-[11px] tracking-[0.08em] text-[#8fd7ff] uppercase">
        <span className="h-0.5 w-6 bg-[#53b6ee]" />Nexteer Automotive
      </div>
      <h2 className="text-[clamp(30px,4vw,43px)] leading-[1.2] font-semibold tracking-[-0.04em]">
        Welcome back
      </h2>
      <p className="mt-4 mb-8 text-sm leading-relaxed text-balance text-[#c1cfe0]">
        Use your Nexteer work account to access NexTrace Hierarchy Configurator.
      </p>
      <button
        type="button"
        onClick={onSignIn}
        disabled={isSigningIn}
        className="flex min-h-[51px] w-full cursor-pointer items-center justify-center gap-3 rounded-[10px] border border-[#cdd7e1] bg-white px-3 text-sm font-semibold text-[#101b2d] shadow-xs transition-colors hover:bg-sky-50 focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-sky-400 disabled:cursor-wait disabled:opacity-70"
      >
        <MicrosoftLogo />
        {isSigningIn ? 'Connecting…' : 'Sign in with Microsoft'}
      </button>
      <div className="mt-4 flex items-center justify-center gap-1.5 text-[11.5px] text-[#afc0d5]">
        <ShieldCheck size={14} aria-hidden="true" />
        Microsoft Entra ID · Single sign-on
      </div>
      <AnimatePresence>
        {error && (
          <motion.p
            role="alert"
            className="mt-5 text-center text-xs text-rose-200"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
