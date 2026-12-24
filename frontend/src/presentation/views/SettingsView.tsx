import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldAlert, Wifi, Key, Save, Loader2, Server, Database, Sun, Palette,
  Plus, Trash2, ClipboardCheck, Link2, SlidersHorizontal, ArrowLeftRight, Layers, MapPin, Cpu, FlaskConical, BriefcaseBusiness, Search, Power,
  Users, Mail, X, ShieldCheck, Upload, UserPlus, Building2,
  Flame, Coffee, FileText, Code2, Table2, CheckCircle2, Circle, AlertCircle, Sparkles, Activity,
} from 'lucide-react';
import { DbConfig, RecordPullDestination, RecordPullSource, RecordPullGroup, RecordPullGroupJobStatus, RecordPullStation, RecordPullModel, SqlAgentJob, PlantUser } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { useSettingsViewModel } from '../viewmodels/useSettingsViewModel';
import { ToastType } from '../components/Toast';
import { CustomDropdown } from '../components/CustomDropdown';
import UserAccessSection from '../components/UserAccessSection';
import { useDatabase } from '../context/DatabaseContext';
import { useAuth } from '../context/AuthContext';
import CreateRecordPullDestinationWizardModal from '../components/CreateRecordPullDestinationWizardModal';
import LinkSourceWizardModal from '../components/LinkSourceWizardModal';
import CreateRecordPullGroupWizardModal from '../components/CreateRecordPullGroupWizardModal';
import CreateRecordPullStationWizardModal from '../components/CreateRecordPullStationWizardModal';
import CreateRecordPullModelWizardModal from '../components/CreateRecordPullModelWizardModal';
import SpRecordPullTestModal from '../components/SpRecordPullTestModal';
import ManualStationPullWizardModal from '../components/ManualStationPullWizardModal';
import CreateAgentJobModal from '../components/CreateAgentJobModal';
import RecordPullDetailModal, { type FieldDef } from '../components/RecordPullDetailModal';
import RecordPullGroupEditModal from '../components/RecordPullGroupEditModal';
import RecordPullGroupHistoryModal from '../components/RecordPullGroupHistoryModal';
import DangerConfirmModal from '../components/DangerConfirmModal';
import BackendRestartPreparation from '../components/BackendRestartPreparation';
import ServerHealthView from './ServerHealthView';

type SectionId = 'generals' | 'database' | 'server-health' | 'relations' | 'record-pulls' | 'sql-jobs' | 'users' | 'access';


interface DbConnectionSettingsProps {
  dbConfig: DbConfig | null;
  setDbConfig: (config: DbConfig) => void;
  userRole: 'admin' | 'viewer';
  onToast: (msg: string, type: ToastType) => void;
}

export default function DbConnectionSettings({
  dbConfig,
  setDbConfig,
  userRole,
  onToast
}: DbConnectionSettingsProps) {
  const { nexteerMode, toggleNexteerMode } = useDatabase();
  const [activeSection, setActiveSection] = React.useState<SectionId>('generals');

  const [relations, setRelations] = React.useState<Record<string, string>>({});
  const [newGlobalDb, setNewGlobalDb] = React.useState('');
  const [loadingRelations, setLoadingRelations] = React.useState(false);

  const [pullDestinations, setPullDestinations] = React.useState<RecordPullDestination[]>([]);
  const [loadingDestinations, setLoadingDestinations] = React.useState(false);
  const [showDestinationWizard, setShowDestinationWizard] = React.useState(false);
  const [showAllDestinations, setShowAllDestinations] = React.useState(false);

  const [pullSources, setPullSources] = React.useState<RecordPullSource[]>([]);
  const [loadingSources, setLoadingSources] = React.useState(false);
  const [showLinkWizard, setShowLinkWizard] = React.useState(false);
  const [showAllSources, setShowAllSources] = React.useState(false);

  const [pullGroups, setPullGroups] = React.useState<RecordPullGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = React.useState(false);
  const [showGroupWizard, setShowGroupWizard] = React.useState(false);
  const [showAllGroups, setShowAllGroups] = React.useState(false);

  const [pullStations, setPullStations] = React.useState<RecordPullStation[]>([]);
  const [loadingStations, setLoadingStations] = React.useState(false);
  const [showStationWizard, setShowStationWizard] = React.useState(false);
  const [showAllStations, setShowAllStations] = React.useState(false);
  const [stationSearchQuery, setStationSearchQuery] = React.useState('');
  const [showSpTestModal, setShowSpTestModal] = React.useState(false);
  const [showManualPullWizard, setShowManualPullWizard] = React.useState(false);
  const [showAgentJobModal, setShowAgentJobModal] = React.useState(false);

  const [pullModels, setPullModels] = React.useState<RecordPullModel[]>([]);
  const [loadingModels, setLoadingModels] = React.useState(false);
  const [showModelWizard, setShowModelWizard] = React.useState(false);
  const [showAllModels, setShowAllModels] = React.useState(false);

  const [selectedPullDetail, setSelectedPullDetail] = React.useState<{
    title: string;
    subtitle?: string;
    fields: FieldDef[];
    group?: RecordPullGroup;
    station?: RecordPullStation;
  } | null>(null);
  const [editingGroup, setEditingGroup] = React.useState<RecordPullGroup | null>(null);
  const [historyGroup, setHistoryGroup] = React.useState<RecordPullGroup | null>(null);
  const [deletingPullGroup, setDeletingPullGroup] = React.useState<RecordPullGroup | null>(null);
  const [deletingPullStation, setDeletingPullStation] = React.useState<RecordPullStation | null>(null);

  const [agentJobs, setAgentJobs] = React.useState<SqlAgentJob[]>([]);
  const [loadingJobs, setLoadingJobs] = React.useState(false);
  const [groupJobStatus, setGroupJobStatus] = React.useState<Record<string, RecordPullGroupJobStatus>>({});
  const [jobSearch, setJobSearch] = React.useState('');
  const [togglingJobName, setTogglingJobName] = React.useState<string | null>(null);
  const [confirmJob, setConfirmJob] = React.useState<{ job: SqlAgentJob; nextEnabled: boolean } | null>(null);

  const [plantUsers, setPlantUsers] = React.useState<PlantUser[]>([]);
  const [loadingUsers, setLoadingUsers] = React.useState(false);
  const [showCreateUser, setShowCreateUser] = React.useState(false);

  const [showCreateDbModal, setShowCreateDbModal] = React.useState(false);

  React.useEffect(() => {
    const fetchRelations = async () => {
      try {
        setLoadingRelations(true);
        const res = await ApiService.getDbRelations();
        setRelations(res);
      } catch (err: any) {
        console.error('Error loading relations:', err);
      } finally {
        setLoadingRelations(false);
      }
    };
    fetchRelations();
  }, []);

  React.useEffect(() => {
    const fetchDestinations = async () => {
      try {
        setLoadingDestinations(true);
        const res = await ApiService.getRecordPullDestinations();
        setPullDestinations([...res].sort((a, b) => b.ID - a.ID));
      } catch (err: any) {
        onToast(err.message ?? 'Error loading Record Pull Destinations', 'error');
      } finally {
        setLoadingDestinations(false);
      }
    };
    fetchDestinations();
  }, []);

  const reloadDestinations = React.useCallback(async () => {
    try {
      setLoadingDestinations(true);
      const res = await ApiService.getRecordPullDestinations();
      setPullDestinations([...res].sort((a, b) => b.ID - a.ID));
    } catch (err: any) {
      onToast(err.message ?? 'Error loading Record Pull Destinations', 'error');
    } finally {
      setLoadingDestinations(false);
    }
  }, []);

  React.useEffect(() => {
    const fetchSources = async () => {
      try {
        setLoadingSources(true);
        const res = await ApiService.getRecordPullSources();
        setPullSources([...res].sort((a, b) => b.ID - a.ID));
      } catch (err: any) {
        onToast(err.message ?? 'Error loading Record Pull Sources', 'error');
      } finally {
        setLoadingSources(false);
      }
    };
    fetchSources();
  }, []);

  const reloadGroups = React.useCallback(async () => {
    try {
      setLoadingGroups(true);
      const res = await ApiService.getRecordPullGroups();
      setPullGroups([...res].sort((a, b) => b.ID - a.ID));
    } catch (err: any) {
      onToast(err.message ?? 'Error loading Record Pull Groups', 'error');
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  React.useEffect(() => { reloadGroups(); }, []);

  const reloadGroupJobStatus = React.useCallback(async () => {
    try {
      const res = await ApiService.getRecordPullGroupsJobStatus();
      setGroupJobStatus(res);
    } catch (err: any) {
      console.error('Error loading Record Pull Groups job status:', err);
    }
  }, []);

  React.useEffect(() => { reloadGroupJobStatus(); }, []);

  const reloadStations = React.useCallback(async () => {
    try {
      setLoadingStations(true);
      const res = await ApiService.getRecordPullStations();
      setPullStations([...res].sort((a, b) => b.ID - a.ID));
    } catch (err: any) {
      onToast(err.message ?? 'Error loading Record Pull Stations', 'error');
    } finally {
      setLoadingStations(false);
    }
  }, []);

  React.useEffect(() => { reloadStations(); }, []);

  const reloadModels = React.useCallback(async () => {
    try {
      setLoadingModels(true);
      const res = await ApiService.getRecordPullModels();
      setPullModels([...res].sort((a, b) => b.ID - a.ID));
    } catch (err: any) {
      onToast(err.message ?? 'Error loading Record Pull Models', 'error');
    } finally {
      setLoadingModels(false);
    }
  }, []);

  React.useEffect(() => { reloadModels(); }, []);

  const reloadJobs = React.useCallback(async () => {
    try {
      setLoadingJobs(true);
      const res = await ApiService.getAgentJobs();
      setAgentJobs([...res].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err: any) {
      onToast(err.message ?? 'Error loading SQL Agent Jobs', 'error');
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  React.useEffect(() => {
    if (activeSection === 'sql-jobs') reloadJobs();
  }, [activeSection]);

  const reloadUsers = React.useCallback(async () => {
    try {
      setLoadingUsers(true);
      const res = await ApiService.getUsers();
      setPlantUsers(res);
    } catch (err: any) {
      onToast(err.message ?? 'Error loading users', 'error');
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  React.useEffect(() => {
    if (activeSection === 'users') reloadUsers();
  }, [activeSection]);

  const handleConfirmToggle = async () => {
    if (!confirmJob) return;
    const { job, nextEnabled } = confirmJob;
    setConfirmJob(null);
    setTogglingJobName(job.name);
    try {
      await ApiService.toggleAgentJob(job.name, nextEnabled);
      setAgentJobs(prev =>
        prev.map(j => j.name === job.name ? { ...j, enabled: nextEnabled } : j)
      );
      setGroupJobStatus((prev: Record<string, RecordPullGroupJobStatus>) => {
        const next: Record<string, RecordPullGroupJobStatus> = { ...prev };
        for (const gid of Object.keys(next)) {
          if (next[gid].job_name === job.name) next[gid] = { ...next[gid], enabled: nextEnabled };
        }
        return next;
      });
      onToast(`Job "${job.name}" ${nextEnabled ? 'enabled' : 'disabled'} successfully`, 'success');
    } catch (err: any) {
      onToast(err.message ?? 'Error changing job status', 'error');
    } finally {
      setTogglingJobName(null);
    }
  };

  const handleAddRelation = async () => {
    if (!newGlobalDb) {
      onToast('Please select both databases to create a relationship mapping.', 'error');
      return;
    }
    const updated = { ...relations, [newGlobalDb]: 'NexTrace_CD6' };
    try {
      setLoadingRelations(true);
      await ApiService.saveDbRelations(updated);
      setRelations(updated);
      onToast(`Relation added: ${newGlobalDb} ↔ NexTrace_CD6`, 'success');
      setNewGlobalDb('');
    } catch (err: any) {
      onToast(err.message || 'Failed to save mapping', 'error');
    } finally {
      setLoadingRelations(false);
    }
  };

  const handleDeleteRelation = async (keyToDelete: string) => {
    const updated = { ...relations };
    delete updated[keyToDelete];
    try {
      setLoadingRelations(true);
      await ApiService.saveDbRelations(updated);
      setRelations(updated);
      onToast('Relation mapping deleted.', 'success');
    } catch (err: any) {
      onToast(err.message || 'Failed to delete mapping', 'error');
    } finally {
      setLoadingRelations(false);
    }
  };

  function buildSourceFields(src: RecordPullSource): FieldDef[] {
    return [
      { label: 'ID',                 value: src.ID,                  type: 'id'      },
      { label: 'Server',             value: src.Server,              type: 'text'    },
      { label: 'Database',           value: src.Database,            type: 'text'    },
      { label: 'Schema',             value: src.Schema,              type: 'text'    },
      { label: 'Table',              value: src.Table,               type: 'text'    },
      { label: 'Username',           value: src.Username,            type: 'text'    },
      { label: 'Is Status',          value: src.IsStatus,            type: 'boolean' },
      { label: 'Is Name Data',       value: src.IsNameData,          type: 'boolean' },
      { label: 'Name Data Columns',  value: src.NumNameDataColumns,  type: 'text'    },
      { label: 'External',           value: src.External,            type: 'boolean' },
    ];
  }

  function buildGroupFields(grp: RecordPullGroup): FieldDef[] {
    const src = pullSources.find(s => s.ID === grp.SourceID);
    const dst = pullDestinations.find(d => d.ID === grp.DestinationID);
    return [
      { label: 'ID',                  value: grp.ID,             type: 'id'        },
      { label: 'Description',         value: grp.Description,    type: 'text'      },
      { label: 'Data Functions',      value: grp.DataFunctions,  type: 'text'      },
      { label: 'Records to pull',     value: grp.NumRecsPull,    type: 'text'      },
      { label: 'Source',              value: src ? `${src.Database} (${src.Schema}.${src.Table})` : `Source ${grp.SourceID}`,           type: 'badge'     },
      { label: 'Destination',         value: dst ? `${dst.Database} (${dst.Schema}.${dst.Table})` : `Destination ${grp.DestinationID}`, type: 'badge'     },
      { label: 'Enabled',             value: grp.Enabled,        type: 'boolean'   },
      { label: 'Frequency (sec)',     value: grp.FreqSec,        type: 'text'      },
      { label: 'Use model',           value: grp.useModel,       type: 'boolean'   },
      { label: 'Last Rec ID',         value: grp.LastRecID,      type: 'text'      },
      { label: 'Last run',            value: grp.LastRunTime,    type: 'timestamp' },
    ];
  }

  function buildStationFields(st: RecordPullStation): FieldDef[] {
    return [
      { label: 'ID',              value: st.ID,                   type: 'id'      },
      { label: 'Station ID',      value: st.StationID,            type: 'text'    },
      { label: 'Group ID',        value: st.RecordPullGroupsID,   type: 'badge'   },
      { label: 'Enabled',         value: st.Enabled,              type: 'boolean' },
    ];
  }

  const filteredPullStations = React.useMemo(() => {
    const q = stationSearchQuery.trim().toLowerCase();
    if (!q) return pullStations;
    return pullStations.filter(st => {
      const grp = pullGroups.find(g => g.ID === st.RecordPullGroupsID);
      return (
        st.StationID.toLowerCase().includes(q) ||
        (grp?.Description ?? '').toLowerCase().includes(q) ||
        String(st.RecordPullGroupsID).includes(q)
      );
    });
  }, [pullStations, pullGroups, stationSearchQuery]);

  function buildModelFields(mdl: RecordPullModel): FieldDef[] {
    return [
      { label: 'ID',              value: mdl.ID,            type: 'id'    },
      { label: 'Model',           value: mdl.Model,         type: 'text'  },
      { label: 'Destination ID',  value: mdl.DestinationID, type: 'badge' },
    ];
  }

  const {
    tempConfig,
    testing,
    handleConfigChange,
    handleSaveConfig,
    handleTestConnection
  } = useSettingsViewModel({ dbConfig, setDbConfig, showToast: onToast });

  const parsedDatabases = (tempConfig.availableDatabases || '')
    .split(',')
    .map(db => db.trim())
    .filter(Boolean);

  const isLocked = userRole === 'viewer';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) {
      onToast('Access Denied: You must switch your role to Admin (DBA) to save credentials.', 'error');
      return;
    }
    handleSaveConfig();
  };

  const SECTIONS: { id: SectionId; label: string; icon: React.ReactNode }[] = [
    { id: 'generals',     label: 'Generals',     icon: <SlidersHorizontal className="w-5 h-5" /> },
    { id: 'database',     label: 'Database',     icon: <Server className="w-5 h-5" /> },
    { id: 'server-health', label: 'Rendimiento', icon: <Activity className="w-5 h-5" /> },
    { id: 'relations',    label: 'Relations',    icon: <ArrowLeftRight className="w-5 h-5" /> },
    { id: 'record-pulls', label: 'Record Pulls', icon: <Link2 className="w-5 h-5" /> },
    { id: 'sql-jobs',     label: 'SQL Jobs',     icon: <BriefcaseBusiness className="w-5 h-5" /> },
    { id: 'users',        label: 'Users',        icon: <Users className="w-5 h-5" /> },
    { id: 'access',       label: 'User Access',  icon: <ShieldCheck className="w-5 h-5" /> },
  ];

  const sectionTitles: Record<SectionId, string> = {
    generals:      'General Settings',
    database:      'Database Connection',
    'server-health': 'Rendimiento de SQL Server',
    relations:     'Relation Mappings',
    'record-pulls':'Record Pull Sources',
    'sql-jobs':    'SQL Agent Jobs',
    users:         'Users by Plant',
    access:        'User Access',
  };

  return (
    <>
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* ── Section tab bar ── */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 md:px-12 py-3 flex items-center gap-2 flex-wrap shrink-0">
          {SECTIONS.map(section => (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSection(section.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                activeSection === section.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5">{section.icon}</span>
              {section.label}
            </button>
          ))}
        </div>

        {/* ── Main scrollable content ── */}
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-6 md:p-12 overflow-y-auto custom-scrollbar transition-colors">
          <div className={`${activeSection === 'server-health' ? 'max-w-6xl' : 'max-w-2xl'} mx-auto space-y-6`}>

            {/* Header */}
            <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
              <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 mb-1">
                {sectionTitles[activeSection]}
              </h1>
              {activeSection !== 'server-health' && (
                <p className="text-slate-400 dark:text-slate-500 text-xs font-bold uppercase tracking-wider">
                  Industrial PyODBC Configuration Panel • [{dbConfig?.database || 'NexTrace_CD6'}]
                </p>
              )}
            </div>

            <AnimatePresence mode="wait">

              {/* ── GENERALS ── */}
              {activeSection === 'generals' && (
                <motion.div
                  key="generals"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  {/* Nexteer Mode */}
                  <div className="bg-white border border-slate-200 rounded-3xl p-5 flex items-center justify-between shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                        nexteerMode
                          ? 'bg-red-50 border-red-100/50 text-red-600'
                          : 'bg-slate-50 border-slate-100/50 text-slate-500'
                      }`}>
                        {nexteerMode ? <Palette className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                      </div>
                      <div>
                        <span className="font-extrabold text-[13px] block mb-0.5 text-slate-800">
                          Color Mode
                        </span>
                        <span className="text-slate-400 text-xs font-semibold leading-relaxed">
                          Nexteer Mode applies the Nexteer Automotive brand color scheme (red accents) across the application.
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200/60 text-[11px] font-bold shrink-0">
                      <button
                        type="button"
                        onClick={() => nexteerMode && toggleNexteerMode()}
                        className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer select-none ${
                          !nexteerMode
                            ? 'bg-white text-slate-900 shadow-sm border border-slate-200/40'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                        <span>Light</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => !nexteerMode && toggleNexteerMode()}
                        className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer select-none ${
                          nexteerMode
                            ? 'text-white shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                        style={nexteerMode ? { backgroundColor: '#DC0202', borderColor: '#AA0202' } : {}
                        }
                        // eslint-disable-next-line no-constant-condition
                        aria-pressed={nexteerMode}
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Nexteer</span>
                      </button>
                    </div>
                  </div>
                  {!isLocked && <BackendRestartPreparation />}
                </motion.div>
              )}

              {/* ── DATABASE ── */}
              {activeSection === 'database' && (
                <motion.div
                  key="database"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  {/* Role warning */}
                  {isLocked ? (
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-3xl p-5 flex items-start gap-4 text-xs text-amber-800 dark:text-amber-300 leading-relaxed shadow-xs">
                      <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-extrabold text-[13px] block mb-1 text-amber-900 dark:text-amber-200">
                          🔒 Process Engineer Read-Only Restriction
                        </span>
                        You are currently logged in with <span className="font-bold underline">Process Engineer</span> privileges.
                        Under industrial compliance guidelines, you can view connection paths and trigger connection integrity checks,
                        but editing database hostnames or usernames requires switching to the <span className="font-bold">Admin (DBA)</span> role via the top header or dashboard.
                      </div>
                    </div>
                  ) : (
                    <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/30 rounded-3xl p-5 flex items-start gap-4 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed shadow-xs">
                      <Key className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-extrabold text-[13px] block mb-1 text-emerald-900 dark:text-emerald-200">
                          🔑 Administrator Configuration Mode Active
                        </span>
                        Full read/write permissions authorized. Altering connection strings will update the active PyODBC drivers on all linked plant machinery in real-time.
                        Please execute a "Test Connection" check before saving.
                      </div>
                    </div>
                  )}

                  {/* Connection form */}
                  <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
                      <Server className="w-5 h-5 text-sky-600" />
                      <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                        SQL Server pyodbc Connection parameters
                      </h2>
                    </div>

                    {/* Simulation toggle */}
                    <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex items-center justify-between gap-4 shadow-xs">
                      <div className="flex items-start gap-3">
                        <Database className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold text-[13px] block mb-0.5 text-slate-800 dark:text-slate-100">
                            Simulate Database (Simulation Mode)
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 text-xs font-semibold leading-relaxed">
                            Enable this checkbox to simulate successful connections and work with the local SQLite database for quick interface testing.
                          </span>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={tempConfig.isSimulation}
                          onChange={(e) => handleConfigChange({ isSimulation: e.target.checked })}
                          disabled={isLocked}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                      {/* Host */}
                      <div className="md:col-span-2 flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                          Server Host / Server SQL
                        </label>
                        <input
                          type="text"
                          value={tempConfig.host}
                          onChange={(e) => handleConfigChange({ host: e.target.value })}
                          disabled={isLocked}
                          className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                          placeholder="e.g. nxtrace-sql-prod.intranet.local"
                        />
                      </div>

                      {/* Database selector */}
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                          Database Name (Active)
                        </label>
                        <CustomDropdown
                          options={(tempConfig.availableDatabases || 'NexTrace_CD6')
                            .split(',')
                            .map(db => db.trim())
                            .filter(Boolean)
                            .map(db => ({ value: db, label: db, sublabel: `Project DB: ${db}` }))
                          }
                          selectedValue={tempConfig.database}
                          onSelect={(val) => handleConfigChange({ database: val })}
                          placeholder="-- Choose Active DB --"
                          searchPlaceholder="Search databases..."
                          icon={<Database className="w-4 h-4 text-indigo-500" />}
                          className="w-full"
                          triggerClassName="!py-3 !px-4 !bg-slate-50 dark:!bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-100"
                        />
                      </div>

                      {/* Driver */}
                      <div className="md:col-span-2 flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                          Connection Driver
                        </label>
                        <select
                          value={tempConfig.driver}
                          onChange={(e) => handleConfigChange({ driver: e.target.value })}
                          disabled={isLocked}
                          className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all cursor-pointer"
                        >
                          <option value="ODBC Driver 17 for SQL Server">ODBC Driver 17 for SQL Server</option>
                          <option value="ODBC Driver 18 for SQL Server">ODBC Driver 18 for SQL Server</option>
                          <option value="SQL Server Native Client 11.0">SQL Server Native Client 11.0</option>
                        </select>
                      </div>

                      {/* Username */}
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                          User Credentials (UID)
                        </label>
                        <input
                          type="text"
                          value={tempConfig.user}
                          onChange={(e) => handleConfigChange({ user: e.target.value })}
                          disabled={isLocked}
                          className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                          placeholder="nxtrace_app_user"
                        />
                      </div>

                      {/* Password */}
                      <div className="md:col-span-2 flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                          Password / Secure Token (PWD)
                        </label>
                        <input
                          type="password"
                          value={tempConfig.pass}
                          onChange={(e) => handleConfigChange({ pass: e.target.value })}
                          disabled={isLocked}
                          className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                          placeholder="••••••••••••••••"
                        />
                      </div>
                    </div>

                    <div className="h-px bg-slate-100 dark:bg-slate-800 my-4" />

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                      <div className="flex items-center gap-3.5">
                        <button
                          type="button"
                          onClick={handleTestConnection}
                          disabled={testing}
                          className="bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-3 rounded-xl transition-all shadow-md flex items-center gap-2 shrink-0 active:scale-95"
                        >
                          {testing ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                              Testing & Discovering...
                            </>
                          ) : (
                            <>
                              <Wifi className="w-3.5 h-3.5 text-sky-400 animate-pulse" />
                              Test Connection & Auto-Discover
                            </>
                          )}
                        </button>

                        {tempConfig.status === 'connected' && (
                          <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-xs animate-fade-in">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active Handshake Verified
                          </div>
                        )}
                        {tempConfig.status === 'disconnected' && (
                          <div className="flex items-center gap-1.5 text-rose-500 font-bold text-xs animate-fade-in">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                            Network Offline / Error
                          </div>
                        )}
                        {tempConfig.status === 'testing' && (
                          <div className="text-slate-400 font-medium text-xs">
                            Ready to test ODBC socket
                          </div>
                        )}
                      </div>

                      {!isLocked && (
                        <button
                          type="submit"
                          className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-6 py-3 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 active:scale-95"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Save Connection Config
                        </button>
                      )}
                    </div>
                  </form>

                  {/* ── Provisioning Card ── */}
                  {!isLocked && (
                    <div className="bg-linear-to-br from-slate-900 to-slate-800 dark:from-slate-950 dark:to-slate-900 border border-slate-700/60 rounded-3xl p-6 shadow-xs">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                            <Sparkles className="w-4 h-4 text-sky-400" />
                          </div>
                          <div>
                            <span className="font-extrabold text-[13px] block mb-0.5 text-slate-100">
                              Database Provisioning
                            </span>
                            <span className="text-slate-400 text-xs font-semibold leading-relaxed">
                              Creates a complete new NexTrace database with tables, indexes, stored procedures and functions from the master script.
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowCreateDbModal(true)}
                          className="bg-sky-600 hover:bg-sky-500 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Database className="w-3.5 h-3.5" />
                          Create Database
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {activeSection === 'server-health' && (
                <motion.div
                  key="server-health"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                >
                  <ServerHealthView key={JSON.stringify([dbConfig?.host, dbConfig?.port, dbConfig?.database, dbConfig?.user, dbConfig?.isSimulation])} />
                </motion.div>
              )}

              {/* ── RELATIONS ── */}
              {activeSection === 'relations' && (
                <motion.div
                  key="relations"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
                      <ClipboardCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                        Database Relation Mappings (Global Audit)
                      </h2>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Establish relations between NexTrace hierarchy databases and their sister global traceability databases.
                      Once mapped, the <strong>Audit</strong> tab will compare unique StationIDs from both databases to monitor configuration discrepancies.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/40">
                      <div className="md:col-span-2 flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                          NexTrace Database (Locked)
                        </label>
                        <input
                          type="text"
                          value="NexTrace_CD6"
                          disabled
                          className="w-full py-2.5 px-3.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800/80 rounded-xl text-slate-500 dark:text-slate-400 font-extrabold text-xs cursor-not-allowed"
                        />
                      </div>

                      <div className="hidden md:flex justify-center items-center pb-3 text-slate-400 font-black">↔</div>

                      <div className="md:col-span-2 flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                          Global Sister Database
                        </label>
                        <CustomDropdown
                          options={parsedDatabases
                            .filter(db => !db.toLowerCase().includes('nextrace'))
                            .map(db => ({ value: db, label: db, sublabel: 'Sister traceability database' }))
                          }
                          selectedValue={newGlobalDb}
                          onSelect={(val) => setNewGlobalDb(val)}
                          placeholder="-- Select Sister DB --"
                          searchPlaceholder="Search database..."
                          icon={<Database className="w-3.5 h-3.5 text-indigo-500" />}
                          className="w-full"
                          triggerClassName="!py-2.5 !px-3.5 !bg-white dark:!bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-100 animate-none"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleAddRelation}
                        disabled={loadingRelations}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Link</span>
                      </button>
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                        Configured mappings registry
                      </h3>

                      {Object.keys(relations).length > 0 ? (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/60 border border-slate-150 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/60">
                          {Object.entries(relations).map(([sister, nextrace]) => (
                            <div key={sister} className="flex items-center justify-between p-4 hover:bg-slate-50/50 dark:hover:bg-slate-850/20 transition-colors">
                              <div className="flex items-center gap-3.5">
                                <span className="text-xs font-bold text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-3 py-1 rounded-full border border-sky-100 dark:border-sky-900/40">
                                  {nextrace}
                                </span>
                                <span className="text-xs text-slate-400 font-bold font-mono">↔</span>
                                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1 rounded-full border border-indigo-100 dark:border-indigo-900/40">
                                  {sister}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteRelation(sister)}
                                disabled={loadingRelations}
                                className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 p-2 rounded-xl transition-all cursor-pointer active:scale-90"
                                title="Delete relation mapping"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                          No relationship mappings registered. Setup a NexTrace database link to enable the comparison engine.
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ── RECORD PULLS ── */}
              {activeSection === 'record-pulls' && (
                <motion.div
                  key="record-pulls"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  {/* ── Record Pull Destinations ── */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Record Pull Destinations
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDestinationWizard(true)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Link destination
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Destination tables where NexTrace writes extracted records. Each destination is referenced from a <strong>Record Pull Group</strong> or <strong>Record Pull Model</strong> via <code className="text-sky-600 dark:text-sky-400 text-[10px] font-mono">DestinationID</code>.
                    </p>

                    {loadingDestinations ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading configured destinations…
                      </div>
                    ) : pullDestinations.length > 0 ? (
                      <>
                        <div className="space-y-2.5">
                          {(showAllDestinations ? pullDestinations : pullDestinations.slice(0, 3)).map(dst => (
                            <div
                              key={dst.ID}
                              className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] gap-4"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                                  <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {dst.Database}
                                    <span className="ml-2 font-mono text-[10px] text-slate-400">
                                      {dst.Schema}.{dst.Table}
                                    </span>
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5 font-mono truncate">
                                    {dst.Server}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[10px] font-bold text-slate-400 bg-slate-50 dark:bg-slate-700/40 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 shrink-0 font-mono">
                                ID {dst.ID}
                              </span>
                            </div>
                          ))}
                        </div>
                        {pullDestinations.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setShowAllDestinations(v => !v)}
                            className="w-full text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 py-2 transition-colors cursor-pointer"
                          >
                            {showAllDestinations ? 'Show less' : `Show all (${pullDestinations.length})`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        No destinations configured. Use <strong>Link destination</strong> to add the first one.
                      </div>
                    )}
                  </div>

                  {/* ── Record Pull Sources ── */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <Link2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Record Pull Sources
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowLinkWizard(true)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Link database
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      External data sources NexTrace pulls records from. Each source points to a table on a remote server and defines the <strong>NAME / Data</strong> column structure for ingestion.
                    </p>

                    {loadingSources ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading configured sources…
                      </div>
                    ) : pullSources.length > 0 ? (
                      <>
                        <div className="space-y-2.5">
                          {(showAllSources ? pullSources : pullSources.slice(0, 3)).map(src => (
                            <div
                              key={src.ID}
                              onClick={() => setSelectedPullDetail({ title: `${src.Database} · ${src.Schema}.${src.Table}`, subtitle: 'Record Pull Source', fields: buildSourceFields(src) })}
                              className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.09),0_6px_16px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-200 gap-4 cursor-pointer"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                                  <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {src.Database}
                                    <span className="ml-2 font-mono text-[10px] text-slate-400">
                                      {src.Schema}.{src.Table}
                                    </span>
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5 truncate">
                                    {src.Server}
                                    {src.Username && <span className="ml-2 text-slate-300">· {src.Username}</span>}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {src.NumNameDataColumns != null && src.NumNameDataColumns > 0 && (
                                  <span className="text-[10px] font-bold text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 rounded-full border border-sky-100 dark:border-sky-900/40">
                                    {src.NumNameDataColumns} NAME cols
                                  </span>
                                )}
                                <span
                                  className="text-[10px] font-bold px-2.5 py-1 rounded-full border"
                                  style={src.IsStatus
                                    ? { color: '#059669', backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                                    : { color: '#94A3B8', backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }}
                                >
                                  {src.IsStatus ? 'Active' : 'Inactive'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                        {pullSources.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setShowAllSources(v => !v)}
                            className="w-full text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 py-2 transition-colors cursor-pointer"
                          >
                            {showAllSources ? 'Show less' : `Show all (${pullSources.length})`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        No data sources configured. Use <strong>Link database</strong> to add the first source.
                      </div>
                    )}
                  </div>

                  {/* ── Record Pull Groups ── */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Record Pull Groups
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAgentJobModal(true)}
                          className="bg-black hover:bg-neutral-900 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <BriefcaseBusiness className="w-4 h-4" />
                          Create SQL Job
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowGroupWizard(true)}
                          className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Add group
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Extraction groups that define which functions, how many records, and how often data is pulled from a configured source.
                    </p>

                    {loadingGroups ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading configured groups…
                      </div>
                    ) : pullGroups.length > 0 ? (
                      <>
                        <div className="space-y-2.5">
                          {(showAllGroups ? pullGroups : pullGroups.slice(0, 3)).map(grp => (
                            <div
                              key={grp.ID}
                              onClick={() => setSelectedPullDetail({ title: grp.Description, subtitle: 'Record Pull Group', fields: buildGroupFields(grp), group: grp })}
                              className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.09),0_6px_16px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-200 gap-4 cursor-pointer"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-center shrink-0">
                                  <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {grp.Description}
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5 font-mono truncate">
                                    DataFunctions: {grp.DataFunctions}
                                    <span className="ml-2">· {grp.NumRecsPull} recs</span>
                                    <span className="ml-2">· every {grp.FreqSec}s</span>
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-bold text-slate-500 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                                  SRC {grp.SourceID}
                                </span>
                                <span
                                  className="text-[10px] font-bold px-2.5 py-1 rounded-full border flex items-center gap-1"
                                  style={groupJobStatus[String(grp.ID)]
                                    ? (groupJobStatus[String(grp.ID)].enabled
                                      ? { color: '#0369A1', backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }
                                      : { color: '#B45309', backgroundColor: '#FFFBEB', borderColor: '#FDE68A' })
                                    : { color: '#94A3B8', backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }}
                                  title={groupJobStatus[String(grp.ID)]?.job_name ?? 'No SQL Agent job created for this group'}
                                >
                                  <BriefcaseBusiness className="w-3 h-3" />
                                  {groupJobStatus[String(grp.ID)]
                                    ? (groupJobStatus[String(grp.ID)].enabled ? 'Job Active' : 'Job Inactive')
                                    : 'No Job'}
                                </span>
                                <span
                                  className="text-[10px] font-bold px-2.5 py-1 rounded-full border"
                                  style={grp.Enabled
                                    ? { color: '#059669', backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                                    : { color: '#94A3B8', backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }}
                                >
                                  {grp.Enabled ? 'Active' : 'Inactive'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                        {pullGroups.length > 3 && (
                          <button
                            type="button"
                            onClick={() => setShowAllGroups(v => !v)}
                            className="w-full text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 py-2 transition-colors cursor-pointer"
                          >
                            {showAllGroups ? 'Show less' : `Show all (${pullGroups.length})`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        No groups configured. Use <strong>Add group</strong> to create the first one.
                      </div>
                    )}
                  </div>

                  {/* ── Record Pull Stations ── */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Record Pull Stations
                        </h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowSpTestModal(true)}
                          className="bg-black hover:bg-neutral-900 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <FlaskConical className="w-4 h-4" />
                          Test SP
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowManualPullWizard(true)}
                          className="bg-sky-600 hover:bg-sky-700 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <Layers className="w-4 h-4" />
                          Pull Manual
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowStationWizard(true)}
                          disabled={pullGroups.length === 0}
                          className="bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Plus className="w-4 h-4" />
                          Add station
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Stations linked to a Record Pull Group. They determine which StationIDs participate in the record extraction defined by the group.
                    </p>

                    {pullStations.length > 0 && (
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={stationSearchQuery}
                          onChange={(e) => setStationSearchQuery(e.target.value)}
                          placeholder="Search by Station ID or group…"
                          className="w-full pl-10 pr-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400 transition-all"
                        />
                      </div>
                    )}

                    {loadingStations ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading configured stations…
                      </div>
                    ) : filteredPullStations.length > 0 ? (
                      <>
                        <div className="space-y-2.5">
                          {(showAllStations ? filteredPullStations : filteredPullStations.slice(0, 5)).map(st => {
                            const grp = pullGroups.find(g => g.ID === st.RecordPullGroupsID);
                            return (
                              <div
                                key={st.ID}
                                onClick={() => setSelectedPullDetail({ title: st.StationID, subtitle: grp ? `Record Pull Station · ${grp.Description}` : 'Record Pull Station', fields: buildStationFields(st), station: st })}
                                className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.09),0_6px_16px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-200 gap-4 cursor-pointer"
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                                    <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono truncate">
                                      {st.StationID}
                                    </p>
                                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5 truncate">
                                      {grp ? grp.Description : `Group ID ${st.RecordPullGroupsID}`}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-bold text-slate-500 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                                    GRP {st.RecordPullGroupsID}
                                  </span>
                                  <span
                                    className="text-[10px] font-bold px-2.5 py-1 rounded-full border"
                                    style={st.Enabled === true
                                      ? { color: '#059669', backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }
                                      : st.Enabled === false
                                        ? { color: '#94A3B8', backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }
                                        : { color: '#78716C', backgroundColor: '#FAFAF9', borderColor: '#E7E5E4' }
                                    }
                                  >
                                    {st.Enabled === true ? 'Active' : st.Enabled === false ? 'Inactive' : 'NULL'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {filteredPullStations.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setShowAllStations(v => !v)}
                            className="w-full text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 py-2 transition-colors cursor-pointer"
                          >
                            {showAllStations ? 'Show less' : `Show all (${filteredPullStations.length})`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        {stationSearchQuery.trim()
                          ? <>No stations match "<strong>{stationSearchQuery}</strong>".</>
                          : <>No stations registered. Use <strong>Add station</strong> to link the first one.</>}
                      </div>
                    )}
                  </div>
                  {/* ── Record Pull Models ── */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Record Pull Models
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowModelWizard(true)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add model
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Models or model subsets to load in the record extraction. Each entry defines a model identifier and its associated destination.
                    </p>

                    {loadingModels ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading configured models…
                      </div>
                    ) : pullModels.length > 0 ? (
                      <>
                        <div className="space-y-2.5">
                          {(showAllModels ? pullModels : pullModels.slice(0, 5)).map(mdl => (
                            <div
                              key={mdl.ID}
                              onClick={() => setSelectedPullDetail({ title: mdl.Model, subtitle: 'Record Pull Model', fields: buildModelFields(mdl) })}
                              className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.09),0_6px_16px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-200 gap-4 cursor-pointer"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                                  <Cpu className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono truncate">
                                    {mdl.Model}
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                                    ID {mdl.ID}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 shrink-0">
                                DST {mdl.DestinationID ?? 'NULL'}
                              </span>
                            </div>
                          ))}
                        </div>
                        {pullModels.length > 5 && (
                          <button
                            type="button"
                            onClick={() => setShowAllModels(v => !v)}
                            className="w-full text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 py-2 transition-colors cursor-pointer"
                          >
                            {showAllModels ? 'Show less' : `Show all (${pullModels.length})`}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        No models registered. Use <strong>Add model</strong> to configure the first one.
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* ── SQL JOBS ── */}
              {activeSection === 'sql-jobs' && (
                <motion.div
                  key="sql-jobs"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <BriefcaseBusiness className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          SQL Server Agent Jobs
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAgentJobModal(true)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Create SQL Job
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      SQL Server Agent jobs registered in <span className="font-mono font-bold text-slate-700 dark:text-slate-300">msdb.dbo.sysjobs</span>.
                      Use the toggle to enable or disable each job directly on the server.
                    </p>

                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        value={jobSearch}
                        onChange={e => setJobSearch(e.target.value)}
                        placeholder="Search by job name..."
                        className="w-full pl-9 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 transition-all"
                      />
                    </div>

                    {loadingJobs ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-4">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading SQL Agent Jobs…
                      </div>
                    ) : (() => {
                      const filtered = agentJobs.filter(j =>
                        j.name.toLowerCase().includes(jobSearch.toLowerCase())
                      );
                      return filtered.length > 0 ? (
                        <div className="space-y-2.5">
                          {filtered.map(job => (
                            <div
                              key={job.job_id}
                              className="flex items-center justify-between p-4 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/30 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.05),0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.25),0_4px_12px_rgba(0,0,0,0.18)] hover:-translate-y-0.5 transition-all duration-200 gap-4"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shrink-0">
                                  <BriefcaseBusiness className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {job.name}
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5 truncate">
                                    {job.description || <span className="italic">No description</span>}
                                    <span className="ml-2 font-mono">· {job.date_modified}</span>
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className="text-[10px] font-bold px-2.5 py-1 rounded-full border"
                                  style={job.enabled
                                    ? nexteerMode
                                      ? { color: '#64748B', backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }
                                      : { color: '#0284C7', backgroundColor: '#E0F2FE', borderColor: '#BAE6FD' }
                                    : { color: '#94A3B8', backgroundColor: '#F1F5F9', borderColor: '#E2E8F0' }}
                                >
                                  {job.enabled ? 'Enabled' : 'Disabled'}
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={job.enabled}
                                  onClick={() => setConfirmJob({ job, nextEnabled: !job.enabled })}
                                  disabled={togglingJobName === job.name}
                                  className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                  style={{ backgroundColor: job.enabled ? (nexteerMode ? '#DC0202' : '#06B6D4') : '#CBD5E1' }}
                                >
                                  {togglingJobName === job.name ? (
                                    <span className="absolute inset-0 flex items-center justify-center">
                                      <Loader2 className="w-3 h-3 animate-spin text-white" />
                                    </span>
                                  ) : (
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                        job.enabled ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  )}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                          {jobSearch
                            ? `No jobs found matching "${jobSearch}".`
                            : 'No SQL Agent Jobs registered in msdb. Use Create SQL Job to add the first one.'}
                        </div>
                      );
                    })()}
                  </div>
                </motion.div>
              )}

              {/* ── USUARIOS ── */}
              {activeSection === 'users' && (
                <motion.div
                  key="users"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                      <div className="flex items-center gap-2">
                        <Users className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                          Users by Plant
                        </h2>
                        <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                          {plantUsers.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCreateUser(true)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Create User
                      </button>
                    </div>

                    {loadingUsers ? (
                      <div className="flex items-center justify-center py-10">
                        <Loader2 className="w-5 h-5 text-sky-500 animate-spin" />
                      </div>
                    ) : plantUsers.length === 0 ? (
                      <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                        No users registered. Use "Create User" to add the first one.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {plantUsers.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center gap-4 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            {u.photo_base64 ? (
                              <img
                                src={u.photo_base64}
                                alt={u.full_name}
                                className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                                <Users className="w-4 h-4 text-sky-500" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">{u.full_name}</p>
                              <div className="flex items-center gap-3 mt-0.5">
                                <span className="text-[11px] text-slate-400 truncate">{u.email}</span>
                                <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/20 px-2 py-0.5 rounded-full shrink-0">{u.position}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full">
                                <Building2 className="w-3 h-3" />
                                {u.plant}
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await ApiService.deleteUser(u.id);
                                    setPlantUsers(prev => prev.filter(x => x.id !== u.id));
                                    onToast('User deleted', 'success');
                                  } catch (err: any) {
                                    onToast(err.message ?? 'Error deleting', 'error');
                                  }
                                }}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {activeSection === 'access' && (
                <motion.div
                  key="access"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.18 }}
                >
                  <UserAccessSection onToast={onToast} />
                </motion.div>
              )}

            </AnimatePresence>
          </div>
        </div>


      </div>

      <AnimatePresence>
        {showCreateUser && (
          <CreateUserModal
            onClose={() => setShowCreateUser(false)}
            onSuccess={(user) => {
              setPlantUsers(prev => [...prev, user]);
              setShowCreateUser(false);
              onToast(`User "${user.full_name}" created successfully`, 'success');
            }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDestinationWizard && (
          <CreateRecordPullDestinationWizardModal
            onClose={() => setShowDestinationWizard(false)}
            onSuccess={() => { setShowDestinationWizard(false); reloadDestinations(); }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showLinkWizard && (
          <LinkSourceWizardModal
            onClose={() => setShowLinkWizard(false)}
            onSuccess={src => setPullSources(prev => [...prev, src])}
            onToast={onToast}
            defaultServer={tempConfig.host}
            defaultUser={tempConfig.user}
            defaultPassword={tempConfig.pass}
            defaultDriver={tempConfig.driver}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showGroupWizard && (
          <CreateRecordPullGroupWizardModal
            pullSources={pullSources}
            pullDestinations={pullDestinations}
            onClose={() => setShowGroupWizard(false)}
            onSuccess={() => { setShowGroupWizard(false); reloadGroups(); }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showStationWizard && (
          <CreateRecordPullStationWizardModal
            pullGroups={pullGroups}
            onClose={() => setShowStationWizard(false)}
            onSuccess={() => { setShowStationWizard(false); reloadStations(); }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSpTestModal && (
          <SpRecordPullTestModal onClose={() => setShowSpTestModal(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showManualPullWizard && (
          <ManualStationPullWizardModal onClose={() => setShowManualPullWizard(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAgentJobModal && (
          <CreateAgentJobModal
            pullGroups={pullGroups}
            onClose={() => { setShowAgentJobModal(false); reloadGroupJobStatus(); }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showModelWizard && (
          <CreateRecordPullModelWizardModal
            onClose={() => setShowModelWizard(false)}
            onSuccess={() => { setShowModelWizard(false); reloadModels(); }}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmJob && (
          <ToggleConfirmPopup
            job={confirmJob.job}
            nextEnabled={confirmJob.nextEnabled}
            onConfirm={handleConfirmToggle}
            onCancel={() => setConfirmJob(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCreateDbModal && (
          <CreateDatabaseModal
            onClose={() => setShowCreateDbModal(false)}
            onToast={onToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedPullDetail && (
          <RecordPullDetailModal
            isOpen={true}
            onClose={() => setSelectedPullDetail(null)}
            title={selectedPullDetail.title}
            subtitle={selectedPullDetail.subtitle}
            fields={selectedPullDetail.fields}
            onEdit={selectedPullDetail.group ? () => {
              const grp = selectedPullDetail.group!;
              setSelectedPullDetail(null);
              setEditingGroup(grp);
            } : undefined}
            onViewHistory={selectedPullDetail.group ? () => {
              const grp = selectedPullDetail.group!;
              setSelectedPullDetail(null);
              setHistoryGroup(grp);
            } : undefined}
            onDelete={selectedPullDetail.group
              ? () => { const grp = selectedPullDetail.group!; setSelectedPullDetail(null); setDeletingPullGroup(grp); }
              : selectedPullDetail.station
                ? () => { const st = selectedPullDetail.station!; setSelectedPullDetail(null); setDeletingPullStation(st); }
                : undefined}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deletingPullGroup && (
          <DangerConfirmModal
            isOpen={true}
            title="Delete Record Pull Group"
            itemLabel={deletingPullGroup.Description}
            consequence="This will permanently remove the group configuration. Groups with linked stations cannot be deleted."
            onClose={() => setDeletingPullGroup(null)}
            onConfirm={async () => {
              await ApiService.deleteRecordPullGroup(deletingPullGroup.ID);
              setPullGroups(prev => prev.filter(g => g.ID !== deletingPullGroup.ID));
              onToast('Group deleted', 'success');
              setDeletingPullGroup(null);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deletingPullStation && (
          <DangerConfirmModal
            isOpen={true}
            title="Delete Record Pull Station"
            itemLabel={deletingPullStation.StationID}
            consequence="This will permanently remove the station from record extraction."
            onClose={() => setDeletingPullStation(null)}
            onConfirm={async () => {
              await ApiService.deleteRecordPullStation(deletingPullStation.ID);
              setPullStations(prev => prev.filter(s => s.ID !== deletingPullStation.ID));
              onToast('Station deleted', 'success');
              setDeletingPullStation(null);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editingGroup && (
          <RecordPullGroupEditModal
            group={editingGroup}
            onClose={() => setEditingGroup(null)}
            onToast={onToast}
            onSaved={reloadGroups}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {historyGroup && (
          <RecordPullGroupHistoryModal
            group={historyGroup}
            onClose={() => setHistoryGroup(null)}
            onToast={onToast}
          />
        )}
      </AnimatePresence>
    </>
  );
}

interface CreateUserModalProps {
  onClose: () => void;
  onSuccess: (user: PlantUser) => void;
  onToast: (msg: string, type: ToastType) => void;
}

function CreateUserModal({ onClose, onSuccess, onToast }: CreateUserModalProps) {
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [position, setPosition] = React.useState('');
  const [plant, setPlant] = React.useState('');
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setPhotoPreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !position.trim() || !plant.trim()) {
      onToast('All fields are required', 'error');
      return;
    }
    try {
      setSaving(true);
      const user = await ApiService.createUser({
        full_name: fullName.trim(),
        email: email.trim(),
        position: position.trim(),
        plant: plant.trim(),
        photo_base64: photoPreview ?? null,
      });
      onSuccess(user);
    } catch (err: any) {
      onToast(err.message ?? 'Error creating user', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-7 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center">
              <UserPlus className="w-5 h-5 text-sky-600" />
            </div>
            <div>
              <h2 className="text-[15px] font-black tracking-tight text-slate-900 dark:text-slate-100">Create User</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">Add a new user to the plant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-7 py-6 space-y-4">
          {/* Photo */}
          <div className="flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden cursor-pointer hover:border-sky-400 transition-colors shrink-0 bg-slate-50 dark:bg-slate-800"
              onClick={() => fileInputRef.current?.click()}
            >
              {photoPreview ? (
                <img src={photoPreview} alt="preview" className="w-full h-full object-cover" />
              ) : (
                <Upload className="w-5 h-5 text-slate-300" />
              )}
            </div>
            <div>
              <p className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">Profile photo</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] text-sky-600 hover:underline cursor-pointer mt-0.5"
              >
                Upload from device
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhoto}
              />
            </div>
          </div>

          {/* Fields */}
          {[
            { label: 'Full name', value: fullName, setter: setFullName, placeholder: 'e.g. Juan García López', type: 'text' },
            { label: 'Email', value: email, setter: setEmail, placeholder: 'user@nexteer.com', type: 'email' },
            { label: 'Position', value: position, setter: setPosition, placeholder: 'e.g. Shift Lead, Maintenance...', type: 'text' },
            { label: 'Plant', value: plant, setter: setPlant, placeholder: 'e.g. Juárez Plant 61', type: 'text' },
          ].map(({ label, value, setter, placeholder, type }) => (
            <div key={label}>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 block mb-1.5">
                {label}
              </label>
              <input
                type={type}
                value={value}
                onChange={e => setter(e.target.value)}
                placeholder={placeholder}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 transition-colors"
              />
            </div>
          ))}

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
              Create
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

interface ToggleConfirmPopupProps {
  job: SqlAgentJob;
  nextEnabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ToggleConfirmPopup({ job, nextEnabled, onConfirm, onCancel }: ToggleConfirmPopupProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onCancel()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-sm p-6 space-y-4"
        onClick={e => e.stopPropagation()}
      >
        <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
          nextEnabled
            ? 'bg-emerald-50 dark:bg-emerald-950/30'
            : 'bg-rose-50 dark:bg-rose-950/30'
        }`}>
          <Power className={`w-5 h-5 ${nextEnabled ? 'text-emerald-500' : 'text-rose-500'}`} />
        </div>

        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
            {nextEnabled ? 'Enable job' : 'Disable job'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Are you sure you want to <strong>{nextEnabled ? 'enable' : 'disable'}</strong> job{' '}
            <span className="font-mono font-bold text-slate-700 dark:text-slate-300">"{job.name}"</span>?{' '}
            This will run <span className="font-mono">msdb.dbo.sp_update_job</span> on SQL Server.
          </p>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 text-white rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer ${
              nextEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            Confirm
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── CreateDatabaseModal ────────────────────────────────────────────────────────

interface CreateDatabaseModalProps {
  onClose: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

type DbPhase = 'form' | 'running' | 'done';

interface DbProgressEvent {
  step: string;
  msg: string;
  progress: number;
  error?: boolean;
  done?: boolean;
}

const DB_STEPS: { key: string; label: string; icon: React.ReactNode }[] = [
  { key: 'init',     label: 'Warming up engines',        icon: <Flame className="w-4 h-4" /> },
  { key: 'reading',  label: 'Reading SQL script',        icon: <FileText className="w-4 h-4" /> },
  { key: 'replacing',label: 'Generating scripts',        icon: <Code2 className="w-4 h-4" /> },
  { key: 'parsed',   label: 'Scripts ready',             icon: <Code2 className="w-4 h-4" /> },
  { key: 'db',       label: 'Creating database',         icon: <Database className="w-4 h-4" /> },
  { key: 'table',    label: 'Creating tables',           icon: <Table2 className="w-4 h-4" /> },
  { key: 'index',    label: 'Creating indexes',          icon: <Search className="w-4 h-4" /> },
  { key: 'coffee',   label: 'Coffee break',              icon: <Coffee className="w-4 h-4" /> },
  { key: 'sp',       label: 'Creating stored procedures',icon: <Code2 className="w-4 h-4" /> },
  { key: 'fn',       label: 'Creating functions',        icon: <Cpu className="w-4 h-4" /> },
  { key: 'other',    label: 'Running configuration',     icon: <Server className="w-4 h-4" /> },
  { key: 'done',     label: 'Confirmation',              icon: <CheckCircle2 className="w-4 h-4" /> },
];

function CreateDatabaseModal({ onClose, onToast }: CreateDatabaseModalProps) {
  const { getAccessToken } = useAuth();
  const [dbName, setDbName] = React.useState('');
  const [phase, setPhase] = React.useState<DbPhase>('form');
  const [progress, setProgress] = React.useState(0);
  const [activeStepKey, setActiveStepKey] = React.useState('');
  const [activeMsg, setActiveMsg] = React.useState('');
  const [visitedKeys, setVisitedKeys] = React.useState<string[]>([]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  const handleCreate = async () => {
    const name = dbName.trim();
    if (!name) return;
    setPhase('running');
    setProgress(0);
    setVisitedKeys([]);
    setErrorMsg(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await getAccessToken();
      const response = await fetch('/api/v1/config/create-database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ db_name: name }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        setErrorMsg(err.detail ?? `HTTP ${response.status}`);
        setPhase('done');
        return;
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const ev: DbProgressEvent = JSON.parse(line.slice(6));
            setProgress(ev.progress);
            setActiveStepKey(ev.step);
            setActiveMsg(ev.msg);
            setVisitedKeys(prev =>
              prev.includes(ev.step) ? prev : [...prev, ev.step]
            );
            if (ev.error) {
              setErrorMsg(ev.msg);
              setPhase('done');
              return;
            }
            if (ev.done) {
              setPhase('done');
              return;
            }
          } catch { /* skip malformed */ }
        }
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setErrorMsg(e.message ?? 'Unknown error');
        setPhase('done');
      }
    }
  };

  const handleClose = () => {
    abortRef.current?.abort();
    onClose();
  };

  const isCoffeeActive = activeStepKey === 'coffee';
  const isSuccess = phase === 'done' && !errorMsg;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && phase !== 'running' && handleClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Progress bar */}
        <div className="h-1 bg-slate-100 dark:bg-slate-800 w-full overflow-hidden">
          <motion.div
            className="h-full bg-sky-500"
            animate={{ width: `${progress}%` }}
            transition={{ ease: 'easeOut', duration: 0.4 }}
          />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-6 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-sky-900/20 border border-sky-100 dark:border-sky-800/40 flex items-center justify-center">
              <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h2 className="text-[15px] font-black tracking-tight text-slate-900 dark:text-slate-100">
                New Database
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5 font-semibold">
                {phase === 'form' && 'Provisioning from master script'}
                {phase === 'running' && (isCoffeeActive ? 'Taking a break...' : activeMsg || 'Running...')}
                {phase === 'done' && (isSuccess ? `"${dbName}" ready` : 'Error during provisioning')}
              </p>
            </div>
          </div>
          {phase !== 'running' && (
            <button
              type="button"
              onClick={handleClose}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <AnimatePresence mode="wait">

          {/* ── FORM ── */}
          {phase === 'form' && (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="px-7 py-6 space-y-5"
            >
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-4 flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold leading-relaxed">
                  This process runs the full NexTrace master script against the configured SQL server. Make sure you have an active connection before continuing.
                </p>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 block mb-1.5">
                  Database name
                </label>
                <input
                  type="text"
                  value={dbName}
                  onChange={e => setDbName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && dbName.trim() && handleCreate()}
                  placeholder="e.g. NexTrace_Plant_MTY"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs font-semibold font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 transition-colors"
                  autoFocus
                />
                <p className="text-[10px] text-slate-400 mt-1.5 font-semibold">
                  Will replace <span className="font-mono text-slate-600 dark:text-slate-400">NexTrace_CD6</span> throughout the master script.
                </p>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!dbName.trim()}
                  onClick={handleCreate}
                  className="flex-1 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Start creation
                </button>
              </div>
            </motion.div>
          )}

          {/* ── RUNNING ── */}
          {phase === 'running' && (
            <motion.div
              key="running"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="px-7 py-6"
            >
              {/* Coffee break special */}
              <AnimatePresence>
                {isCoffeeActive && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="text-center py-4 mb-5"
                  >
                    <div className="text-5xl mb-3">☕</div>
                    <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Coffee break</p>
                    <p className="text-[11px] text-slate-400 mt-1 font-semibold">The server is working hard...</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Steps list */}
              <div className="space-y-1.5">
                {DB_STEPS.map(s => {
                  const isVisited = visitedKeys.includes(s.key);
                  const isCurrent = s.key === activeStepKey;
                  if (!isVisited && !isCurrent) return null;

                  return (
                    <motion.div
                      key={s.key}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                        isCurrent
                          ? 'bg-sky-50 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-800/40'
                          : 'bg-slate-50/60 dark:bg-slate-800/30'
                      }`}
                    >
                      <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'bg-sky-500 text-white'
                          : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {isCurrent
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : <CheckCircle2 className="w-3.5 h-3.5" />
                        }
                      </div>
                      <span className={`text-xs font-bold ${
                        isCurrent
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {s.label}
                      </span>
                      {isCurrent && (
                        <span className="ml-auto text-[10px] font-bold text-sky-500 tabular-nums">
                          {progress}%
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </div>

              <p className="text-[10px] text-slate-400 font-semibold text-center mt-4">
                This process can take several minutes. Do not close this window.
              </p>
            </motion.div>
          )}

          {/* ── DONE ── */}
          {phase === 'done' && (
            <motion.div
              key="done"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="px-7 py-8 flex flex-col items-center text-center gap-4"
            >
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 22, delay: 0.1 }}
                className={`w-16 h-16 rounded-2xl flex items-center justify-center ${
                  isSuccess
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40'
                    : 'bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/40'
                }`}
              >
                {isSuccess
                  ? <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                  : <AlertCircle className="w-8 h-8 text-rose-500" />
                }
              </motion.div>

              <div>
                <h3 className="text-[15px] font-black text-slate-900 dark:text-slate-100 mb-1">
                  {isSuccess ? 'Database created' : 'Error in process'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold leading-relaxed max-w-xs">
                  {isSuccess
                    ? `"${dbName}" was provisioned successfully on the SQL Server.`
                    : errorMsg
                  }
                </p>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className={`px-8 py-2.5 text-xs font-bold rounded-full transition-all active:scale-95 shadow-md cursor-pointer text-white mt-2 ${
                  isSuccess ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#0B192C] hover:bg-slate-800'
                }`}
              >
                {isSuccess ? 'Great, close' : 'Close'}
              </button>
            </motion.div>
          )}

        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
