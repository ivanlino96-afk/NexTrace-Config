import { Lock } from 'lucide-react';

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

function NexteerLogo() {
  return (
    <svg viewBox="0 0 140 42" style={{ width: 88 }} fill="currentColor" aria-hidden="true">
      <g transform="skewX(-16)" fill="#E11A24">
        <text x="10" y="24" fontSize="22" fontWeight="900"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          letterSpacing="-1.2px">nexteer</text>
        <path d="M 51 23 C 58 11, 74 10, 85 20" fill="none" stroke="#E11A24" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <text x="68" y="36" textAnchor="middle" fill="#E11A24" fontSize="5.2" fontWeight="800"
        fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        letterSpacing="4.2px">AUTOMOTIVE</text>
    </svg>
  );
}

export default function LoginCard({ onSignIn, isSigningIn = false, error = null }: LoginCardProps) {
  return (
    <div className="w-full max-w-[380px] rounded-2xl bg-white overflow-hidden shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)]">
      <div className="h-1.5" style={{ background: '#E11A24' }} />

      <div className="px-8 py-16">
        <h2 className="text-xl font-bold text-center" style={{ color: '#14181f' }}>Login</h2>
        <p className="mt-4 text-sm leading-relaxed" style={{ color: '#6b7280' }}>
          Use your Nexteer work account to access NexTrace Hierarchy Configurator.
        </p>

        <button
          type="button"
          onClick={onSignIn}
          disabled={isSigningIn}
          className="mt-12 w-full flex items-center justify-center gap-3 rounded-lg border py-6 text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          style={{ borderColor: '#d1d5db', color: '#1f2937', background: '#ffffff' }}
        >
          <MicrosoftLogo />
          {isSigningIn ? 'Connecting…' : 'Sign in with Microsoft'}
        </button>

        {error && (
          <p className="mt-6 text-xs text-center" style={{ color: '#dc2626' }}>{error}</p>
        )}

        <div className="mt-8 flex items-center justify-center gap-1.5 text-xs" style={{ color: '#9ca3af' }}>
          <Lock size={12} />
          <span>Microsoft Entra ID · Single Sign-On</span>
        </div>

        <div className="mt-12 border-t pt-8" style={{ borderColor: '#e5e7eb' }}>
          <p className="text-[11px] leading-relaxed text-center" style={{ color: '#9ca3af' }}>
            Access restricted to Nexteer employees. Additional approval may be required for certain modules.
          </p>
        </div>

        <div className="mt-8 flex justify-center select-none opacity-70 pointer-events-none">
          <NexteerLogo />
        </div>
      </div>
    </div>
  );
}
