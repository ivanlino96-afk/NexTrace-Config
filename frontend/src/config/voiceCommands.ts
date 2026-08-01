type AppView = 'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input' | 'workflow';

export interface AppActions {
  navigate: (view: AppView) => void;
  openWizard: () => void;
  openQuickCreate: (mode: 'cell' | 'component') => void;
  openQuickQuery: () => void;
  refreshData: () => void;
}

export interface VoiceIntent {
  id: string;
  patterns: string[];
  action: (actions: AppActions) => void;
  confirmationEs: string;
  confirmationEn: string;
}

export const VOICE_COMMANDS: VoiceIntent[] = [
  {
    id: 'navigate_dashboard',
    patterns: ['dashboard', 'inicio', 'home', 'principal', 'main'],
    action: (a) => a.navigate('dashboard'),
    confirmationEs: 'Entendido, señor. Navegando al dashboard ahora mismo.',
    confirmationEn: 'Understood. Navigating to the dashboard right away.',
  },
  {
    id: 'navigate_audit',
    patterns: ['auditoría', 'auditoria', 'audit', 'auditar', 'comparación', 'comparacion'],
    action: (a) => a.navigate('audit'),
    confirmationEs: 'De inmediato, señor. Abriendo el módulo de auditoría.',
    confirmationEn: 'Right away. Opening the audit module.',
  },
  {
    id: 'navigate_settings',
    patterns: ['configuración', 'configuracion', 'settings', 'ajustes', 'conexión', 'conexion'],
    action: (a) => a.navigate('settings'),
    confirmationEs: 'Por supuesto. Accediendo a configuración.',
    confirmationEn: 'Of course. Accessing the settings panel.',
  },
  {
    id: 'navigate_workflow',
    patterns: ['workflow', 'flujo', 'editor', 'diagrama'],
    action: (a) => a.navigate('workflow'),
    confirmationEs: 'Entendido. Iniciando el editor de workflow.',
    confirmationEn: 'Understood. Launching the workflow editor.',
  },
  {
    id: 'navigate_trace',
    patterns: ['trace', 'analizador', 'analyzer', 'excel', 'importar', 'import', 'roadmap'],
    action: (a) => a.navigate('trace_analyzer'),
    confirmationEs: 'Confirmado. Abriendo el analizador de trace input.',
    confirmationEn: 'Confirmed. Opening the trace input analyzer.',
  },
  {
    id: 'navigate_trace_input',
    patterns: ['trace input', 'documentación', 'documentacion', 'wizard trace', 'documento'],
    action: (a) => a.navigate('trace_input'),
    confirmationEs: 'Procesando. Cargando el wizard de documentación.',
    confirmationEn: 'Processing. Loading the documentation wizard.',
  },
  {
    id: 'open_wizard',
    patterns: ['nueva celda', 'new cell', 'wizard', 'jerarquía', 'jerarquia', 'hierarchy', 'provisioning'],
    action: (a) => a.openWizard(),
    confirmationEs: 'Perfectamente, señor. Iniciando el wizard de jerarquía.',
    confirmationEn: 'Perfect. Initiating the hierarchy provisioning wizard.',
  },
  {
    id: 'open_quick_create_cell',
    patterns: ['creación rápida', 'creacion rapida', 'quick create', 'crear celda', 'create cell'],
    action: (a) => a.openQuickCreate('cell'),
    confirmationEs: 'Abriendo creación rápida de celda. Listo para configurar.',
    confirmationEn: 'Opening quick cell creation. Ready to configure.',
  },
  {
    id: 'open_quick_create_component',
    patterns: ['nuevo componente', 'new component', 'crear componente', 'create component', 'crear assembly', 'new assembly'],
    action: (a) => a.openQuickCreate('component'),
    confirmationEs: 'Entendido. Abriendo creación rápida de componente.',
    confirmationEn: 'Understood. Opening quick component creation.',
  },
  {
    id: 'open_quick_query',
    patterns: ['consulta rápida', 'consulta rapida', 'quick query', 'query', 'consultar estación', 'station query'],
    action: (a) => a.openQuickQuery(),
    confirmationEs: 'Por supuesto. Iniciando la consulta rápida de estaciones.',
    confirmationEn: 'Of course. Initiating the quick station query.',
  },
  {
    id: 'refresh',
    patterns: ['refrescar', 'refresh', 'actualizar', 'reload', 'recargar', 'sincronizar', 'sync'],
    action: (a) => a.refreshData(),
    confirmationEs: 'Sincronizando datos con el servidor SQL. Un momento, señor.',
    confirmationEn: 'Syncing data with the SQL server. One moment.',
  },
];

const ES_WORDS = ['el','la','los','las','de','que','en','un','una','qué','cuántos','cuántas','ir','abrir','nueva','nuevo','mostrar','dame','tiene','hay','cuál','cómo','señor'];

export function detectLang(text: string): 'es' | 'en' {
  const lower = text.toLowerCase();
  return ES_WORDS.some(w => lower.split(/\s+/).includes(w)) ? 'es' : 'en';
}

export function matchIntent(transcript: string): VoiceIntent | null {
  const lower = transcript.toLowerCase().trim();
  for (const intent of VOICE_COMMANDS) {
    if (intent.patterns.some(p => lower.includes(p))) {
      return intent;
    }
  }
  return null;
}
