import React, { useState, useEffect, useRef, useCallback, type KeyboardEvent } from 'react';
import { ArrowRight, User, Shield, Layers, MapPin, Wrench, Database } from 'lucide-react';

import { AUTH_USER, AUTH_PASS, SESSION_KEY } from '../../config/auth';

interface Props {
  onLogin: () => void;
}

const PARTICLES = Array.from({ length: 45 }, (_, i) => ({
  id: i,
  x: Math.random() * 100,
  size: 2 + Math.random() * 3.5,
  duration: 14 + Math.random() * 22,
  delay: -(Math.random() * 30),
  opacity: 0.18 + Math.random() * 0.28,
  drift: -15 + Math.random() * 30,
  colorIdx: Math.random() > 0.6 ? 1 : 0,
}));

function ParticleField({ animKey }: { animKey: number }) {
  return (
    <div key={animKey} className="eps-particle-field" aria-hidden="true">
      {PARTICLES.map(p => (
        <span
          key={p.id}
          className="eps-particle"
          style={{
            left: `${p.x}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            background: p.colorIdx === 0
              ? `rgba(2,132,199,${p.opacity})`
              : `rgba(148,163,184,${p.opacity})`,
            '--p-drift': `${p.drift}px`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

function WorkflowMiniAnim({ animKey }: { animKey: number }) {
  return (
    <div key={animKey} className="ewm-card" aria-hidden="true">
      <div className="ewm-hd">
        <span className="ewm-dot" />
        Workflow Builder
      </div>

      <div className="ewm-node ewm-n1">
        <Layers size={13} />
        <div className="ewm-node-label">
          <span className="ewm-node-type">Line</span>
          <span>EPS Line 07</span>
        </div>
      </div>

      <div className="ewm-conn ewm-cc1" />

      <div className="ewm-node ewm-n2">
        <MapPin size={13} />
        <div className="ewm-node-label">
          <span className="ewm-node-type">Station</span>
          <span>SD012345678</span>
        </div>
      </div>

      <div className="ewm-conn ewm-cc2" />

      <div className="ewm-node ewm-n3">
        <Wrench size={13} />
        <div className="ewm-node-label">
          <span className="ewm-node-type">Operation</span>
          <span>OP-010</span>
        </div>
      </div>

      <div className="ewm-db-row">
        <Database size={13} />
        <span className="ewm-db-label">Database</span>
        <span className="ewm-saved">✓ Saved</span>
      </div>
    </div>
  );
}

export default function LoginView({ onLogin }: Props) {
  const [animKey, setAnimKey] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [igniting, setIgniting] = useState(false);
  const [donePose, setDonePose] = useState(false);
  const [tags, setTags] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(0);
  const [ready, setReady] = useState(false);

  const [isExiting, setIsExiting] = useState(false);

  const [activeTab, setActiveTab] = useState<'password' | 'sso'>('password');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [ssoEmail, setSsoEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [userErr, setUserErr] = useState(false);
  const [passErr, setPassErr] = useState(false);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const reveal = useCallback(() => {
    setReady(true);
    setIgniting(true);
    setDonePose(true);
    setTimeout(() => setIgniting(false), 1200);
    setShowForm(true);
  }, []);

  const replay = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setShowForm(false);
    setIgniting(false);
    setDonePose(false);
    setTags(new Set());
    setCount(0);
    setReady(false);
    setMsg('');
    setUserErr(false);
    setPassErr(false);
    setSsoEmail('');
    setActiveTab('password');
    setAnimKey(k => k + 1);
  };

  useEffect(() => {
    const timeline = [
      { t: 1080, n: 1, tag: 't-rack' },
      { t: 1560, n: 2, tag: 't-housing' },
      { t: 1950, n: 3, tag: 't-belt' },
      { t: 2300, n: 4, tag: 't-pinion' },
      { t: 2650, n: 5, tag: 't-motor' },
      { t: 3050, n: 6, tag: 't-ecu' },
      { t: 3400, n: 7, tag: 't-boot' },
      { t: 3800, n: 8, tag: 't-brackets' },
      { t: 4150, n: 9, tag: 't-rods' },
      { t: 4400, n: 10 },
    ];
    timeline.forEach(s => {
      timers.current.push(
        setTimeout(() => {
          setCount(s.n);
          if (s.tag) setTags(prev => new Set([...prev, s.tag!]));
        }, s.t)
      );
    });
    timers.current.push(setTimeout(reveal, 4600));
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
  }, [animKey, reveal]);

  const handleSubmit = () => {
    const ue = !user.trim();
    const pe = !pass.trim();
    setUserErr(ue);
    setPassErr(pe);
    if (ue || pe) { setMsg('Ingresa usuario y contraseña para continuar.'); return; }
    if (user.trim() === AUTH_USER && pass === AUTH_PASS) {
      setMsg('');
      localStorage.setItem(SESSION_KEY, '1');
      setIsExiting(true);
      setTimeout(onLogin, 650);
    } else {
      setMsg('Credenciales incorrectas. Intenta de nuevo.');
      setUserErr(true);
      setPassErr(true);
    }
  };

  const clearField = (f: 'u' | 'p') => {
    setMsg('');
    if (f === 'u') setUserErr(false);
    else setPassErr(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSubmit();
  };

  const rootClass = [
    'nhc-eps-login',
    'anim',
    igniting ? 'igniting' : '',
    isExiting ? 'exiting' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={rootClass}
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#ffffff', color: '#14181f' }}
    >
      <div className="eps-grid" />
      <span className="eps-corner tl" /><span className="eps-corner tr" />
      <span className="eps-corner bl" /><span className="eps-corner br" />

      <div className="eps-stage">

        {/* ── HEADER ── */}
        <header>
          <div className="eps-title">
            NexTrace Hierarchy Configurator
            <small>Manufacturing · Dirección electroasistida</small>
          </div>
          <div className="eps-ref">Ref NHC-2.0<br />Vista de montaje</div>
        </header>

        {/* ── BODY: left=form, right=animation ── */}
        <div className="eps-body">

          {/* LEFT — login form */}
          <div className="eps-left">
            <ParticleField animKey={animKey} />
            <div className="eps-dock">
              <WorkflowMiniAnim animKey={animKey} />

              {/* Main title */}
              <h1 className="login-welcome">Welcome</h1>
              <p className="login-subtitle">NexTrace Hierarchy Configurator</p>

              {/* Divider */}
              <div className="login-divider" />

              {/* Tab switcher */}
              <div className="login-tabs">
                <button
                  className={`login-tab${activeTab === 'password' ? ' active' : ''}`}
                  onClick={() => { setActiveTab('password'); setMsg(''); }}
                >
                  <User size={12} />
                  Usuario
                </button>
                <button
                  className={`login-tab${activeTab === 'sso' ? ' active' : ''}`}
                  onClick={() => { setActiveTab('sso'); setMsg(''); }}
                >
                  <Shield size={12} />
                  SSO
                </button>
              </div>

              {/* — USUARIO / PASSWORD TAB — */}
              {activeTab === 'password' && (
                <>
                  <div className={`eps-field${userErr ? ' err' : ''}`}>
                    <label htmlFor="nhc-user">Usuario</label>
                    <input
                      id="nhc-user"
                      type="text"
                      autoComplete="username"
                      placeholder="tu.usuario"
                      value={user}
                      onChange={e => { setUser(e.target.value); clearField('u'); }}
                      onKeyDown={onKey}
                    />
                  </div>
                  <div className={`eps-field${passErr ? ' err' : ''}`}>
                    <label htmlFor="nhc-pass">Contraseña</label>
                    <input
                      id="nhc-pass"
                      type="password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={pass}
                      onChange={e => { setPass(e.target.value); clearField('p'); }}
                      onKeyDown={onKey}
                    />
                  </div>
                </>
              )}

              {/* — SSO TAB — */}
              {activeTab === 'sso' && (
                <div className="eps-field">
                  <label htmlFor="nhc-sso">Correo corporativo</label>
                  <input
                    id="nhc-sso"
                    type="email"
                    autoComplete="email"
                    placeholder="nombre@nexteer.com"
                    value={ssoEmail}
                    onChange={e => setSsoEmail(e.target.value)}
                  />
                </div>
              )}

              <p className="eps-msg">{msg}</p>

              <button className="eps-btn" onClick={handleSubmit}>
                {activeTab === 'password' ? 'Iniciar sesión' : 'Continuar con SSO'}
                <ArrowRight size={16} />
              </button>

              <div className="eps-foot">
                <span>NHC v2.0 · Nexteer Automotive</span>
              </div>

            </div>
          </div>

          {/* RIGHT — animation */}
          <div className="eps-right">
          <div className="eps-rigwrap">
            {/* Readout */}
            <div className="eps-readout">
              {ready
                ? <span className="eps-count">SISTEMA CALIBRADO · LISTO</span>
                : <>ENSAMBLANDO <span className="eps-count">{count}/10</span></>
              }
            </div>

            {/* Floating labels */}
            <div className={`eps-tag r${tags.has('t-rack') ? ' on' : ''}`} style={{ left: '15%', top: '60%' }}>
              <span className="eps-code">01</span><span className="eps-dot" />Barra cremallera <span className="eps-en">/ rack</span>
            </div>
            <div className={`eps-tag l${tags.has('t-housing') ? ' on' : ''}`} style={{ left: '38%', top: '54%' }}>
              <span className="eps-code">02</span><span className="eps-dot" />Carcasa fundida <span className="eps-en">/ housing</span>
            </div>
            <div className={`eps-tag r${tags.has('t-belt') ? ' on' : ''} hide-sm`} style={{ left: '54%', top: '62%' }}>
              <span className="eps-code">03</span><span className="eps-dot" />Husillo de bolas + correa
            </div>
            <div className={`eps-tag l${tags.has('t-pinion') ? ' on' : ''}`} style={{ left: '50%', top: '40%' }}>
              <span className="eps-code">04</span><span className="eps-dot" />Piñón + sensor de par
            </div>
            <div className={`eps-tag l${tags.has('t-motor') ? ' on' : ''}`} style={{ left: '66%', top: '20%' }}>
              <span className="eps-code">05</span><span className="eps-dot" />Motor eléctrico <span className="eps-en">/ assist</span>
            </div>
            <div className={`eps-tag r${tags.has('t-ecu') ? ' on' : ''} hide-sm`} style={{ left: '30%', top: '70%' }}>
              <span className="eps-code">06</span><span className="eps-dot" />Unidad de control <span className="eps-en">/ ECU</span>
            </div>
            <div className={`eps-tag r${tags.has('t-boot') ? ' on' : ''} hide-sm`} style={{ left: '20%', top: '72%' }}>
              <span className="eps-code">07</span><span className="eps-dot" />Fuelles <span className="eps-en">/ bellows</span>
            </div>
            <div className={`eps-tag r${tags.has('t-brackets') ? ' on' : ''} hide-sm`} style={{ left: '42%', top: '78%' }}>
              <span className="eps-code">08</span><span className="eps-dot" />Soportes de anclaje
            </div>
            <div className={`eps-tag l${tags.has('t-rods') ? ' on' : ''}`} style={{ right: '5%', top: '14%' }}>
              <span className="eps-code">09</span><span className="eps-dot" />Bieletas + rótulas
            </div>

            {/* ── EPS SVG (original, blue accent) ── */}
            <svg key={animKey} id="rig" viewBox="0 0 1120 480" role="img" aria-label="Cremallera de dirección electroasistida">
              <defs>
                <linearGradient id="alu" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#fdfdfe"/><stop offset=".12" stopColor="#e6eaed"/>
                  <stop offset=".32" stopColor="#c4cacf"/><stop offset=".54" stopColor="#a7aeb5"/>
                  <stop offset=".74" stopColor="#828a92"/><stop offset=".9" stopColor="#5b626a"/><stop offset="1" stopColor="#3e444b"/>
                </linearGradient>
                <linearGradient id="aluEdge" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#eef1f3"/><stop offset=".4" stopColor="#b3bac1"/>
                  <stop offset=".72" stopColor="#787f87"/><stop offset="1" stopColor="#414750"/>
                </linearGradient>
                <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#ffffff"/><stop offset=".14" stopColor="#eef1f3"/>
                  <stop offset=".33" stopColor="#cbd1d6"/><stop offset=".47" stopColor="#aab1b8"/>
                  <stop offset=".57" stopColor="#c9cfd4"/><stop offset=".72" stopColor="#8b929a"/>
                  <stop offset=".88" stopColor="#5f666e"/><stop offset="1" stopColor="#3c424a"/>
                </linearGradient>
                <linearGradient id="blk" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#5a5f66"/><stop offset=".3" stopColor="#33373c"/>
                  <stop offset=".62" stopColor="#191c20"/><stop offset="1" stopColor="#0a0b0d"/>
                </linearGradient>
                <linearGradient id="boot" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#565b61"/><stop offset=".22" stopColor="#2e3237"/>
                  <stop offset=".6" stopColor="#16181c"/><stop offset="1" stopColor="#0a0b0d"/>
                </linearGradient>
                <radialGradient id="ball" cx=".35" cy=".3" r=".85">
                  <stop offset="0" stopColor="#f4f6f8"/><stop offset=".5" stopColor="#a7aeb5"/><stop offset="1" stopColor="#333840"/>
                </radialGradient>
                {/* blue sweep instead of red */}
                <linearGradient id="igniteG" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#0284C700"/><stop offset=".5" stopColor="#0284C7"/><stop offset="1" stopColor="#0284C700"/>
                </linearGradient>
                <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>
              </defs>

              <ellipse cx="560" cy="430" rx="380" ry="16" fill="#14181f" opacity=".08" filter="url(#soft)"/>

              <g transform="rotate(-13 560 240)">
                {/* RACK */}
                <g id="g-rack">
                  <rect x="150" y="230" width="810" height="13" rx="6.5" fill="url(#alu)"/>
                  <rect x="150" y="231" width="810" height="2.5" rx="1.2" fill="#ffffff" opacity=".55"/>
                  <path d="M418 224 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 L642 234 L418 234 Z" fill="url(#aluEdge)" stroke="#6d747c" strokeWidth="1" strokeLinejoin="round"/>
                  <path d="M418 224 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 l4 -6 l4 6 L642 234 L418 234 Z" fill="none" stroke="#ffffff" strokeWidth=".6" opacity=".4"/>
                </g>

                {/* HOUSING */}
                <g id="g-housing">
                  <path d="M406 214 h248 a16 16 0 0 1 16 16 v8 a16 16 0 0 1 -16 16 h-92 l-14 14 h-46 l-14 -14 h-72 a16 16 0 0 1 -16 -16 v-8 a16 16 0 0 1 16 -16 Z" fill="url(#aluEdge)"/>
                  <ellipse cx="406" cy="234" rx="11" ry="24" fill="#ccd2d8"/>
                  <ellipse cx="670" cy="234" rx="11" ry="22" fill="#6b727a"/>
                  <rect x="410" y="218" width="256" height="4" rx="2" fill="#fff" opacity=".5"/>
                  <text x="512" y="252" fontFamily="monospace" fontSize="8" fill="#aeb6bf" letterSpacing="1" opacity=".8">38380309</text>
                  <circle cx="640" cy="236" r="3" fill="#5b626a"/>
                </g>

                {/* BELT PULLEY */}
                <g id="g-belt">
                  <circle cx="676" cy="236" r="34" fill="url(#aluEdge)"/>
                  <circle cx="676" cy="236" r="34" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                  <circle cx="676" cy="236" r="21" fill="#3a3f46"/>
                  <circle cx="676" cy="236" r="21" fill="none" stroke="#0e1013" strokeWidth="1.5" strokeDasharray="3 3"/>
                  <circle cx="676" cy="236" r="8" fill="#c3cad1"/>
                  <circle cx="676" cy="209" r="3.5" fill="#eef1f3"/><circle cx="703" cy="236" r="3.5" fill="#eef1f3"/>
                  <circle cx="676" cy="263" r="3.5" fill="#eef1f3"/><circle cx="649" cy="236" r="3.5" fill="#eef1f3"/>
                </g>

                {/* PINION — blue sensor bar */}
                <g id="g-pinion">
                  <rect x="618" y="200" width="34" height="26" rx="7" fill="url(#aluEdge)"/>
                  <rect x="627" y="172" width="16" height="32" rx="5" fill="url(#alu)"/>
                  <circle cx="635" cy="170" r="9" fill="url(#aluEdge)"/><circle cx="635" cy="170" r="3.5" fill="#12151a"/>
                  <rect x="618" y="212" width="34" height="6" fill="#0284C7" opacity=".75"/>
                </g>

                {/* MOTOR */}
                <g id="g-motor">
                  <rect x="642" y="150" width="196" height="62" rx="31" fill="url(#chrome)"/>
                  <ellipse cx="838" cy="181" rx="12" ry="31" fill="#c9cfd4"/>
                  <rect x="646" y="156" width="188" height="5" rx="2.5" fill="#ffffff" opacity=".6"/>
                  <rect x="646" y="192" width="188" height="4" rx="2" fill="#ffffff" opacity=".14"/>
                  <rect x="690" y="150" width="4" height="62" fill="#00000018"/><rect x="800" y="150" width="4" height="62" fill="#00000018"/>
                  <path d="M660 150 h-6 a26 26 0 0 0 -26 26 v10 a26 26 0 0 0 26 26 h6 Z" fill="url(#blk)"/>
                  <ellipse cx="642" cy="181" rx="11" ry="31" fill="#1b1e22"/>
                  <rect x="612" y="176" width="22" height="20" rx="4" fill="#2a2d31"/>
                  <rect x="606" y="181" width="10" height="10" rx="2" fill="#3a3f46"/>
                  <path d="M614 192 C 596 214, 588 232, 574 250" fill="none" stroke="#0c0d0f" strokeWidth="4" strokeLinecap="round"/>
                  <path d="M700 210 l-14 22 h40 l-10 -22 Z" fill="url(#aluEdge)"/>
                </g>

                {/* ECU — blue LED bars */}
                <g id="g-ecu">
                  <path d="M486 250 h96 a6 6 0 0 1 6 6 v20 a6 6 0 0 1 -6 6 h-96 a6 6 0 0 1 -6 -6 v-20 a6 6 0 0 1 6 -6 Z" fill="url(#blk)"/>
                  <rect x="482" y="252" width="104" height="5" rx="2.5" fill="#4a4f57"/>
                  <rect x="492" y="264" width="70" height="3" rx="1.5" fill="#0284C7" opacity=".85"/>
                  <rect x="492" y="271" width="46" height="3" rx="1.5" fill="#8b939c"/>
                  <circle cx="576" cy="272" r="4" fill="#2a2d31"/>
                </g>

                {/* BOOT LEFT */}
                <g id="g-bootL">
                  <g fill="url(#boot)">
                    <ellipse cx="322" cy="236" rx="10" ry="19"/><ellipse cx="338" cy="236" rx="10" ry="22"/>
                    <ellipse cx="354" cy="236" rx="10" ry="25"/><ellipse cx="370" cy="236" rx="10" ry="27"/>
                    <ellipse cx="386" cy="236" rx="10" ry="28"/><ellipse cx="402" cy="236" rx="10" ry="27"/>
                  </g>
                  <g fill="none" stroke="#5a5f66" strokeWidth=".8" opacity=".5"><path d="M338 216 v40"/><path d="M370 213 v46"/><path d="M402 213 v46"/></g>
                </g>

                {/* BOOT RIGHT */}
                <g id="g-bootR">
                  <g fill="url(#boot)">
                    <ellipse cx="704" cy="236" rx="10" ry="27"/><ellipse cx="720" cy="236" rx="10" ry="28"/>
                    <ellipse cx="736" cy="236" rx="10" ry="27"/><ellipse cx="752" cy="236" rx="10" ry="25"/>
                    <ellipse cx="768" cy="236" rx="10" ry="22"/><ellipse cx="784" cy="236" rx="10" ry="19"/>
                  </g>
                  <g fill="none" stroke="#5a5f66" strokeWidth=".8" opacity=".5"><path d="M720 213 v46"/><path d="M752 214 v44"/><path d="M784 218 v36"/></g>
                </g>

                {/* BRACKETS */}
                <g id="g-brackets">
                  <g><circle cx="455" cy="266" r="20" fill="url(#aluEdge)"/><circle cx="455" cy="266" r="9" fill="#e9edf0"/><circle cx="455" cy="266" r="9" fill="none" stroke="#5b626a" strokeWidth="2"/></g>
                  <g><circle cx="618" cy="214" r="17" fill="url(#aluEdge)"/><circle cx="618" cy="214" r="7.5" fill="#e9edf0"/><circle cx="618" cy="214" r="7.5" fill="none" stroke="#5b626a" strokeWidth="2"/></g>
                </g>

                {/* ROD LEFT */}
                <g id="g-rodL">
                  <rect x="252" y="231" width="78" height="10" rx="5" fill="url(#alu)"/>
                  <g stroke="#3a3f46" strokeWidth="1" opacity=".55"><path d="M300 231 v10"/><path d="M306 231 v10"/><path d="M312 231 v10"/><path d="M318 231 v10"/></g>
                  <rect x="232" y="228" width="22" height="16" rx="2" fill="url(#aluEdge)"/>
                  <rect x="232" y="233" width="22" height="2" fill="#2a2d31" opacity=".4"/>
                  <rect x="150" y="232" width="86" height="9" rx="4.5" fill="url(#alu)"/>
                  <g transform="translate(150,236)">
                    <path d="M0 -5 l-24 16 l-10 -14 l22 -12 Z" fill="url(#aluEdge)"/>
                    <ellipse cx="-40" cy="26" rx="22" ry="20" fill="url(#aluEdge)"/>
                    <ellipse cx="-40" cy="26" rx="22" ry="20" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                    <ellipse cx="-40" cy="26" rx="12" ry="11" fill="#2c3037"/>
                    <ellipse cx="-40" cy="26" rx="6" ry="5.5" fill="url(#ball)"/>
                  </g>
                </g>

                {/* ROD RIGHT */}
                <g id="g-rodR">
                  <rect x="790" y="231" width="78" height="10" rx="5" fill="url(#alu)"/>
                  <g stroke="#3a3f46" strokeWidth="1" opacity=".55"><path d="M802 231 v10"/><path d="M808 231 v10"/><path d="M814 231 v10"/><path d="M820 231 v10"/></g>
                  <rect x="866" y="228" width="22" height="16" rx="2" fill="url(#aluEdge)"/>
                  <rect x="866" y="233" width="22" height="2" fill="#2a2d31" opacity=".4"/>
                  <rect x="884" y="232" width="86" height="9" rx="4.5" fill="url(#alu)"/>
                  <g transform="translate(970,236)">
                    <path d="M0 -5 l24 16 l10 -14 l-22 -12 Z" fill="url(#aluEdge)"/>
                    <ellipse cx="40" cy="26" rx="22" ry="20" fill="url(#aluEdge)"/>
                    <ellipse cx="40" cy="26" rx="22" ry="20" fill="none" stroke="#5b626a" strokeWidth="1.5"/>
                    <ellipse cx="40" cy="26" rx="12" ry="11" fill="#2c3037"/>
                    <ellipse cx="40" cy="26" rx="6" ry="5.5" fill="url(#ball)"/>
                  </g>
                </g>

                {/* IGNITE SWEEP */}
                <rect id="ignite" x="380" y="140" width="130" height="170" fill="url(#igniteG)" opacity="0"/>
              </g>
            </svg>
          </div>{/* eps-rigwrap */}
          </div>{/* eps-right */}

        </div>{/* eps-body */}

        {/* ── FOOTER ── */}
        <footer>
          <span>Secuencia de montaje</span>
          <button className="eps-replay" onClick={replay}>Repetir</button>
        </footer>
      </div>
    </div>
  );
}
