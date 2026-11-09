import React, { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle,
  AlertCircle,
  Loader2,
  Play,
  Database,
  Sparkles,
  Layers,
  ChevronDown,
  Check,
  X,
  Plus,
  Upload,
  Download,
  RotateCw,
  Search,
  Info,
  AlertTriangle,
  Cpu,
  ArrowRight,
  Settings,
  FolderPlus,
  FileText,
  ChevronUp,
  BarChart3,
} from 'lucide-react';
import { LineCell, LineGroup, AssemblyDef, LineOperation, NHCPlant } from '../../domain/entities';
import { useDatabase } from '../context/DatabaseContext';
import { validateExcelSchema, validateCsvSchema, SchemaValidationResult } from '../../data/helpers/excelHelper';
import SqlPreviewEditor from '../components/SqlPreviewEditor';
import TabSelector from '../components/TabSelector';
import CreateProjectModal, { NHCProject, Finding, FindingStatus, FindingSeverity, FindingCategory } from '../components/CreateProjectModal';
import ProjectCard, { PROJECT_GRID_COLS } from '../components/ProjectCard';
import ProjectDetailModal from '../components/ProjectDetailModal';

interface ParsedStation {
  opNumber: number;
  opSuffix?: string;
  stationId: string;
  stationName: string;
  parentAssembly: string;
  isAsmOP_or_FTC: number;
  componentsList: string[];
  groupKey: string;
  traceabilityFields?: { index: number; description: string }[];
  mappingError?: string;
  parentAssemblyWarning?: string;
  goodStatuses?: { code: number; description: string }[];
  rejectStatuses?: { code: number; description: string }[];
}

const getOpDetails = (str: string): { baseOp: number; suffix: string } => {
  const match = str.match(/(\d+)\s*([A-Za-z]?)/);
  if (match) {
    return {
      baseOp: Number(match[1]),
      suffix: match[2].toUpperCase()
    };
  }
  return { baseOp: 1600, suffix: '' };
};

interface TraceInputAnalizerProps {
  cells: LineCell[];
  groups: LineGroup[];
  assemblies: AssemblyDef[];
  operations: LineOperation[];
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  refreshData: () => Promise<void>;
  onAddCell: (name: string) => Promise<number>;
  onAddAssembly: (def: Omit<AssemblyDef, 'id'>) => Promise<string>;
  onAddGroup: (def: Omit<LineGroup, 'id'>) => Promise<number>;
  onAddOperation: (def: Omit<LineOperation, 'ID'>) => Promise<void>;
  dbName?: string;
}

export default function TraceInputAnalizer({
  cells: propsCells,
  groups: propsGroups,
  assemblies: propsAssemblies,
  operations: propsOperations,
  onToast,
  refreshData: propsRefreshData,
  onAddCell,
  onAddAssembly,
  onAddGroup,
  onAddOperation,
  dbName
}: TraceInputAnalizerProps) {
  const context = useDatabase();
  const cells = context?.cells || propsCells;
  const groups = context?.groups || propsGroups;
  const assemblies = context?.assemblies || propsAssemblies;
  const operations = context?.operations || propsOperations;
  const refreshData = context?.refreshData || propsRefreshData;
  const targetDb = context?.targetDb || dbName || 'NexTrace_CD6';

  const PROJECTS_KEY = 'nhc_roadmap_projects';
  const [projects, setProjects] = useState<NHCProject[]>(() => {
    try {
      const stored = localStorage.getItem(PROJECTS_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored) as NHCProject[];
      return parsed.map(p => {
        let phases = p.phases ?? { phase1: 0, phase2: 0, phase3: p.coveragePercent, phase4: 0, phase5: 0 };
        if (!('phase5' in phases)) phases = { ...phases, phase5: 0 };
        // Migrate old format where phase4 held the auto value instead of phase3
        if (phases.phase3 === 0 && phases.phase4 === p.coveragePercent) {
          phases = { ...phases, phase3: phases.phase4, phase4: 0 };
        }
        // Apply auto-set: phase3 >= 10% means previous steps are done
        if (phases.phase3 >= 10) {
          phases = { ...phases, phase1: 100, phase2: 100 };
        }
        const implementationPercent = Math.round(
          (phases.phase1 + phases.phase2 + phases.phase3 + phases.phase4 + phases.phase5) / 5
        );
        return { ...p, phases, implementationPercent };
      });
    } catch { return []; }
  });
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<NHCProject | null>(null);

  const handleSaveProject = (p: NHCProject) => {
    const next = [p, ...projects];
    setProjects(next);
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
  };

  const handleDeleteProject = (id: string) => {
    const next = projects.filter(p => p.id !== id);
    setProjects(next);
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
  };

  const handleUpdateProject = (updated: NHCProject) => {
    const next = projects.map(p => p.id === updated.id ? updated : p);
    setProjects(next);
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
  };

  const PLANTS_KEY = 'nhc_roadmap_plants';
  const [plants, setPlants] = useState<NHCPlant[]>(() => {
    try {
      const stored = localStorage.getItem(PLANTS_KEY);
      if (!stored) {
        // Migrate old area labels to empty plants (name only, no description/machines)
        const oldLabels = localStorage.getItem('nhc_area_labels');
        if (oldLabels) {
          const labels: string[] = JSON.parse(oldLabels);
          return labels.map(name => ({
            id: crypto.randomUUID(),
            name,
            description: '',
            totalMachines: 0,
            createdAt: new Date().toISOString(),
          }));
        }
        return [];
      }
      return JSON.parse(stored) as NHCPlant[];
    } catch { return []; }
  });
  const [createPlantOpen, setCreatePlantOpen] = useState(false);
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);

  const handleCreatePlant = (plant: NHCPlant) => {
    const next = [...plants, plant];
    setPlants(next);
    localStorage.setItem(PLANTS_KEY, JSON.stringify(next));
  };

  const handleDeletePlant = (id: string) => {
    const next = plants.filter(p => p.id !== id);
    setPlants(next);
    localStorage.setItem(PLANTS_KEY, JSON.stringify(next));
    if (selectedPlantId === id) setSelectedPlantId(null);
  };

  const handleUpdatePlant = (updated: NHCPlant) => {
    const next = plants.map(p => p.id === updated.id ? updated : p);
    setPlants(next);
    localStorage.setItem(PLANTS_KEY, JSON.stringify(next));
  };

  const LABELS_KEY = 'nhc_area_labels';
  const [areaLabels, setAreaLabels] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(LABELS_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch { return []; }
  });
  const [showLabelInput, setShowLabelInput] = useState(false);
  const [newLabelValue, setNewLabelValue] = useState('');

  const handleAddLabel = () => {
    const v = newLabelValue.trim();
    if (!v || areaLabels.includes(v)) return;
    const next = [...areaLabels, v];
    setAreaLabels(next);
    localStorage.setItem(LABELS_KEY, JSON.stringify(next));
    setNewLabelValue('');
    setShowLabelInput(false);
  };

  const handleDeleteLabel = (label: string) => {
    const next = areaLabels.filter(l => l !== label);
    setAreaLabels(next);
    localStorage.setItem(LABELS_KEY, JSON.stringify(next));
  };

  const plantStats = useMemo(() => {
    const map: Record<string, { count: number; totalImpl: number; totalCoverage: number; roadmapMachines: number; configuredMachines: number }> = {};
    projects.forEach(p => {
      const key = p.plant?.trim() || '';
      if (!key) return;
      if (!map[key]) map[key] = { count: 0, totalImpl: 0, totalCoverage: 0, roadmapMachines: 0, configuredMachines: 0 };
      map[key].count++;
      map[key].totalImpl += p.implementationPercent ?? 0;
      map[key].totalCoverage += p.coveragePercent;
      map[key].roadmapMachines += p.totalMachines;
      map[key].configuredMachines += Math.round((p.phases?.phase3 ?? 0) / 100 * p.totalMachines);
    });
    return map;
  }, [projects]);

  const labelStats = useMemo(() => {
    const map: Record<string, { count: number; totalImpl: number; totalMachines: number; configuredMachines: number; completed: number }> = {};
    projects.forEach(p => {
      const key = p.area?.trim() || '';
      if (!key) return;
      if (!map[key]) map[key] = { count: 0, totalImpl: 0, totalMachines: 0, configuredMachines: 0, completed: 0 };
      map[key].count++;
      map[key].totalImpl += p.implementationPercent ?? 0;
      map[key].totalMachines += p.totalMachines;
      map[key].configuredMachines += Math.round((p.phases?.phase3 ?? 0) / 100 * p.totalMachines);
      if ((p.implementationPercent ?? 0) === 100) map[key].completed++;
    });
    return map;
  }, [projects]);

  const [selectedStationIds, setSelectedStationIds] = useState<string[]>([]);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchCellId, setBatchCellId] = useState<number | ''>('');
  
  // 2-Step Batch Wizard States
  const [batchStep, setBatchStep] = useState<1 | 2>(1);
  const [batchCustomOps, setBatchCustomOps] = useState<Record<string, number>>({});
  const [batchCustomOpGroups, setBatchCustomOpGroups] = useState<Record<string, number>>({});
  const [batchCustomStationNames, setBatchCustomStationNames] = useState<Record<string, string>>({});
  const [batchGroupAsm, setBatchGroupAsm] = useState<Record<number, string>>({});
  const [batchGroupDesc, setBatchGroupDesc] = useState<Record<number, string>>({});
  const [batchGroupIsAsm, setBatchGroupIsAsm] = useState<Record<number, number>>({});
  const [batchGroupForceUtt, setBatchGroupForceUtt] = useState<Record<number, number>>({});
  const [batchGroupForceEmpty, setBatchGroupForceEmpty] = useState<Record<number, number>>({});
  const [batchManualOverrideOps, setBatchManualOverrideOps] = useState<Set<string>>(new Set());
  const [batchOpComplexFtq, setBatchOpComplexFtq] = useState<Record<string, number>>({});
  const [batchOpDoNotMove, setBatchOpDoNotMove] = useState<Record<string, number>>({});
  const [resolvedGroupIds, setResolvedGroupIds] = useState<Record<number, number>>({});
  
  const [schemaValidation, setSchemaValidation] = useState<SchemaValidationResult | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [parsingStep, setParsingStep] = useState<string>('');
  const [parsedStations, setParsedStations] = useState<ParsedStation[]>([]);
  const [selectedParsedStation, setSelectedParsedStation] = useState<ParsedStation | null>(null);
  const [selectedCellId, setSelectedCellId] = useState<number | ''>('');
  
  // Modal Editing and Configuration States
  const [modalOpen, setModalOpen] = useState(false);
  const [activeStation, setActiveStation] = useState<ParsedStation | null>(null);
  const [modalStep, setModalStep] = useState<1 | 2>(1);
  const [resolvedGroupId, setResolvedGroupId] = useState<number | null>(null);
  
  // Modal Form States
  const [modalCellId, setModalCellId] = useState<number | ''>('');
  const [groupMode, setGroupMode] = useState<'new' | 'existing'>('new');
  const [selectedGroupId, setSelectedGroupId] = useState<number | ''>('');
  
  // Group Form Fields
  const [grpDesc, setGrpDesc] = useState('');
  const [grpIsAsm, setGrpIsAsm] = useState(0);
  const [grpForceUtt, setGrpForceUtt] = useState(0);
  const [grpForceEmpty, setGrpForceEmpty] = useState(0);
  const [grpPlcPass, setGrpPlcPass] = useState('9999');
  const [grpOpNumber, setGrpOpNumber] = useState<number | ''>('');

  // Component Form States
  const [componentMode, setComponentMode] = useState<'select' | 'create'>('select');
  const [selectedAsmName, setSelectedAsmName] = useState('');
  
  // New Component Fields
  const [newAsmName, setNewAsmName] = useState('');
  const [newAsmDesc, setNewAsmDesc] = useState('');
  const [newAsmParent, setNewAsmParent] = useState('');
  const [newAsmMainSerial, setNewAsmMainSerial] = useState(0); // 0 or 1
  const [newAsmSerialLength, setNewAsmSerialLength] = useState<string>('');
  
  // Operation Form Fields
  const [opStationId, setOpStationId] = useState('');
  const [opStationName, setOpStationName] = useState('');
  const [opDoNotMove, setOpDoNotMove] = useState(0);
  const [opComplexFtq, setOpComplexFtq] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Copy paste DLP bypass states
  const [pastedText, setPastedText] = useState('');
  const [showPasteArea, setShowPasteArea] = useState(false);
  const handleToggleSelectStation = (stationId: string) => {
    setSelectedStationIds(prev => 
      prev.includes(stationId)
        ? prev.filter(id => id !== stationId)
        : [...prev, stationId]
    );
  };

  const handleToggleSelectAll = (filteredList: ParsedStation[]) => {
    const filteredPending = filteredList.filter(item => {
      const exists = operations.some(op => op.StationID.trim().toUpperCase() === item.stationId.trim().toUpperCase());
      return !exists;
    });
    const filteredPendingIds = filteredPending.map(x => x.stationId);
    const allSelected = filteredPendingIds.every(id => selectedStationIds.includes(id));
    
    if (allSelected) {
      setSelectedStationIds(prev => prev.filter(id => !filteredPendingIds.includes(id)));
    } else {
      setSelectedStationIds(prev => {
        const combined = [...prev, ...filteredPendingIds];
        return Array.from(new Set(combined));
      });
    }
  };

  const updateBatchCellAndSuggestOps = (cellId: number | '') => {
    setBatchCellId(cellId);
    setBatchStep(1);
    setResolvedGroupIds({});
    
    if (cellId !== '') {
      const cellGroups = groups.filter(g => g.id_CELL === Number(cellId));
      let cellMaxOp = 1000;
      if (cellGroups.length > 0) {
        cellMaxOp = Math.max(...cellGroups.map(g => g.OP));
      }
      
      const selectedStations = parsedStations.filter(s => selectedStationIds.includes(s.stationId));

      const initialCustomOps: Record<string, number> = {};
      const initialCustomStationNames: Record<string, string> = {};
      const initialGroupAsm: Record<number, string> = {};
      const initialGroupDesc: Record<number, string> = {};
      const initialGroupIsAsm: Record<number, number> = {};
      const initialGroupForceUtt: Record<number, number> = {};
      const initialGroupForceEmpty: Record<number, number> = {};
      const initialOpComplexFtq: Record<string, number> = {};
      const initialOpDoNotMove: Record<string, number> = {};

      selectedStations.forEach((s, stIdx) => {
        const suggestedOp = cellMaxOp + 5 + stIdx * 5;
        initialCustomOps[s.stationId] = suggestedOp;
        initialOpComplexFtq[s.stationId] = 0;
        initialOpDoNotMove[s.stationId] = 0;
        initialCustomStationNames[s.stationId] = s.stationName;
        const cleanAsmName = s.parentAssembly || 'T_BUSH';
        const defaultAsmName = assemblies.some(a => a.Name === cleanAsmName)
          ? cleanAsmName
          : (assemblies[0]?.Name || 'T_BUSH');
        initialGroupAsm[suggestedOp] = defaultAsmName;
        initialGroupDesc[suggestedOp] = s.stationName;
        initialGroupIsAsm[suggestedOp] = 1;
        initialGroupForceUtt[suggestedOp] = 0;
        initialGroupForceEmpty[suggestedOp] = 0;
      });
      
      setBatchCustomOps(initialCustomOps);
      setBatchCustomOpGroups({});
      setBatchCustomStationNames(initialCustomStationNames);
      setBatchGroupAsm(initialGroupAsm);
      setBatchGroupDesc(initialGroupDesc);
      setBatchGroupIsAsm(initialGroupIsAsm);
      setBatchGroupForceUtt(initialGroupForceUtt);
      setBatchGroupForceEmpty(initialGroupForceEmpty);
      setBatchOpComplexFtq(initialOpComplexFtq);
      setBatchOpDoNotMove(initialOpDoNotMove);
      setBatchManualOverrideOps(new Set());
    } else {
      setBatchCustomOps({});
      setBatchCustomOpGroups({});
      setBatchCustomStationNames({});
      setBatchGroupAsm({});
      setBatchGroupDesc({});
      setBatchGroupIsAsm({});
      setBatchGroupForceUtt({});
      setBatchGroupForceEmpty({});
      setBatchOpComplexFtq({});
      setBatchOpDoNotMove({});
      setBatchManualOverrideOps(new Set());
    }
  };

  const handleOpenBatchModal = () => {
    if (selectedStationIds.length === 0) {
      onToast("Please select at least one station to insert in batch.", "error");
      return;
    }
    setBatchStep(1);
    setResolvedGroupIds({});
    if (cells.length > 0) {
      updateBatchCellAndSuggestOps(cells[0].ID);
    } else {
      updateBatchCellAndSuggestOps('');
    }
    setBatchModalOpen(true);
  };

  const areTraceabilityFieldsEqual = (
    a?: { index: number; description: string }[],
    b?: { index: number; description: string }[]
  ): boolean => {
    if (!a && !b) return true;
    if (!a || !b) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].index !== b[i].index) return false;
      if (a[i].description.trim().toUpperCase() !== b[i].description.trim().toUpperCase()) return false;
    }
    return true;
  };

  const formatStationName = (name: string, op: number): string => {
    let clean = name.trim();
    const prefix = `OP${op}:`;
    const prefixSpace = `OP${op}: `;
    const prefixAlt = `OP ${op}:`;
    const prefixAltSpace = `OP ${op}: `;
    
    if (clean.toUpperCase().startsWith(prefix.toUpperCase())) {
      clean = clean.substring(prefix.length).trim();
    } else if (clean.toUpperCase().startsWith(prefixSpace.toUpperCase())) {
      clean = clean.substring(prefixSpace.length).trim();
    } else if (clean.toUpperCase().startsWith(prefixAlt.toUpperCase())) {
      clean = clean.substring(prefixAlt.length).trim();
    } else if (clean.toUpperCase().startsWith(prefixAltSpace.toUpperCase())) {
      clean = clean.substring(prefixAltSpace.length).trim();
    }
    
    clean = clean.replace(/^[:\s]+/, '').trim();
    return `OP${op}: ${clean}`;
  };

  const generateBatchSql = (): string => {
    if (selectedStationIds.length === 0) return '';
    const cellId = batchCellId || '@cell_id';
    const cellName = cells.find(c => c.ID === Number(batchCellId))?.NAME || 'CELL';
    
    let sql = `-- NexTrace CD6 Batch Operations Configuration Script\n`;
    sql += `-- Target System DB: [${targetDb}]\n`;
    sql += `-- Target Manufacturing Cell: [${cellName}] (ID: ${cellId})\n`;
    sql += `-- Generated: ${new Date().toISOString().replace('T', ' ').substring(0, 19)} UTC\n`;
    sql += `-- Active Step: ${batchStep === 1 ? 'Step 1 - Group Registration' : 'Step 2 - Machine Assignment'}\n\n`;
    
    const selectedStations = parsedStations.filter(s => selectedStationIds.includes(s.stationId));
    const uniqueOps = Array.from(new Set(selectedStations.map(s => Number(batchCustomOps[s.stationId] ?? s.opNumber)))).sort((a: number, b: number) => a - b) as number[];
    
    if (batchStep === 1) {
      sql += `-- === STEP 1: CREATE MACHINE GROUPS ===\n\n`;
      uniqueOps.forEach(opNum => {
        const existingGrp = groups.find(g => g.id_CELL === Number(batchCellId) && g.OP === opNum);
        if (existingGrp) {
          sql += `-- Group already exists: OP ${opNum} (ID: ${existingGrp.id})\n\n`;
        } else {
          const defaultAsmName = batchGroupAsm[opNum] || 'T_BUSH';
          const isAsmVal = batchGroupIsAsm[opNum] ?? 1;
          const forceUttVal = batchGroupForceUtt[opNum] ?? 0;
          const forceEmptyVal = batchGroupForceEmpty[opNum] ?? 0;
          const grpDescStr = batchGroupDesc[opNum] || `OP ${opNum} ASM Group - ${defaultAsmName}`;
          
          sql += `-- Create group for OP ${opNum}\n`;
          sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_GROUP] (\n       [id_CELL]\n      ,[OP]\n      ,[Description]\n      ,[AssemblyName]\n      ,[isAsmOP_or_FTC]\n      ,[Force_UTT_Check]\n      ,[Force_EmptySerials]\n      ,[PLC_PassValue]\n)\nVALUES (\n       ${cellId}\n      ,${opNum}\n      ,'${grpDescStr.replace(/'/g, "''")}'\n      ,'${defaultAsmName.replace(/'/g, "''")}'\n      ,${isAsmVal}\n      ,${forceUttVal}\n      ,${forceEmptyVal}\n      ,'9999'\n);\n\n`;
        }
      });
    } else {
      sql += `-- === STEP 2: REGISTER MACHINES / OPERATIONS ===\n\n`;
      selectedStations.forEach(s => {
        const customOp = batchCustomOps[s.stationId] ?? s.opNumber;
        const matchedGroupId = batchCustomOpGroups[s.stationId] || resolvedGroupIds[customOp] || `@group_id_OP${customOp}`;
        const isDuplicate = operations.some(
          op => op.StationID.trim().toUpperCase() === s.stationId.trim().toUpperCase()
        );
        
        if (isDuplicate) {
          sql += `-- Station already exists in DB: ${s.stationId.toUpperCase()}\n`;
        } else {
          const compFtqVal = batchOpComplexFtq[s.stationId] ?? 0;
          const doNotMoveVal = batchOpDoNotMove[s.stationId] ?? 0;
          
          const formattedName = batchCustomStationNames[s.stationId] || s.stationName;
          sql += `-- Register Station ${s.stationId} under Group ID ${matchedGroupId}\n`;
          sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_OPERATION] (\n     [id_GROUP]\n    ,[StationOP]\n    ,[StationID]\n    ,[StationName]\n    ,[Deleted]\n    ,[Complex_FTQ]\n    ,[FTQ_DATA_Result]\n    ,[FTQ_DATA_UTT]\n    ,[DoNotMove]\n)\nVALUES (\n     ${matchedGroupId}\n    ,${customOp}\n    ,'${s.stationId.toUpperCase()}'\n    ,'${formattedName.replace(/'/g, "''")}'\n    ,0\n    ,${compFtqVal}\n    ,NULL\n    ,NULL\n    ,${doNotMoveVal}\n);\n\n`;
        }
      });
    }
    
    return sql;
  };

  const handleConfirmGroupsStep1 = async () => {
    if (!batchCellId) {
      onToast("Please select a manufacturing cell", "error");
      return;
    }
    setLoading(true);
    try {
      const selectedStations = parsedStations.filter(s => selectedStationIds.includes(s.stationId));
      const uniqueOps = Array.from(new Set(selectedStations.map(s => Number(batchCustomOps[s.stationId] ?? s.opNumber)))).sort((a: number, b: number) => a - b) as number[];
      
      const newResolvedIds: Record<number, number> = {};
      let newlyCreated = 0;
      
      for (const opNum of uniqueOps) {
        const existingGrp = groups.find(g => g.id_CELL === Number(batchCellId) && g.OP === opNum);
        if (existingGrp) {
          newResolvedIds[opNum] = existingGrp.id;
        } else {
          const asmName = batchGroupAsm[opNum] || 'T_BUSH';
          const grpDesc = batchGroupDesc[opNum] || `OP ${opNum} ASM Group - ${asmName}`;
          const returnedId = await onAddGroup({
            id_CELL: Number(batchCellId),
            OP: opNum,
            Description: grpDesc,
            AssemblyName: asmName,
            isAsmOP_or_FTC: batchGroupIsAsm[opNum] ?? 1,
            Force_UTT_Check: batchGroupForceUtt[opNum] ?? 0,
            Force_EmptySerials: batchGroupForceEmpty[opNum] ?? 0,
            PLC_PassValue: '9999'
          });
          newResolvedIds[opNum] = returnedId;
          newlyCreated++;
          await refreshData();
        }
      }
      
      setResolvedGroupIds(newResolvedIds);
      await refreshData();
      setBatchStep(2);
      onToast(`Step 1 complete: resolved ${uniqueOps.length} groups (${newlyCreated} newly created).`, "success");
    } catch (err: any) {
      console.error(err);
      onToast(err.message || "Error resolving groups in Step 1", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOperationsStep2 = async () => {
    setLoading(true);
    let insertedCount = 0;
    try {
      const selectedStations = parsedStations.filter(s => selectedStationIds.includes(s.stationId));
      
      for (const s of selectedStations) {
        const customOp = batchCustomOps[s.stationId] ?? s.opNumber;
        const groupId = batchCustomOpGroups[s.stationId] || resolvedGroupIds[customOp];
        if (!groupId) {
          throw new Error(`Group ID not resolved or selected for station ${s.stationId} (OP ${customOp})`);
        }
        
        const isDuplicate = operations.some(
          op => op.StationID.trim().toUpperCase() === s.stationId.trim().toUpperCase()
        );
        if (isDuplicate) {
          continue;
        }
        
        const formattedName = batchCustomStationNames[s.stationId] || formatStationName(s.stationName, s.opNumber);
        await onAddOperation({
          id_GROUP: groupId,
          StationOP: customOp,
          StationID: s.stationId.trim().toUpperCase(),
          StationName: formattedName.trim(),
          Deleted: 0,
          Complex_FTQ: batchOpComplexFtq[s.stationId] ?? 0,
          FTQ_DATA_Result: null,
          FTQ_DATA_UTT: null,
          DoNotMove: batchOpDoNotMove[s.stationId] ?? 0
        });
        insertedCount++;
      }
      
      await refreshData();
      setBatchModalOpen(false);
      setSelectedStationIds([]);
      onToast(`Successfully inserted ${insertedCount} machines in Step 2.`, "success");
    } catch (err: any) {
      console.error(err);
      onToast(err.message || "Error inserting operations in Step 2", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (parsedStations.length === 0) {
      onToast("No mapped stations to export.", "error");
      return;
    }
    const headers = ['OP', 'Station ID', 'Station Name (Cleaned)', 'Parent Assembly', 'Assigned Component', 'Status'];
    const rows = parsedStations.map(item => {
      const exists = operations.some(op => op.StationID.trim().toUpperCase() === item.stationId.trim().toUpperCase());
      return [
        `OP ${item.opNumber}${item.opSuffix || ''}`,
        item.stationId,
        item.stationName,
        item.parentAssembly,
        item.isAsmOP_or_FTC === 1 ? 'Yes' : 'No',
        exists ? 'Created / In DB' : 'Insert'
      ];
    });
    
    const csvContent = "\uFEFF" + [headers, ...rows]
      .map(row => row.map(val => `"${val.replace(/"/g, '""')}"`).join(','))
      .join('\n');
      
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `mapped_stations_${targetDb}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onToast("Mapping list exported as CSV successfully.", "success");
  };

  const handleReloadFile = () => {
    if (!file) {
      onToast("No file uploaded to re-map.", "error");
      return;
    }
    const filename = file.name.toLowerCase();
    if (filename.endsWith('.xlsx') || filename.endsWith('.xls')) {
      processExcelFile(file);
    } else if (filename.endsWith('.csv')) {
      processCsvFile(file);
    }
  };

  // File Upload Handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      setFile(droppedFile);
      processUploadedFile(droppedFile);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      processUploadedFile(selectedFile);
    }
  };

  const processUploadedFile = (targetFile: File) => {
    const filename = targetFile.name.toLowerCase();
    if (filename.endsWith('.xlsx') || filename.endsWith('.xls')) {
      processExcelFile(targetFile);
    } else if (filename.endsWith('.csv')) {
      processCsvFile(targetFile);
    } else {
      onToast("Only Excel (.xlsx, .xls) or CSV (.csv) files are allowed", "error");
      setFile(null);
    }
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  // Core parsing parser matching Excel sheet structure guidelines
  const processExcelFile = async (excelFile: File) => {
    setLoading(true);
    setParsingStep('Initializing file reader...');
    setParsedStations([]);
    setSelectedParsedStation(null);
    setSelectedStationIds([]);
    
    try {
      await sleep(300);
      
      const data = await new Promise<ArrayBuffer>((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.onload = (e) => {
          if (e.target?.result instanceof ArrayBuffer) {
            resolve(e.target.result);
          } else {
            reject(new Error("Could not read file as ArrayBuffer"));
          }
        };
        fileReader.onerror = () => {
          reject(new Error("File reader encountered an error"));
        };
        fileReader.readAsArrayBuffer(excelFile);
      });

      setParsingStep('Parsing Excel workbook structures...');
      await sleep(300);

      // ESM / CJS Compatibility Wrapper
      const xlsxLib = XLSX.read ? XLSX : (XLSX as any).default;
      if (!xlsxLib || typeof xlsxLib.read !== 'function') {
        throw new Error("SheetJS XLSX library is not loaded correctly in client context.");
      }

      const workbook = xlsxLib.read(data, { type: 'array' });
      
      const validation = validateExcelSchema(workbook);
      setSchemaValidation(validation);
      if (!validation.isValid) {
        throw new Error(validation.errors.join(' | '));
      }

      setParsingStep('Scanning workbook sheets starting with "OP"...');
      await sleep(300);

      const opSheetNames = workbook.SheetNames.filter(name => {
        const trimmed = name.trim().toUpperCase();
        return trimmed.startsWith('OP');
      });

      if (opSheetNames.length === 0) {
        throw new Error("No worksheets starting with 'OP' were found in the uploaded file.");
      }

      setParsingStep(`Found ${opSheetNames.length} matching sheets. Extracting details...`);
      await sleep(300);

      const newStations: ParsedStation[] = [];

      for (let k = 0; k < opSheetNames.length; k++) {
        const targetSheetName = opSheetNames[k];
        const ws = workbook.Sheets[targetSheetName];
        if (!ws) {
          continue;
        }

        // Extract operation number and suffix from targetSheetName (e.g. "OP 1616A" -> baseOp: 1616, suffix: 'A')
        const sheetOpDetails = getOpDetails(targetSheetName);

        // Operation number from cell C7 (robust digits extraction)
        const c7Cell = ws['C7'];
        let opNumber = sheetOpDetails.baseOp;
        let opSuffix = sheetOpDetails.suffix;
        
        if (c7Cell) {
          const rawC7Str = String(c7Cell.w || c7Cell.v || '').trim();
          const c7Details = getOpDetails(rawC7Str);
          if (c7Details.baseOp !== 1600) {
            opNumber = c7Details.baseOp;
            opSuffix = c7Details.suffix;
          }
        }

        // Default StationName fallback from H15
        const h15Cell = ws['H15'];
        const rawH15 = h15Cell ? String(h15Cell.w || h15Cell.v || '').trim() : `OP${opNumber}`;
        let cleanName = rawH15;
        const hyphenIndex = rawH15.indexOf('-');
        if (hyphenIndex !== -1) {
          cleanName = rawH15.substring(hyphenIndex + 1).trim();
        }

        // ParentAssembly & ChildComponents dynamic mapping (based on "Component Description" reference row)
        let parentAssembly = '';
        const childComponents: string[] = [];
        let isAsmOP_or_FTC = 0;
        let parentAssemblyWarning: string | undefined;
        let parentFound = false;

        const ref = ws['!ref'];
        if (ref) {
          const range = xlsxLib.utils.decode_range(ref);
          let startRow = -1;

          // Find row containing "Component Description" in column B (index 1)
          for (let r = range.s.r; r <= range.e.r; r++) {
            const cellRef = xlsxLib.utils.encode_cell({ c: 1, r: r });
            const cell = ws[cellRef];
            if (cell) {
              const val = String(cell.w || cell.v || '').trim();
              if (val.toLowerCase() === 'component description') {
                startRow = r;
                break;
              }
            }
          }

          if (startRow !== -1) {
            for (let r = startRow + 1; r <= range.e.r; r++) {
              const bRef = xlsxLib.utils.encode_cell({ c: 1, r: r });
              const bCell = ws[bRef];
              const val = bCell ? String(bCell.w || bCell.v || '').trim() : '';

              if (val.toLowerCase().includes('lot information')) {
                break;
              }

              if (val && val.toUpperCase() !== 'NONE' && val.toUpperCase() !== 'NULL') {
                const cRef = xlsxLib.utils.encode_cell({ c: 2, r: r });
                const cCell = ws[cRef];
                const typeVal = cCell ? String(cCell.w || cCell.v || '').trim().toLowerCase() : '';

                if (typeVal.includes('parent')) {
                  if (!parentFound) {
                    parentAssembly = val;
                    parentFound = true;
                  } else {
                    parentAssemblyWarning = "Multiple rows with TYPE containing 'parent' found — first occurrence used, verify manually";
                  }
                } else if (typeVal.includes('child')) {
                  childComponents.push(val);
                  isAsmOP_or_FTC = 1;
                }
              }
            }
          }
        }

        if (!parentAssembly) {
          parentAssembly = 'T_BUSH';
          parentAssemblyWarning = "No 'Parent' component row detected — defaulted to T_BUSH, verify manually";
        }

        const componentsList = [parentAssembly, ...childComponents];

        // Parse parallel StationIDs (G15:G22) and their associated StationNames (H15:H22)
        const validRows: { stId: string; stName: string }[] = [];
        for (let r = 15; r <= 22; r++) {
          const gCell = ws[`G${r}`];
          const hCell = ws[`H${r}`];
          const stId = gCell ? String(gCell.w || gCell.v || '').trim().toUpperCase() : '';
          
          if (stId.startsWith('SD')) {
            const rawRowName = hCell ? String(hCell.w || hCell.v || '').trim() : '';
            let cleanRowName = rawRowName;
            const rowHyphen = rawRowName.indexOf('-');
            if (rowHyphen !== -1) {
              cleanRowName = rawRowName.substring(rowHyphen + 1).trim();
            } else if (cleanRowName === '') {
              cleanRowName = cleanName; // fallback to sheet cleanName
            }
            validRows.push({ stId, stName: cleanRowName });
          }
        }
        
        // Fallback if no StationIDs were found
        if (validRows.length === 0) {
          validRows.push({ stId: `ST_${opNumber}${opSuffix}`, stName: cleanName });
        }

        // Assign groupKeys:
        // - Multiple different StationIDs on same sheet -> different groups of machines (separate database entries)
        // - Single StationID per sheet -> share the group across OP A/B suffixes (same database entry, multiple machines)
        // Scan for all traceability tables based on "Array Element Number" header in Column B
        const sriBlocks: { stationId: string; fields: { index: number; description: string }[] }[] = [];
        if (ref) {
          const range = xlsxLib.utils.decode_range(ref);
          for (let r = range.s.r; r <= range.e.r; r++) {
            const bCellRef = xlsxLib.utils.encode_cell({ c: 1, r: r });
            const bCell = ws[bCellRef];
            if (bCell) {
              const val = String(bCell.w || bCell.v || '').trim();
              if (val.toLowerCase().includes('array element number')) {
                // Found the header row! Scan upwards for the associated StationID (starts with SD)
                let blockStationId = '';
                for (let upR = r - 1; upR >= Math.max(range.s.r, r - 15); upR--) {
                  // Check Column C (index 2)
                  const cCellRef = xlsxLib.utils.encode_cell({ c: 2, r: upR });
                  const cCell = ws[cCellRef];
                  if (cCell) {
                    const cVal = String(cCell.w || cCell.v || '').trim().toUpperCase();
                    if (cVal.startsWith('SD')) {
                      blockStationId = cVal;
                      break;
                    }
                  }

                  // Check Column B (index 1)
                  const bScanCellRef = xlsxLib.utils.encode_cell({ c: 1, r: upR });
                  const bScanCell = ws[bScanCellRef];
                  if (bScanCell) {
                    const bScanVal = String(bScanCell.w || bScanCell.v || '').trim().toUpperCase();
                    if (bScanVal.startsWith('SD')) {
                      blockStationId = bScanVal;
                      break;
                    }
                  }
                }

                if (blockStationId) {
                  // Read elements downwards starting from r + 1
                  const blockFields: { index: number; description: string }[] = [];
                  for (let dataR = r + 1; dataR <= range.e.r; dataR++) {
                    const idxCellRef = xlsxLib.utils.encode_cell({ c: 1, r: dataR });
                    const descCellRef = xlsxLib.utils.encode_cell({ c: 2, r: dataR });
                    const idxCell = ws[idxCellRef];
                    const descCell = ws[descCellRef];

                    const idxStr = idxCell ? String(idxCell.w || idxCell.v || '').trim() : '';
                    const descStr = descCell ? String(descCell.w || descCell.v || '').trim() : '';

                    if (idxStr === '') {
                      break;
                    }

                    const idxNum = Number(idxStr);
                    if (isNaN(idxNum)) {
                      break;
                    }

                    if (descStr) {
                      blockFields.push({
                        index: idxNum,
                        description: descStr
                      });
                    }
                  }

                  sriBlocks.push({
                    stationId: blockStationId,
                    fields: blockFields
                  });
                }
              }
            }
          }
        }

        // Scan for Good Status Codes
        const goodStatuses: { code: number; description: string }[] = [];
        let goodHeaderRow = -1;
        if (ref) {
          const range = xlsxLib.utils.decode_range(ref);
          for (let r = range.s.r; r <= range.e.r; r++) {
            const bCellRef = xlsxLib.utils.encode_cell({ c: 1, r: r });
            const cCellRef = xlsxLib.utils.encode_cell({ c: 2, r: r });
            const bCell = ws[bCellRef];
            const cCell = ws[cCellRef];
            
            const bVal = bCell ? String(bCell.w || bCell.v || '').trim().toLowerCase() : '';
            const cVal = cCell ? String(cCell.w || cCell.v || '').trim().toLowerCase() : '';

            if (bVal.includes('reject status codes') || cVal.includes('reject status codes')) {
              goodHeaderRow = r;
              break;
            }
          }

          if (goodHeaderRow !== -1) {
            for (let dataR = goodHeaderRow + 1; dataR <= range.e.r; dataR++) {
              const bCellRef = xlsxLib.utils.encode_cell({ c: 1, r: dataR });
              const cCellRef = xlsxLib.utils.encode_cell({ c: 2, r: dataR });
              const bCell = ws[bCellRef];
              const cCell = ws[cCellRef];

              const bStr = bCell ? String(bCell.w || bCell.v || '').trim() : '';
              const cStr = cCell ? String(cCell.w || cCell.v || '').trim() : '';

              if (bStr === '') {
                break;
              }

              const codeNum = Number(bStr);
              if (isNaN(codeNum)) {
                break;
              }

              if (cStr) {
                goodStatuses.push({ code: codeNum, description: cStr });
              }
            }
          }
        }

        // Scan for Reject Status Codes
        const rejectStatuses: { code: number; description: string }[] = [];
        let rejectHeaderRow = -1;
        if (ref) {
          const range = xlsxLib.utils.decode_range(ref);
          for (let r = range.s.r; r <= range.e.r; r++) {
            const bCellRef = xlsxLib.utils.encode_cell({ c: 1, r: r });
            const cCellRef = xlsxLib.utils.encode_cell({ c: 2, r: r });
            const bCell = ws[bCellRef];
            const cCell = ws[cCellRef];
            
            const bVal = bCell ? String(bCell.w || bCell.v || '').trim().toLowerCase() : '';
            const cVal = cCell ? String(cCell.w || cCell.v || '').trim().toLowerCase() : '';

            if (bVal.includes('reject code') || cVal.includes('reject code')) {
              rejectHeaderRow = r;
              break;
            }
          }

          if (rejectHeaderRow !== -1) {
            for (let dataR = rejectHeaderRow + 1; dataR <= range.e.r; dataR++) {
              const bCellRef = xlsxLib.utils.encode_cell({ c: 1, r: dataR });
              const cCellRef = xlsxLib.utils.encode_cell({ c: 2, r: dataR });
              const bCell = ws[bCellRef];
              const cCell = ws[cCellRef];

              const bStr = bCell ? String(bCell.w || bCell.v || '').trim() : '';
              const cStr = cCell ? String(cCell.w || cCell.v || '').trim() : '';

              if (bStr === '') {
                break;
              }

              const codeNum = Number(bStr);
              if (isNaN(codeNum)) {
                break;
              }

              if (cStr) {
                rejectStatuses.push({ code: codeNum, description: cStr });
              }
            }
          }
        }

        const useCompoundGroupKey = validRows.length > 1;

        validRows.forEach(item => {
          const groupKey = useCompoundGroupKey ? `${opNumber}_${item.stId}` : `${opNumber}`;
          
          // Find matching Send Results block
          const matchingBlock = sriBlocks.find(b => b.stationId === item.stId);
          let traceabilityFields: { index: number; description: string }[] | undefined = undefined;
          let mappingError: string | undefined = undefined;

          if (matchingBlock) {
            traceabilityFields = matchingBlock.fields;
          } else {
            if (item.stId.startsWith('SD')) {
              mappingError = `Warning: The traceability section (Array Element Number) matching StationID '${item.stId}' was not found in worksheet '${targetSheetName}'.`;
            }
          }

          newStations.push({
            opNumber,
            opSuffix,
            stationId: item.stId,
            stationName: item.stName,
            parentAssembly,
            isAsmOP_or_FTC,
            componentsList,
            groupKey,
            traceabilityFields,
            mappingError,
            parentAssemblyWarning,
            goodStatuses,
            rejectStatuses
          });
        });
      }

      setParsingStep('Finalizing mapping visualization data...');
      await sleep(200);

      newStations.sort((a, b) => a.opNumber - b.opNumber);
      setParsedStations(newStations);
      onToast(`Parsed ${newStations.length} station mappings from Excel!`, 'success');
    } catch (err: any) {
      console.error("Excel Parser Error details:", err);
      onToast(err.message || "Failed to process Excel mapping structure", "error");
      setParsedStations([]);
      setSelectedStationIds([]);
    } finally {
      setLoading(false);
    }
  };

  const processCsvTextContent = async (text: string, sourceName: string) => {
    setLoading(true);
    setParsedStations([]);
    setSelectedParsedStation(null);
    setSelectedStationIds([]);
    
    try {
      setParsingStep('Splitting lines and detecting separator...');
      await sleep(300);

      const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      
      const validation = validateCsvSchema(lines);
      setSchemaValidation(validation);
      if (!validation.isValid) {
        throw new Error(validation.errors.join(' | '));
      }

      // Detect separator (comma or semicolon)
      const firstLine = lines[0];
      const separator = firstLine.includes(';') ? ';' : ',';
      
      setParsingStep(`Separator detected: "${separator}". Mapping headers...`);
      await sleep(200);

      const headers = firstLine.split(separator).map(h => h.trim().toLowerCase().replace(/_/g, ' '));
      
      const opIdx = headers.findIndex(h => h.includes('op') || h.includes('oper') || h.includes('op number') || h.includes('operation') || h.includes('operación') || h.includes('operacion'));
      const stIdIdx = headers.findIndex(h => h.includes('stationid') || h.includes('station id') || h.includes('estacion id') || h.includes('id') || h.includes('station_id') || h === 'station' || h === 'estacion' || h === 'estación' || h === 'estacionid');
      const stNameIdx = headers.findIndex(h => h.includes('stationname') || h.includes('station name') || h.includes('nombre') || h.includes('name') || h.includes('station_name') || h.includes('estacion name'));
      const parentAsmIdx = headers.findIndex(h => h.includes('parent') || h.includes('assembly') || h.includes('ensamble') || h.includes('padre') || h.includes('parentassembly') || h.includes('componente padre'));
      const assignedCompIdx = headers.findIndex(h => h.includes('assigned') || h.includes('component') || h.includes('hijo') || h.includes('asignado') || h.includes('child') || h.includes('subcomponente'));

      setParsingStep(`Processing ${lines.length - 1} rows of data...`);
      await sleep(400);

      const newStations: ParsedStation[] = [];

      for (let i = 1; i < lines.length; i++) {
        let rowLine = lines[i];
        const row = rowLine.split(separator).map(col => {
          let val = col.trim();
          if (val.startsWith('"') && val.endsWith('"')) {
            val = val.substring(1, val.length - 1).trim();
          }
          return val;
        });

        if (row.length === 0 || (row.length === 1 && row[0] === '')) continue;

        const rawOpVal = opIdx !== -1 ? String(row[opIdx]).trim() : '';
        const opDetails = getOpDetails(rawOpVal);
        const opNumber = opDetails.baseOp;
        const opSuffix = opDetails.suffix;

        const stId = stIdIdx !== -1 && row[stIdIdx] ? row[stIdIdx].toUpperCase() : `ST_OP_${opNumber || i}`;
        const rawName = stNameIdx !== -1 && row[stNameIdx] ? row[stNameIdx] : `Station OP ${opNumber || i}`;
        
        let cleanName = rawName;
        const hyphenIndex = rawName.indexOf('-');
        if (hyphenIndex !== -1) {
          cleanName = rawName.substring(hyphenIndex + 1).trim();
        }

        const parentAssembly = parentAsmIdx !== -1 && row[parentAsmIdx] ? row[parentAsmIdx] : 'T_BUSH';
        const assignedComp = assignedCompIdx !== -1 && row[assignedCompIdx] ? row[assignedCompIdx] : '';
        
        const isAsmOP_or_FTC = assignedComp && assignedComp.toUpperCase() !== 'NONE' && assignedComp.toUpperCase() !== 'NULL' && assignedComp.trim() !== '' ? 1 : 0;
        
        const componentsList = [parentAssembly];
        if (isAsmOP_or_FTC) {
          componentsList.push(assignedComp);
        }

        // CSV Grouping logic:
        // - If there is an OP suffix (e.g. 'A' or 'B'), group them together as a single group with multiple machines.
        // - If no suffix, group by base OP + StationID to keep them as independent machine groups.
        const groupKey = opSuffix ? `${opNumber}` : `${opNumber}_${stId}`;

        newStations.push({
          opNumber,
          opSuffix,
          stationId: stId,
          stationName: cleanName,
          parentAssembly,
          isAsmOP_or_FTC,
          componentsList,
          groupKey
        });
      }

      setParsingStep('Visualizing CSV mapping structure...');
      await sleep(200);

      newStations.sort((a, b) => a.opNumber - b.opNumber);
      setParsedStations(newStations);
      onToast(`Parsed ${newStations.length} station mappings from ${sourceName}!`, 'success');
    } catch (err: any) {
      console.error("CSV Parser Error details:", err);
      onToast(err.message || "Failed to process CSV file structure", "error");
      setParsedStations([]);
      setSelectedStationIds([]);
    } finally {
      setLoading(false);
    }
  };

  const processCsvFile = async (csvFile: File) => {
    setLoading(true);
    setParsingStep('Initializing CSV file reader...');
    setParsedStations([]);
    setSelectedParsedStation(null);
    setSelectedStationIds([]);
    
    try {
      await sleep(300);
      
      const text = await new Promise<string>((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.onload = (e) => {
          if (typeof e.target?.result === 'string') {
            resolve(e.target.result);
          } else {
            reject(new Error("Could not read file as text"));
          }
        };
        fileReader.onerror = () => {
          reject(new Error("File reader encountered an error"));
        };
        fileReader.readAsText(csvFile, 'UTF-8');
      });

      await processCsvTextContent(text, 'CSV file upload');
    } catch (err: any) {
      onToast(err.message || "Failed to read CSV file upload", "error");
      setLoading(false);
    }
  };

  const handleAnalyzePastedCsv = () => {
    if (!pastedText.trim()) {
      onToast("Please paste some CSV text first", "error");
      return;
    }
    setFile(null); // Clear file context
    processCsvTextContent(pastedText, 'pasted CSV contents');
  };

  const handleOpenInsertModal = (station: ParsedStation) => {
    setActiveStation(station);
    setModalStep(1);
    setResolvedGroupId(null);
    
    // Set cell destination (default to selectCellId or first cell)
    const targetCellId = selectedCellId || cells[0]?.ID || '';
    setModalCellId(targetCellId);
    
    // Check if there are existing groups for this Cell and OP to suggest reuse (parallel stations)
    if (targetCellId !== '') {
      const existingGroupsForOp = groups.filter(g => g.id_CELL === Number(targetCellId) && g.OP === station.opNumber);
      if (existingGroupsForOp.length > 0) {
        setGroupMode('existing');
        setSelectedGroupId(existingGroupsForOp[0].id);
        setGrpOpNumber(station.opNumber);
      } else {
        setGroupMode('new');
        setSelectedGroupId('');
        // Auto-suggest next OP: last OP in this cell + 5
        const cellGroups = groups.filter(g => g.id_CELL === Number(targetCellId));
        if (cellGroups.length > 0) {
          const maxOp = Math.max(...cellGroups.map(g => g.OP));
          setGrpOpNumber(maxOp + 5);
        } else {
          setGrpOpNumber(station.opNumber);
        }
      }
    } else {
      setGroupMode('new');
      setSelectedGroupId('');
      setGrpOpNumber(station.opNumber);
    }

    // Component mode initialization: Always default to select mode
    setComponentMode('select');
    const assemblyExists = assemblies.some(asm => asm.Name.toUpperCase() === station.parentAssembly.toUpperCase());
    if (assemblyExists) {
      setSelectedAsmName(station.parentAssembly);
    } else {
      setSelectedAsmName('');
    }
    
    // Pre-populate new assembly fields in the background if they decide to switch to 'create'
    setNewAsmName(station.parentAssembly);
    setNewAsmDesc(`${station.parentAssembly} Auto Import`);
    setNewAsmParent('');
    setNewAsmMainSerial(0);
    setNewAsmSerialLength('');
    
    // Group fields initialization
    setGrpDesc(station.stationName);
    setGrpIsAsm(station.isAsmOP_or_FTC);
    setGrpForceUtt(0);
    setGrpForceEmpty(0);
    setGrpPlcPass('9999');

    // Operation fields initialization
    setOpStationId(station.stationId);
    setOpStationName(station.stationName);
    setOpComplexFtq(0);
    setOpDoNotMove(0);
    
    setModalOpen(true);
  };

  // Dynamically update form dropdown selections on Cell change inside the modal
  const handleModalCellChange = (newCellId: number | '') => {
    setModalCellId(newCellId);
    if (activeStation && newCellId !== '') {
      const existingGroupsForOp = groups.filter(g => g.id_CELL === Number(newCellId) && g.OP === activeStation.opNumber);
      if (existingGroupsForOp.length > 0) {
        setGroupMode('existing');
        setSelectedGroupId(existingGroupsForOp[0].id);
        setGrpOpNumber(activeStation.opNumber);
      } else {
        setGroupMode('new');
        setSelectedGroupId('');
        // Recalculate suggested OP for the new cell
        const cellGroups = groups.filter(g => g.id_CELL === Number(newCellId));
        if (cellGroups.length > 0) {
          const maxOp = Math.max(...cellGroups.map(g => g.OP));
          setGrpOpNumber(maxOp + 5);
        } else {
          setGrpOpNumber(activeStation.opNumber);
        }
      }
    } else {
      setGroupMode('new');
      setSelectedGroupId('');
    }
  };

  const handleInsertAssemblyOnly = async () => {
    if (!newAsmName.trim()) {
      onToast("Component name is required", "error");
      return;
    }
    setLoading(true);
    try {
      const finalAsmName = newAsmName.trim().toUpperCase().replace(/\s+/g, '_');
      await onAddAssembly({
        Name: finalAsmName,
        Description: newAsmDesc.trim() || `${finalAsmName} Auto Import`,
        Parent: newAsmParent || null,
        MainSerial: newAsmMainSerial,
        SerialLength: newAsmSerialLength ? Number(newAsmSerialLength) : null
      });
      await refreshData();
      
      // Auto-select the newly created component
      setComponentMode('select');
      setSelectedAsmName(finalAsmName);
      
      onToast(`Component "${finalAsmName}" registered successfully in the catalog!`, 'success');
    } catch (err: any) {
      console.error(err);
      onToast(err.message || "Error registering component", "error");
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Insert Group (if new) or Reuse (if existing) and advance
  const handleStep1Submit = async () => {
    if (!modalCellId) {
      onToast("Please select a manufacturing cell", "error");
      return;
    }
    if (!activeStation) return;

    if (groupMode === 'new') {
      if (grpOpNumber === '') {
        onToast("Group OP number is required", "error");
        return;
      }
      if (grpDesc.trim() === '') {
        onToast("Group description is required", "error");
        return;
      }
      if (grpIsAsm === 1) {
        if (componentMode === 'create') {
          onToast("Please register the component in the catalog using the corresponding button before continuing", "info");
          return;
        }
        if (componentMode === 'select' && selectedAsmName === '') {
          onToast("Select a component from the list for the operation group", "error");
          return;
        }
      }
    } else {
      if (!selectedGroupId) {
        onToast("Select an existing operation group", "error");
        return;
      }
    }

    setLoading(true);
    try {
      let finalGroupId = 0;

      if (groupMode === 'new') {
        const finalAsmName = selectedAsmName;

        // 2. Create Group in DB
        finalGroupId = await onAddGroup({
          id_CELL: Number(modalCellId),
          OP: Number(grpOpNumber),
          Description: grpDesc.trim(),
          AssemblyName: grpIsAsm === 1 
            ? (finalAsmName || assemblies[0]?.Name || 'NONE') 
            : (assemblies.find(a => a.Name.toUpperCase() === 'NONE')?.Name || assemblies[0]?.Name || 'NONE'),
          isAsmOP_or_FTC: grpIsAsm,
          Force_UTT_Check: grpForceUtt,
          Force_EmptySerials: grpForceEmpty,
          PLC_PassValue: grpPlcPass.trim()
        });

        onToast(`Operation group OP ${grpOpNumber} successfully inserted in DB.`, 'success');
      } else {
        finalGroupId = Number(selectedGroupId);
        const selectedGrpObj = groups.find(g => g.id === finalGroupId);
        if (selectedGrpObj) {
          setGrpOpNumber(selectedGrpObj.OP);
          setGrpDesc(selectedGrpObj.Description);
        }
      }

      await refreshData();
      setResolvedGroupId(finalGroupId);
      setModalStep(2);
    } catch (err: any) {
      console.error(err);
      onToast(err.message || "Error registering operation group", "error");
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Insert Machine/Operation linked to resolved group
  const handleConfirmInsert = async () => {
    if (!resolvedGroupId) {
      onToast("Unresolved operation group", "error");
      return;
    }
    if (opStationId.trim() === '') {
      onToast("Physical station ID is required", "error");
      return;
    }
    if (opStationName.trim() === '') {
      onToast("Station name is required", "error");
      return;
    }
    
    const isDuplicate = operations.some(
      op => op.StationID.trim().toUpperCase() === opStationId.trim().toUpperCase()
    );
    if (isDuplicate) {
      onToast(`Error: StationID "${opStationId.toUpperCase()}" already exists in the plant database`, "error");
      return;
    }

    setLoading(true);
    setModalOpen(false);
    
    try {
      const resolvedGroupOp = groupMode === 'existing' && selectedGroupId
        ? (groups.find(g => g.id === Number(selectedGroupId))?.OP || Number(grpOpNumber))
        : Number(grpOpNumber);

      // Create Station Operation
      await onAddOperation({
        id_GROUP: resolvedGroupId,
        StationOP: resolvedGroupOp,
        StationID: opStationId.trim().toUpperCase(),
        StationName: opStationName.trim(),
        Deleted: 0,
        Complex_FTQ: opComplexFtq,
        FTQ_DATA_Result: null,
        FTQ_DATA_UTT: null,
        DoNotMove: opDoNotMove
      });
      
      await refreshData();
      onToast(`Station "${opStationId.toUpperCase()}" successfully imported and linked!`, 'success');
      
      // Keep in mapped stations list to allow user to see the updated "Creado / In DB" state.
    } catch (e: any) {
      console.error(e);
      onToast(e.message || "Error registering machine in database", "error");
    } finally {
      setLoading(false);
      setActiveStation(null);
    }
  };

  const generatePreviewSql = (): string => {
    if (!activeStation) return '';
    const cellId = modalCellId || '@cell_id';
    const cellName = cells.find(c => c.ID === Number(modalCellId))?.NAME || 'CELL';
    const isAsmVal = grpIsAsm ? 1 : 0;
    
    let sql = '';
    
    if (modalStep === 1) {
      if (groupMode === 'existing' && selectedGroupId) {
        const existingGrp = groups.find(g => g.id === Number(selectedGroupId));
        sql += `-- ASSOCIATING TO EXISTING OPERATION GROUP\n`;
        sql += `-- Group ID: ${selectedGroupId}\n`;
        sql += `-- OP: ${existingGrp?.OP || grpOpNumber}\n`;
        sql += `-- Description: ${existingGrp?.Description}\n\n`;
        sql += `-- Press 'Next' to continue and configure the station.`;
      } else {
        let finalAsmName = '';
        if (componentMode === 'create' && newAsmName.trim() !== '') {
          finalAsmName = newAsmName.trim();
          const parentStr = newAsmParent ? `'${newAsmParent}'` : 'NULL';
          const serialLengthStr = newAsmSerialLength ? newAsmSerialLength : 'NULL';
          
          sql += `-- 1. REGISTER ASSEMBLY SPECIFICATION / COMPONENT\n`;
          sql += `INSERT INTO [${targetDb}].[dbo].[TA_ASSEMBLY_DEF]\n(\n       [Name]\n      ,[Description]\n      ,[Parent]\n      ,[MainSerial]\n      ,[SerialLength]\n)\nVALUES\n(\n       '${newAsmName.replace(/'/g, "''")}'\n      ,'${newAsmDesc.replace(/'/g, "''")}'\n      ,${parentStr}\n      ,${newAsmMainSerial}\n      ,${serialLengthStr}\n);\n\n`;
        } else {
          finalAsmName = selectedAsmName;
        }

        sql += `-- 2. CREATE NEW OPERATION GROUP IN CELL [${cellName}]\n`;
        sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_GROUP]\n(\n       [id_CELL]\n      ,[OP]\n      ,[Description]\n      ,[AssemblyName]\n      ,[isAsmOP_or_FTC]\n      ,[Force_UTT_Check]\n      ,[Force_EmptySerials]\n      ,[PLC_PassValue]\n)\nVALUES\n(\n       ${cellId}\n      ,${grpOpNumber}\n      ,'${grpDesc.replace(/'/g, "''")}'\n      ,'${finalAsmName.replace(/'/g, "''")}'\n      ,${isAsmVal}\n      ,${grpForceUtt}\n      ,${grpForceEmpty}\n      ,'${grpPlcPass.replace(/'/g, "''")}'\n);`;
      }
    } else {
      const resolvedGroupOp = groupMode === 'existing' && selectedGroupId
        ? (groups.find(g => g.id === Number(selectedGroupId))?.OP || Number(grpOpNumber))
        : Number(grpOpNumber);

      sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_OPERATION]  (\n     [id_GROUP]\n    ,[StationOP]\n    ,[StationID]\n    ,[StationName]\n    ,[Deleted]\n    ,[Complex_FTQ]\n    ,[FTQ_DATA_Result]\n    ,[FTQ_DATA_UTT]\n    ,[DoNotMove])\nVALUES(\n     ${resolvedGroupId || '@group_id'}\n    ,${resolvedGroupOp || 0}                                       -- OP identification number\n    ,'${opStationId.replace(/'/g, "''").toUpperCase()}'                              -- StationID\n    ,'${opStationName.replace(/'/g, "''")}'  -- StationName\n    ,0                           -- \n    ,${opComplexFtq}                           -- \n    ,NULL                        -- \n    ,NULL                        -- \n    ,${opDoNotMove}\n);`;
    }
    
    return sql;
  };

  const renderHighlightedSql = (sqlText: string) => {
    if (!sqlText) return null;
    const lines = sqlText.split('\n');
    return lines.map((line, lineIndex) => {
      const commentIndex = line.indexOf('--');
      let codePart = line;
      let commentPart = '';
      if (commentIndex !== -1) {
        codePart = line.substring(0, commentIndex);
        commentPart = line.substring(commentIndex);
      }
      
      const tokens = codePart.split(/(\s+|'[^']*'|@[a-zA-Z_0-9]+|\[[^\]]+\]|[,()=])/);
      return (
        <div key={lineIndex} className="min-h-[1.2rem]">
          {tokens.map((part, partIndex) => {
            if (!part) return null;
            const lowerPart = part.toLowerCase();

            if (part.startsWith("'") && part.endsWith("'")) {
              return <span key={partIndex} style={{ color: '#FF8B8B' }}>{part}</span>;
            }
            if (part.startsWith("@")) {
              return <span key={partIndex} style={{ color: '#E0E0E0' }}>{part}</span>;
            }
            if (['select', 'insert', 'into', 'values', 'declare', 'int', 'top', 'from', 'where', 'scope_identity'].includes(lowerPart)) {
              return <span key={partIndex} className="text-sky-400 font-bold">{part}</span>;
            }
            if (lowerPart === 'null') {
              return <span key={partIndex} className="text-sky-400 font-bold">{part}</span>;
            }
            return <span key={partIndex} className="text-slate-355">{part}</span>;
          })}
          {commentPart && <span style={{ color: '#00FF00', fontStyle: 'italic' }}>{commentPart}</span>}
        </div>
      );
    });
  };

  const isDuplicateStationId = operations.some(
    op => op.StationID.trim().toUpperCase() === opStationId.trim().toUpperCase()
  );

  const filteredStations = parsedStations.filter(item => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return (
      item.stationId.toLowerCase().includes(query) ||
      `op ${item.opNumber}`.toLowerCase().includes(query) ||
      (item.opSuffix && item.opSuffix.toLowerCase().includes(query)) ||
      item.stationName.toLowerCase().includes(query) ||
      item.parentAssembly.toLowerCase().includes(query)
    );
  });

  return (
    <div className="flex-1 flex flex-row overflow-hidden bg-[#F9FAFB] dark:bg-slate-950 w-full h-full transition-colors relative">

      {/* Left panel: main column layout */}
      <div className="flex-1 p-6 md:p-8 overflow-y-auto space-y-6 flex flex-col custom-scrollbar">
        
        {/* Title banner */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <BarChart3 className="w-7 h-7 text-sky-600 shrink-0" />
              Report
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
              Genealogy coverage by plant · logged cases · roadmap analysis.
            </p>
          </div>
          <button
            onClick={() => setCreateProjectOpen(true)}
            className="shrink-0 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
          >
            <FolderPlus className="w-4 h-4" /> New Project
          </button>
        </div>

        {/* Project cards grid */}
        {projects.length > 0 && (
          <div id="report-plants" className="space-y-5">
            {/* Plant KPI cards — selectable to filter projects */}
            {plants.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 flex-1">
                    Progress by Plant
                    {selectedPlantId && (
                      <button
                        onClick={() => setSelectedPlantId(null)}
                        className="ml-3 text-sky-500 hover:text-sky-700 normal-case tracking-normal font-semibold"
                      >
                        (View all)
                      </button>
                    )}
                  </p>
                  <button
                    onClick={() => setCreatePlantOpen(true)}
                    className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-3 py-1 text-[10px] font-bold transition-all active:scale-95 shadow-sm"
                  >
                    <Plus className="w-3 h-3" /> New Plant
                  </button>
                </div>
                <div className="flex flex-wrap gap-3">
                  {plants.map(plant => {
                    const r       = 30;
                    const circ    = 2 * Math.PI * r;
                    const arcFull = circ * 0.75;
                    const stats      = plantStats[plant.name];
                    const count      = stats?.count ?? 0;
                    const avgImpl    = count > 0 ? Math.round(stats.totalImpl / count) : 0;
                    const configured = stats?.configuredMachines ?? 0;
                    const plantTarget = plant.totalMachines;
                    const coveragePct = plantTarget > 0
                      ? Math.min(100, Math.round((configured / plantTarget) * 100))
                      : 0;
                    const arcColor = coveragePct >= 80 ? '#0284C7' : coveragePct >= 50 ? '#64748B' : '#F87171';
                    const arcFill  = arcFull * (coveragePct / 100);
                    const isSelected = selectedPlantId === plant.id;

                    return (
                      <div
                        key={plant.id}
                        className="group/plant cursor-pointer"
                        onClick={() => setSelectedPlantId(isSelected ? null : plant.id)}
                        style={{
                          position: 'relative',
                          backgroundColor: isSelected ? '#EFF6FF' : 'white',
                          borderRadius: 16,
                          padding: '18px 20px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 16,
                          minWidth: 260,
                          border: isSelected ? '1.5px solid #0284C7' : '1px solid #E2E8F0',
                          boxShadow: isSelected
                            ? '0 0 0 3px rgba(2,132,199,0.12), 0 2px 8px rgba(0,0,0,0.06)'
                            : '0 1px 3px rgba(0,0,0,0.04)',
                          opacity: count === 0 && plantTarget === 0 ? 0.6 : 1,
                          transition: 'all 0.15s',
                        }}
                      >
                        {/* Delete button */}
                        <button
                          onClick={e => { e.stopPropagation(); handleDeletePlant(plant.id); }}
                          className="absolute top-2 right-2 w-5 h-5 rounded-full items-center justify-center opacity-0 group-hover/plant:opacity-100 hidden group-hover/plant:flex transition-all"
                          style={{ color: '#94A3B8', backgroundColor: '#F1F5F9' }}
                          onMouseEnter={e => { e.currentTarget.style.color = '#f87171'; e.currentTarget.style.backgroundColor = '#FEF2F2'; }}
                          onMouseLeave={e => { e.currentTarget.style.color = '#94A3B8'; e.currentTarget.style.backgroundColor = '#F1F5F9'; }}
                          title="Delete plant"
                        >
                          <X style={{ width: 10, height: 10 }} />
                        </button>

                        {/* Arc gauge */}
                        <div style={{ position: 'relative', flexShrink: 0 }}>
                          <svg width="80" height="80" viewBox="0 0 80 80">
                            <circle
                              cx="40" cy="40" r={r}
                              fill="none"
                              stroke="#F1F5F9"
                              strokeWidth={7}
                              strokeLinecap="round"
                              strokeDasharray={`${arcFull} ${circ - arcFull}`}
                              transform="rotate(135 40 40)"
                            />
                            <circle
                              cx="40" cy="40" r={r}
                              fill="none"
                              stroke={arcColor}
                              strokeWidth={7}
                              strokeLinecap="round"
                              strokeDasharray={`${arcFill} ${circ - arcFill}`}
                              transform="rotate(135 40 40)"
                              style={{ transition: 'stroke-dasharray 0.6s ease-out' }}
                            />
                          </svg>
                          <div style={{
                            position: 'absolute', inset: 0,
                            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                          }}>
                            <span style={{ fontSize: 16, fontWeight: 900, color: arcColor, lineHeight: 1 }}>
                              {coveragePct}%
                            </span>
                          </div>
                        </div>

                        {/* Info */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{
                            fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
                            color: isSelected ? '#0284C7' : '#64748B', margin: 0,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
                            {plant.name}
                          </p>
                          {plant.description && (
                            <p style={{
                              fontSize: 10, color: '#94A3B8', margin: '2px 0 0',
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                              {plant.description}
                            </p>
                          )}

                          {/* Machine count */}
                          {plantTarget > 0 ? (
                            <>
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: 3, margin: '8px 0 5px' }}>
                                <span style={{ fontSize: 22, fontWeight: 900, color: '#0F172A', lineHeight: 1 }}>
                                  {configured}
                                </span>
                                <span style={{ fontSize: 11, fontWeight: 600, color: '#94A3B8' }}>
                                  / {plantTarget} mach.
                                </span>
                              </div>
                              <div style={{ height: 4, backgroundColor: '#F1F5F9', borderRadius: 9999, overflow: 'hidden', marginBottom: 5 }}>
                                <div style={{ width: `${coveragePct}%`, height: '100%', backgroundColor: arcColor, borderRadius: 9999, transition: 'width 0.6s ease-out' }} />
                              </div>
                            </>
                          ) : (
                            <p style={{ fontSize: 12, fontWeight: 600, color: '#CBD5E1', margin: '8px 0 5px' }}>
                              No machines defined
                            </p>
                          )}

                          <p style={{ fontSize: 10, fontWeight: 600, color: '#CBD5E1', margin: 0 }}>
                            {count > 0
                              ? `${count} proj. · impl ${avgImpl}%`
                              : 'No projects assigned'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Create plant button when no plants exist yet */}
            {plants.length === 0 && (
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4">
                <div>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Create your first plant</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Group projects by plant to track progress per facility</p>
                </div>
                <button
                  onClick={() => setCreatePlantOpen(true)}
                  className="shrink-0 flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-4 py-2 text-[10px] font-bold transition-all active:scale-95 shadow-sm"
                >
                  <Plus className="w-3 h-3" /> New Plant
                </button>
              </div>
            )}

            {/* ── Etiquetas de área ── */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                Labels
              </span>
              {areaLabels.map(label => (
                <span
                  key={label}
                  className="group/label inline-flex items-center gap-1.5 bg-sky-50 dark:bg-sky-950/20 text-sky-700 dark:text-sky-400 border border-sky-100 dark:border-sky-900/30 rounded-full px-3 py-1 text-[10px] font-bold"
                >
                  {label}
                  <button
                    onClick={() => handleDeleteLabel(label)}
                    className="opacity-0 group-hover/label:opacity-100 transition-opacity"
                    style={{ color: '#94A3B8', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 0 }}
                    onMouseEnter={e => { e.currentTarget.style.color = '#f87171'; }}
                    onMouseLeave={e => { e.currentTarget.style.color = '#94A3B8'; }}
                    title="Delete label"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {showLabelInput ? (
                <div className="flex items-center gap-1.5">
                  <input
                    autoFocus
                    type="text"
                    value={newLabelValue}
                    onChange={e => setNewLabelValue(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleAddLabel();
                      if (e.key === 'Escape') { setShowLabelInput(false); setNewLabelValue(''); }
                    }}
                    placeholder="New label..."
                    className="bg-slate-50 dark:bg-slate-950 border border-sky-300 dark:border-sky-700 rounded-full px-3 py-1 text-[10px] font-bold text-slate-800 dark:text-slate-200 focus:outline-none w-32"
                  />
                  <button onClick={handleAddLabel} className="text-[10px] font-bold text-sky-600 hover:text-sky-800 dark:hover:text-sky-400">Add</button>
                  <button onClick={() => { setShowLabelInput(false); setNewLabelValue(''); }} className="text-[10px] font-bold text-slate-400 hover:text-slate-600">Cancel</button>
                </div>
              ) : (
                <button
                  onClick={() => setShowLabelInput(true)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                >
                  <Plus className="w-3 h-3" /> New Label
                </button>
              )}
            </div>

            {/* ── Progress by label ── */}
            {areaLabels.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  Progress by Label
                </p>
                <div className="flex flex-wrap gap-3">
                  {areaLabels.map(label => {
                    const stats  = labelStats[label];
                    const count  = stats?.count ?? 0;
                    const avgImpl = count > 0 ? Math.round(stats.totalImpl / count) : 0;
                    const configured = stats?.configuredMachines ?? 0;
                    const totalMach  = stats?.totalMachines ?? 0;
                    const completed  = stats?.completed ?? 0;
                    const coveragePct = totalMach > 0
                      ? Math.min(100, Math.round((configured / totalMach) * 100))
                      : avgImpl;
                    const arcColor = '#0284C7';
                    const r       = 30;
                    const circ    = 2 * Math.PI * r;
                    const arcFull = circ * 0.75;
                    const arcFill = arcFull * (avgImpl / 100);
                    return (
                      <div
                        key={label}
                        style={{
                          backgroundColor: 'white',
                          borderRadius: 16,
                          padding: '18px 20px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 16,
                          minWidth: 240,
                          border: '1px solid #E2E8F0',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                          opacity: count === 0 ? 0.55 : 1,
                        }}
                      >
                        {/* Arc gauge */}
                        <div style={{ position: 'relative', flexShrink: 0 }}>
                          <svg width="80" height="80" viewBox="0 0 80 80">
                            <circle cx="40" cy="40" r={r} fill="none" stroke="#F1F5F9" strokeWidth={7} strokeLinecap="round"
                              strokeDasharray={`${arcFull} ${circ - arcFull}`} transform="rotate(135 40 40)" />
                            <circle cx="40" cy="40" r={r} fill="none" stroke={arcColor} strokeWidth={7} strokeLinecap="round"
                              strokeDasharray={`${arcFill} ${circ - arcFill}`} transform="rotate(135 40 40)"
                              style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
                          </svg>
                          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                            <span style={{ fontSize: 16, fontWeight: 900, color: arcColor, lineHeight: 1 }}>{avgImpl}%</span>
                          </div>
                        </div>

                        {/* Info */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#64748B', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {label}
                          </p>
                          {totalMach > 0 ? (
                            <>
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: 3, margin: '8px 0 5px' }}>
                                <span style={{ fontSize: 22, fontWeight: 900, color: '#0F172A', lineHeight: 1 }}>{configured}</span>
                                <span style={{ fontSize: 11, fontWeight: 600, color: '#94A3B8' }}>/ {totalMach} mach.</span>
                              </div>
                              <div style={{ height: 4, backgroundColor: '#F1F5F9', borderRadius: 9999, overflow: 'hidden', marginBottom: 5 }}>
                                <div style={{ width: `${coveragePct}%`, height: '100%', backgroundColor: arcColor, borderRadius: 9999, transition: 'width 0.6s ease-out' }} />
                              </div>
                            </>
                          ) : (
                            <p style={{ fontSize: 12, fontWeight: 600, color: '#CBD5E1', margin: '8px 0 5px' }}>
                              {count === 0 ? 'No projects' : 'No machines defined'}
                            </p>
                          )}
                          <p style={{ fontSize: 10, fontWeight: 600, color: '#CBD5E1', margin: 0 }}>
                            {count > 0 ? `${count} proj. · ${completed} completed` : 'No projects assigned'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Project list */}
            <div id="report-projects" />
            {(() => {
              const selectedPlant = selectedPlantId ? plants.find(pl => pl.id === selectedPlantId) : null;
              const visibleProjects = selectedPlant
                ? projects.filter(p => p.plant?.trim() === selectedPlant.name)
                : projects;
              const avgImpl = visibleProjects.length
                ? Math.round(visibleProjects.reduce((s, p) => s + (p.implementationPercent ?? 0), 0) / visibleProjects.length)
                : 0;
              const totalMachines = visibleProjects.reduce((s, p) => s + p.totalMachines, 0);
              const totalConfig   = visibleProjects.reduce((s, p) => s + Math.round((p.phases?.phase3 ?? 0) / 100 * p.totalMachines), 0);
              const totalPend     = totalMachines - totalConfig;
              const completed     = visibleProjects.filter(p => (p.implementationPercent ?? 0) === 100).length;
              const inProgress    = visibleProjects.filter(p => { const i = p.implementationPercent ?? 0; return i >= 25 && i < 100; }).length;
              const notStarted    = visibleProjects.filter(p => (p.implementationPercent ?? 0) < 25).length;
              const totalCases    = visibleProjects.reduce((s, p) => s + (p.findings ?? []).length, 0);
              const openCases     = visibleProjects.reduce((s, p) => s + (p.findings ?? []).filter(f => f.status === 'open').length, 0);
              return (
                <div className="space-y-3">
                  {/* Executive summary strip */}
                  <div id="report-summary" />
                  {visibleProjects.length > 0 && (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(6, 1fr)',
                      gap: 10,
                    }}>
                      {[
                        { label: selectedPlant ? `Projects · ${selectedPlant.name}` : 'Projects', value: String(visibleProjects.length), color: '#0F172A', sub: 'total registered' },
                        { label: 'Avg. Impl.',      value: `${avgImpl}%`,           color: avgImpl >= 80 ? '#10B981' : avgImpl >= 25 ? '#0090FF' : '#94A3B8', sub: 'implementation progress' },
                        { label: 'Completed',       value: String(completed),       color: '#10B981',  sub: '100% implementation'  },
                        { label: 'In Progress',     value: String(inProgress),      color: '#0090FF',  sub: '≥25% implemented'    },
                        { label: 'Not Started',     value: String(notStarted),      color: '#94A3B8',  sub: 'under 25%'         },
                        { label: 'Cases',           value: String(totalCases),      color: openCases > 0 ? '#F87171' : '#34D399', sub: openCases > 0 ? `${openCases} open` : 'none open' },
                      ].map(({ label, value, color, sub }) => (
                        <div key={label} style={{
                          background: 'white', border: '1px solid #E2E8F0',
                          borderRadius: 12, padding: '16px 18px',
                        }}>
                          <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.1em', margin: 0 }}>{label}</p>
                          <p style={{ fontSize: 30, fontWeight: 900, color, margin: '6px 0 3px', lineHeight: 1 }}>{value}</p>
                          <p style={{ fontSize: 10, color: '#CBD5E1', fontWeight: 600, margin: 0 }}>{sub}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Table */}
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ border: '1px solid #E2E8F0', borderRadius: 16, overflow: 'hidden', background: 'white', width: '100%' }}>
                      {/* Column headers */}
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: PROJECT_GRID_COLS,
                        alignItems: 'center',
                        backgroundColor: '#F1F5F9',
                        padding: '10px 16px 10px 19px',
                      }}>
                        {['Project', 'Impl.', 'Machines', 'Status', 'Created', ''].map(h => (
                          <span key={h} style={{
                            fontSize: 9, fontWeight: 700, color: '#94A3B8',
                            letterSpacing: '0.12em', textTransform: 'uppercase',
                          }}>
                            {h}
                          </span>
                        ))}
                      </div>
                      {/* Rows */}
                      <AnimatePresence mode="popLayout">
                        {visibleProjects.map(p => (
                          <ProjectCard
                            key={p.id}
                            project={p}
                            onDelete={handleDeleteProject}
                            onOpenDetail={() => setSelectedProject(p)}
                          />
                        ))}
                      </AnimatePresence>
                      {visibleProjects.length === 0 && (
                        <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                          <p style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 600 }}>
                            {selectedPlant
                              ? `No projects in plant "${selectedPlant.name}"`
                              : 'No saved projects'
                            }
                          </p>
                        </div>
                      )}
                      {/* Summary footer */}
                      {visibleProjects.length > 1 && (
                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: PROJECT_GRID_COLS,
                          alignItems: 'center',
                          backgroundColor: '#F8FAFC',
                          borderTop: '2px solid #E2E8F0',
                          padding: '10px 16px 10px 19px',
                        }}>
                          <span style={{ fontSize: 9, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                            Summary · {visibleProjects.length} projects{selectedPlant ? ` · ${selectedPlant.name}` : ''}
                          </span>
                          <div>
                            <p style={{ fontSize: 20, fontWeight: 900, color: avgImpl >= 25 ? '#0090FF' : '#94A3B8', margin: 0, lineHeight: 1 }}>{avgImpl}%</p>
                            <p style={{ fontSize: 9, color: '#CBD5E1', margin: '3px 0 0', fontWeight: 700, textTransform: 'uppercase' }}>average</p>
                          </div>
                          <div style={{ display: 'flex', gap: 5 }}>
                            {[
                              { label: 'Total',   value: totalMachines, color: '#0F172A' },
                              { label: 'Config.', value: totalConfig,   color: '#0090FF' },
                              { label: 'Pend.',   value: totalPend,     color: '#94A3B8' },
                            ].map(({ label, value, color }) => (
                              <div key={label} style={{ flex: 1, textAlign: 'center', backgroundColor: '#F1F5F9', borderRadius: 6, padding: '5px 3px' }}>
                                <p style={{ fontSize: 16, fontWeight: 800, color, margin: 0, lineHeight: 1 }}>{value}</p>
                                <p style={{ fontSize: 8, color: '#CBD5E1', margin: '2px 0 0', fontWeight: 700, textTransform: 'uppercase' }}>{label}</p>
                              </div>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {completed > 0 && (
                              <span style={{ fontSize: 9, fontWeight: 700, color: '#10B981', backgroundColor: '#ECFDF5', borderRadius: 9999, padding: '3px 9px' }}>
                                {completed} ✓
                              </span>
                            )}
                            {inProgress > 0 && (
                              <span style={{ fontSize: 9, fontWeight: 700, color: '#0090FF', backgroundColor: '#EFF6FF', borderRadius: 9999, padding: '3px 9px' }}>
                                {inProgress} in progress
                              </span>
                            )}
                            {notStarted > 0 && (
                              <span style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', backgroundColor: '#F8FAFC', borderRadius: 9999, padding: '3px 9px' }}>
                                {notStarted} not started
                              </span>
                            )}
                          </div>
                          <span />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* ── Casos Levantados ── */}
            <div id="report-cases" />
            <AllFindingsPanel
              projects={selectedPlantId
                ? projects.filter(p => p.plant?.trim() === plants.find(pl => pl.id === selectedPlantId)?.name)
                : projects}
              selectedPlantName={selectedPlantId ? plants.find(pl => pl.id === selectedPlantId)?.name : undefined}
              onOpenProject={(id) => {
                const p = projects.find(x => x.id === id);
                if (p) setSelectedProject(p);
              }}
            />
          </div>
        )}

        {/* Drag and Drop Uploader Area */}
        <div id="report-upload" />
        <div
          className={`relative border-2 border-dashed rounded-3xl p-8 transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20'
              : file 
                ? 'border-emerald-200 bg-white dark:bg-slate-900 dark:border-emerald-900/30' 
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 bg-white dark:bg-slate-900 hover:bg-slate-50/50 dark:hover:bg-slate-850/50'
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => document.getElementById('excel-file-input')?.click()}
        >
          <input
            id="excel-file-input"
            type="file"
            className="hidden"
            accept=".xlsx, .xls, .csv"
            onChange={handleFileInput}
          />
          
          <div className="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mb-4 shadow-sm">
            <UploadCloud className="w-7 h-7" />
          </div>

          {file ? (
            <div className="space-y-1.5 animate-fade-in">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{file.name}</p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono font-bold uppercase">{(file.size / 1024).toFixed(1)} KB • {file.name.toLowerCase().endsWith('.csv') ? 'CSV Document' : 'Excel Spreadsheet'}</p>
              <div className="pt-2 flex justify-center">
                <span className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 font-mono text-[9px] font-bold px-2 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-900/30 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Ready
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Drag and drop your Excel or CSV file here or <span className="text-emerald-600 dark:text-emerald-450 font-extrabold">browse your files</span>
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 max-w-xs">
                Supports standard spreadsheet formats .xlsx, .xls and flat CSV files
              </p>
            </div>
          )}
        </div>

        {/* Copy-paste Backup Section (DLP Bypass compliance) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4">
          <button
            type="button"
            onClick={() => setShowPasteArea(!showPasteArea)}
            className="flex items-center justify-between w-full text-left focus:outline-none cursor-pointer"
          >
            <div>
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                🔒 File uploads blocked by corporate policies (DLP)?
              </h4>
              <p className="text-[10px] text-slate-400 dark:text-slate-550 mt-0.5">
                If your company blocks file uploads in Google Chrome, click here to paste the CSV content directly.
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-450 hover:text-emerald-700">
              {showPasteArea ? 'Hide' : 'Paste text'}
            </span>
          </button>

          {showPasteArea && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 animate-slide-up">
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                Open your CSV file in Notepad, copy all content (<kbd className="bg-slate-100 dark:bg-slate-850 dark:text-slate-350 px-1 rounded font-mono font-bold text-[9px]">Ctrl+A</kbd> and <kbd className="bg-slate-100 dark:bg-slate-850 dark:text-slate-350 px-1 rounded font-mono font-bold text-[9px]">Ctrl+C</kbd>) and paste it below:
              </p>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={`OP;Description;StationID;StationName;ParentAssembly;AssignedComponent\n1616;Assemble Bushing;SD802524X02;OP83A: Assemble Tele Bushing - Station 2;T_BUSH;LJCKT\n1616;Assemble Bushing;SD802524X03;OP83A: Assemble Tele Bushing - Station 3;T_BUSH;NONE`}
                rows={6}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-205 dark:border-slate-800 rounded-2xl p-4 font-mono text-[11px] text-slate-705 dark:text-slate-205 focus:ring-2 focus:ring-emerald-500 focus:outline-none transition-all placeholder:text-slate-400 select-text"
              />
              <button
                type="button"
                onClick={handleAnalyzePastedCsv}
                disabled={loading || !pastedText.trim()}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Analyze Pasted CSV Text
              </button>
            </div>
          )}
        </div>

        {/* Loading / Processing animation state */}
        {loading && (
          <div className="bg-emerald-50/30 border border-emerald-100/50 rounded-3xl p-6 flex flex-col items-center justify-center text-center space-y-3.5 animate-pulse">
            <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
            <div>
              <p className="text-xs font-bold text-slate-800">Analyzing Document Matrix...</p>
              <p className="text-[10px] text-slate-400 font-mono mt-1 font-semibold">{parsingStep}</p>
            </div>
            {/* Bento micro loading track */}
            <div className="w-48 h-1 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full animate-infinite-loading"></div>
            </div>
          </div>
        )}

        {/* Parsed records grid table */}
        {parsedStations.length > 0 && !loading && (
          <div id="report-stations" className="space-y-4 animate-fade-in">
            
            {/* Bento Metric Stats Overview */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block font-mono">Total Operations</span>
                <span className="text-xl font-black text-slate-850 dark:text-slate-100 mt-1 block">
                  {new Set(parsedStations.map(x => x.opNumber + (x.opSuffix || ''))).size}
                </span>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block font-mono">Total Stations Mapped</span>
                <span className="text-xl font-black text-slate-850 dark:text-slate-100 mt-1 block">{parsedStations.length}</span>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block font-mono">Assemblies Found</span>
                <span className="text-xl font-black text-indigo-650 dark:text-indigo-400 mt-1 block">
                  {new Set(parsedStations.map(x => x.parentAssembly)).size}
                </span>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block font-mono">Components Assigned</span>
                <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 block">
                  {parsedStations.filter(x => x.isAsmOP_or_FTC === 1).length}
                </span>
              </div>
            </div>

            {/* List Table Container */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs flex flex-col">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-col">
                  <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Mapped Stations Preview list ({filteredStations.length === parsedStations.length ? parsedStations.length : `${filteredStations.length} / ${parsedStations.length}`})
                  </span>
                  <span className="text-[9px] font-extrabold text-slate-400 dark:text-slate-550 uppercase tracking-wider mt-0.5 font-mono">
                    Rows parsed successfully
                  </span>
                </div>
                
                {/* Modern Toolbar (Section 3.1 & 3.2 compliance) */}
                <div className="flex items-center gap-3 self-stretch md:self-auto">
                  {/* Search Input */}
                  <div className="relative flex-1 md:w-64">
                    <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by ID, OP, or name..."
                      className="w-full pl-9 pr-4 py-1.5 text-[11px] border border-slate-205 dark:border-slate-800 rounded-full focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 placeholder-slate-400 dark:placeholder-slate-550 transition-all font-medium"
                    />
                  </div>

                  {/* Upload new / different file */}
                  <button
                    type="button"
                    onClick={() => document.getElementById('excel-file-input')?.click()}
                    title="Upload another file"
                    className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-800 dark:hover:border-slate-500 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 active:scale-95 transition-all shadow-xs cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                  </button>

                  {/* Export CSV */}
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    title="Export list to CSV"
                    className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-800 dark:hover:border-slate-500 flex items-center justify-center text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500 active:scale-95 transition-all shadow-xs cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  {/* Refresh / Re-map file */}
                  <button
                    type="button"
                    onClick={handleReloadFile}
                    title="Reload and re-map file"
                    className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-800 dark:hover:border-slate-550 flex items-center justify-center text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-500 active:scale-95 transition-all shadow-xs cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  {selectedStationIds.length > 0 && (
                    <button
                      type="button"
                      onClick={handleOpenBatchModal}
                      className="bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-[10.5px] uppercase px-4 py-1.5 rounded-full transition-all active:scale-95 shadow-sm hover:shadow-sky-100 flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Batch Insert ({selectedStationIds.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Validation alert banner (Point 2 compliance) */}
              {schemaValidation && (
                <div className={`mx-6 mt-4 p-4 rounded-2xl border ${
                  schemaValidation.isValid 
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/30 text-emerald-800 dark:text-emerald-300' 
                    : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/30 text-rose-800 dark:text-rose-300'
                } flex flex-col gap-1.5`}>
                  <div className="flex items-center gap-2">
                    <AlertCircle className={`w-4 h-4 ${schemaValidation.isValid ? 'text-emerald-600' : 'text-rose-600'}`} />
                    <span className="text-[10px] font-black uppercase tracking-wider">
                      {schemaValidation.isValid 
                        ? 'Spreadsheet Validation Approved' 
                        : 'Critical Errors in Spreadsheet Structure'}
                    </span>
                  </div>
                  {schemaValidation.errors.map((err, idx) => (
                    <p key={idx} className="text-[10px] font-semibold leading-normal pl-6">
                      • {err}
                    </p>
                  ))}
                  {schemaValidation.warnings.map((warn, idx) => (
                    <p key={idx} className="text-[10px] font-semibold leading-normal pl-6 text-amber-700">
                      ⚠ {warn}
                    </p>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto max-h-[400px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 text-[9px] font-extrabold uppercase tracking-widest text-slate-400 border-b border-slate-100">
                      <th className="py-3 px-5 text-center w-10">
                        <input
                          type="checkbox"
                          checked={
                            filteredStations.filter(item => !operations.some(op => op.StationID.trim().toUpperCase() === item.stationId.trim().toUpperCase())).length > 0 &&
                            filteredStations.filter(item => !operations.some(op => op.StationID.trim().toUpperCase() === item.stationId.trim().toUpperCase())).every(item => selectedStationIds.includes(item.stationId))
                          }
                          onChange={() => handleToggleSelectAll(filteredStations)}
                          className="w-4 h-4 accent-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-5">OP</th>
                      <th className="py-3 px-5">Station ID</th>
                      <th className="py-3 px-5">Station Name (Cleaned)</th>
                      <th className="py-3 px-5">Parent Assembly</th>
                      <th className="py-3 px-5 text-center">Assigned Component</th>
                      <th className="py-3 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-700">
                    {filteredStations.map((item, idx) => {
                      const exists = operations.some(op => op.StationID.trim().toUpperCase() === item.stationId.trim().toUpperCase());
                      const isSelected = selectedParsedStation?.stationId === item.stationId;
                      
                      return (
                        <tr 
                          key={idx} 
                          onClick={() => setSelectedParsedStation(item)}
                          className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                            isSelected 
                              ? 'bg-sky-50/40 dark:bg-sky-950/20 border-l-[3px] border-l-sky-500' 
                              : ''
                          }`}
                        >
                          <td className="py-3.5 px-5 text-center w-10">
                            {!exists && (
                              <input
                                type="checkbox"
                                checked={selectedStationIds.includes(item.stationId)}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  handleToggleSelectStation(item.stationId);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 accent-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
                              />
                            )}
                          </td>
                          <td className="py-3.5 px-5 font-mono font-bold text-slate-800 dark:text-slate-200">OP {item.opNumber}{item.opSuffix || ''}</td>
                          <td className="py-3.5 px-5 font-mono font-black text-sky-700 dark:text-sky-400">{item.stationId}</td>
                          <td className="py-3.5 px-5 font-bold truncate max-w-[200px] dark:text-slate-100" title={item.stationName}>
                            {item.stationName}
                          </td>
                          <td className="py-3.5 px-5">
                            <span className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold px-2 py-0.5 rounded-lg font-mono">
                              {item.parentAssembly}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-center">
                            {item.isAsmOP_or_FTC === 1 ? (
                              <span className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 font-extrabold text-[9px] px-2 py-0.5 rounded-full border border-emerald-100 dark:border-emerald-900/30">
                                Yes ({item.componentsList.slice(1).filter(c => c && c.trim().toUpperCase() !== 'NONE' && c.trim() !== '').join(', ') || 'N/A'})
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500 font-bold text-[9px]">No</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            {exists ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/30 text-emerald-700 dark:text-emerald-450 text-[10px] font-extrabold px-2.5 py-1.5 rounded-xl shadow-xs">
                                <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-450 shrink-0" />
                                Created / In DB
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenInsertModal(item);
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-4 py-1.5 rounded-xl transition-all shadow-xs active:scale-95 cursor-pointer inline-flex items-center gap-1.5"
                              >
                                <Play className="w-3 h-3 animate-pulse" /> Insert
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

      </div>

      {/* Sidebar Details Panel (Point 4 & Traceability variables) */}
      {selectedParsedStation && (
        <aside className="w-full lg:w-[420px] bg-[#0A1128] border-l border-[#132247] flex flex-col max-h-screen relative shadow-2xl shrink-0 z-40 text-slate-100 animate-slide-in">
          
          {/* Header controls (close button & StationID badge) */}
          <div className="px-6 pt-5 pb-2 flex items-center justify-between">
            <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase">
              SELECTED STATION SPECS
            </span>
            <div className="flex items-center gap-3">
              <span className="bg-[#0070F3] text-white font-mono font-black text-[9.5px] px-3.5 py-1 rounded-xl border border-sky-400/20 shadow-sm uppercase tracking-wide">
                {selectedParsedStation.stationId}
              </span>
              <button
                onClick={() => setSelectedParsedStation(null)}
                className="w-7 h-7 rounded-lg bg-slate-950/60 hover:bg-[#132247] text-slate-400 hover:text-white flex items-center justify-center transition-all cursor-pointer border border-[#1E2D56] shadow-xs active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-6 pb-4 border-b border-[#132247] shrink-0">
            <h3 className="text-base font-black text-white leading-tight mt-1 truncate" title={selectedParsedStation.stationName}>
              OP {selectedParsedStation.opNumber}{selectedParsedStation.opSuffix || ''}: {selectedParsedStation.stationName}
            </h3>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar select-text bg-[#0A1128]">
            
            {/* Warning Callout for Mapping Problems */}
            {selectedParsedStation.mappingError && (
              <div className="bg-rose-950/20 border border-rose-900/50 rounded-2xl p-4 text-[11px] text-rose-350 leading-relaxed flex items-start gap-2.5 animate-pulse">
                <AlertTriangle className="w-4 h-4 text-rose-505 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-[12px] text-rose-300 block mb-0.5">Mapping Warning</span>
                  {selectedParsedStation.mappingError}
                </div>
              </div>
            )}

            {/* Warning Callout for Parent Assembly Detection Problems */}
            {selectedParsedStation.parentAssemblyWarning && (
              <div className="bg-amber-950/20 border border-amber-900/50 rounded-2xl p-4 text-[11px] text-amber-200 leading-relaxed flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-[12px] text-amber-300 block mb-0.5">Parent Assembly Warning</span>
                  {selectedParsedStation.parentAssemblyWarning}
                </div>
              </div>
            )}

            {/* Section 1: Relational Hierarchy Paths */}
            <div className="space-y-3">
              <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5 text-sky-400" /> RELATIONAL HIERARCHY PATHS
              </span>
              
              <div className="bg-[#111A35]/80 border border-[#1E2E5D] rounded-3xl p-5 space-y-4 shadow-sm">
                <div>
                  <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Database System Container</span>
                  <span className="text-[11.5px] font-extrabold text-white mt-1 block font-mono truncate">
                    [{targetDb}].[dbo].[TA_LINE_OPERATION]
                  </span>
                </div>
                
                <div className="grid grid-cols-2 gap-4 border-t border-[#1E2D56]/60 pt-4">
                  <div>
                    <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Operation Group Key</span>
                    <span className="text-[11.5px] font-black text-sky-400 font-mono mt-0.5 block">
                      {selectedParsedStation.groupKey}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Comp Assembly Def</span>
                    <span className="text-[11.5px] font-black text-white font-mono mt-0.5 block">
                      {selectedParsedStation.parentAssembly}
                    </span>
                  </div>
                </div>

                <div className="border-t border-[#1E2D56]/60 pt-4">
                  <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Complex FTQ Verification Matrix</span>
                  <span className="text-[11px] font-bold text-slate-300 mt-1 block leading-relaxed font-semibold">
                    {selectedParsedStation.isAsmOP_or_FTC === 1 
                      ? 'Enabled (Active Assembly Component Mapping)' 
                      : 'Disabled (Standard Verification)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 2: Assembly Specs */}
            <div className="space-y-3">
              <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" /> ASSEMBLY COMPONENT SPECIFICATIONS
              </span>

              <div className="bg-[#111A35]/80 border border-[#1E2E5D] rounded-3xl p-5 space-y-4 shadow-sm">
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Active Component (Parent)</span>
                  <div className="flex items-center gap-2 mt-2 bg-[#090F1E] border border-[#1E2D56] p-3 rounded-2xl">
                    <span className="bg-sky-950/50 border border-sky-500/30 text-sky-400 font-mono text-[10px] font-bold px-2 py-0.5 rounded-lg shrink-0">
                      {selectedParsedStation.parentAssembly}
                    </span>
                    <span className="text-[11.5px] font-bold text-white font-mono truncate">
                      {selectedParsedStation.parentAssembly} Parent Assembly
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-[#1E2D56]/60 pt-4">
                  <div className="bg-[#090F1E] border border-[#1E2D56] p-3 rounded-2xl text-center">
                    <span className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Assembly Level</span>
                    <span className="text-[11px] font-black text-white mt-1 block font-semibold">Main Assembly</span>
                  </div>
                  <div className="bg-[#090F1E] border border-[#1E2D56] p-3 rounded-2xl text-center">
                    <span className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider block font-mono">Traceability Control</span>
                    <span className="text-[11px] font-black text-white mt-1 block font-semibold text-sky-400">
                      {selectedParsedStation.isAsmOP_or_FTC === 1 ? 'Mandatory Serial' : 'Standard Pass'}
                    </span>
                  </div>
                </div>

                {selectedParsedStation.isAsmOP_or_FTC === 1 && selectedParsedStation.componentsList.length > 1 && (
                  <div className="border-t border-[#1E2D56]/60 pt-4 space-y-2">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block font-mono">
                      Child Components Assembled Here ({selectedParsedStation.componentsList.length - 1})
                    </span>
                    <div className="space-y-2">
                      {selectedParsedStation.componentsList.slice(1).map((comp, cIdx) => (
                        <div key={cIdx} className="bg-[#16224A] border border-[#1E2E5D] p-3 rounded-2xl flex items-center justify-between text-[11px] shadow-3xs">
                          <span className="font-mono font-bold text-sky-400">{comp}</span>
                          <span className="text-slate-350 font-medium">Child Component</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Section 3: Traceability Variables */}
            <div className="space-y-3">
              <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-sky-400" /> TRACEABILITY VARIABLES (RESULT DATA)
              </span>

              {selectedParsedStation.traceabilityFields && selectedParsedStation.traceabilityFields.length > 0 ? (
                <div className="bg-[#111A35]/80 border border-[#1E2E5D] rounded-3xl p-5 space-y-2 shadow-sm">
                  <div className="max-h-[250px] overflow-y-auto custom-scrollbar pr-1 space-y-2">
                    {selectedParsedStation.traceabilityFields.map((field, fIdx) => (
                      <div key={fIdx} className="bg-[#090F1E] border border-[#1E2D56]/80 p-3 rounded-2xl flex items-center gap-3 shadow-3xs">
                        <span className="w-6 h-6 rounded-lg bg-sky-950/60 border border-sky-500/30 text-sky-400 font-mono text-[10px] font-black flex items-center justify-center shrink-0">
                          {field.index}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-100 uppercase tracking-wide truncate">
                          {field.description}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-[#111A35]/80 border border-[#1E2E5D] rounded-3xl p-5 text-center text-[10px] font-extrabold text-slate-400 font-mono italic shadow-sm">
                  No traceability variables ("Send Results Information") were detected for this station.
                </div>
              )}
            </div>

            {/* Section 4: Part Status Codes */}
            <div className="space-y-3">
              <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-sky-400" /> PART STATUS CODES
              </span>

              <div className="bg-[#111A35]/80 border border-[#1E2E5D] rounded-3xl p-5 space-y-4 shadow-sm">
                {/* Good Statuses */}
                <div className="space-y-2.5">
                  <span className="text-[9.5px] font-bold text-emerald-400 uppercase tracking-wider block font-mono">
                    Acceptance / Good Codes
                  </span>
                  
                  {selectedParsedStation.goodStatuses && selectedParsedStation.goodStatuses.length > 0 ? (
                    <div className="max-h-[150px] overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                      {selectedParsedStation.goodStatuses.map((st, sIdx) => (
                        <div key={sIdx} className="bg-[#090F1E] border border-[#1E2D56]/60 p-2.5 rounded-xl flex items-center gap-3">
                          <span className="bg-emerald-950/50 border border-emerald-500/30 text-emerald-400 font-mono text-[9.5px] font-bold px-2 py-0.5 rounded-lg shrink-0 min-w-[36px] text-center">
                            {st.code}
                          </span>
                          <span className="text-[10.5px] text-slate-200 font-medium truncate">
                            {st.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-[#090F1E] border border-[#1E2D56]/60 p-3 rounded-xl text-center text-[10px] font-bold text-slate-400 font-mono italic">
                      No acceptance codes were found in the Excel file.
                    </div>
                  )}
                </div>

                {/* Reject Statuses */}
                <div className="space-y-2.5 border-t border-[#1E2D56]/60 pt-4">
                  <span className="text-[9.5px] font-bold text-rose-400 uppercase tracking-wider block font-mono">
                    Reject Codes
                  </span>

                  {selectedParsedStation.rejectStatuses && selectedParsedStation.rejectStatuses.length > 0 ? (
                    <div className="max-h-[150px] overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                      {selectedParsedStation.rejectStatuses.map((st, sIdx) => (
                        <div key={sIdx} className="bg-[#090F1E] border border-[#1E2D56]/60 p-2.5 rounded-xl flex items-center gap-3">
                          <span className="bg-rose-950/50 border border-rose-500/30 text-rose-400 font-mono text-[9.5px] font-bold px-2 py-0.5 rounded-lg shrink-0 min-w-[36px] text-center">
                            {st.code}
                          </span>
                          <span className="text-[10.5px] text-slate-200 font-medium truncate">
                            {st.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-[#090F1E] border border-[#1E2D56]/60 p-3 rounded-xl text-center text-[10px] font-bold text-slate-400 font-mono italic">
                      No reject codes were found in the Excel file.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Section 5: SQL Query Context Lookup */}
            <div className="space-y-3">
              <span className="text-[#38BDF8] text-[9.5px] font-black tracking-widest block font-mono uppercase flex items-center gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 text-sky-400" /> SQL QUERY CONTEXT LOOKUP
              </span>
              <div className="bg-[#050B14] border border-[#1E2D56] p-4 rounded-2xl font-mono text-[10px] leading-relaxed overflow-x-auto text-slate-300 shadow-inner select-text">
                <span className="text-sky-400">SELECT</span> * <span className="text-sky-400">FROM</span> <span className="text-white">[{targetDb}].[dbo].[TA_LINE_OPERATION]</span><br />
                <span className="text-sky-400">WHERE</span> <span className="text-white">[StationID]</span> = <span className="text-emerald-400">'{selectedParsedStation.stationId}'</span>;
              </div>
            </div>

          </div>

        </aside>
      )}

      {/* Configuration & SQL Confirmation Modal */}
      {modalOpen && activeStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(2,13,40,0.75)', backdropFilter: 'blur(4px)' }}>
          <div className="w-full max-w-5xl flex flex-col overflow-hidden animate-scale-in" style={{ background: '#FFFFFF', borderRadius: '20px', border: '1px solid #E2E8F0', boxShadow: '0 24px 64px rgba(0,0,0,0.12)', maxHeight: '92vh' }}>

            {/* ── Modal Header ── */}
            <div style={{ background: '#FFFFFF', borderBottom: '1px solid #E2E8F0', padding: '20px 28px' }} className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-4">
                {/* Icon badge */}
                <div className="flex items-center justify-center rounded-xl" style={{ width: 44, height: 44, background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                  <Database className="w-5 h-5" style={{ color: '#0090FF' }} />
                </div>
                <div>
                  <h2 className="font-bold" style={{ fontSize: 16, color: '#0F172A', lineHeight: 1.3 }}>
                    {modalStep === 1 ? 'Configure Operation Group' : 'Configure & Register Station'}
                  </h2>
                  <p className="flex items-center gap-2 mt-0.5" style={{ fontSize: 12, color: '#64748B' }}>
                    <span style={{ fontFamily: 'monospace' }}>Station {activeStation.stationId}</span>
                    <span style={{ color: '#CBD5E1' }}>·</span>
                    <span>OP {activeStation.opNumber}{activeStation.opSuffix || ''}</span>
                  </p>
                </div>
              </div>

              {/* Step indicator pills */}
              <div className="flex items-center gap-3">
                {[
                  { n: 1, label: 'Operation Group' },
                  { n: 2, label: 'Station Details' },
                ].map((s, i) => (
                  <React.Fragment key={s.n}>
                    <div className="flex items-center gap-1.5">
                      <span className="flex items-center justify-center rounded-full text-xs font-bold" style={{
                        width: 24, height: 24,
                        background: modalStep === s.n ? '#0090FF' : modalStep > s.n ? '#D1FAE5' : '#F1F5F9',
                        color: modalStep === s.n ? '#FFF' : modalStep > s.n ? '#065F46' : '#94A3B8',
                        fontSize: 11
                      }}>
                        {modalStep > s.n ? <Check className="w-3 h-3" /> : s.n}
                      </span>
                      <span className="hidden sm:block font-semibold" style={{ fontSize: 12, color: modalStep === s.n ? '#0090FF' : modalStep > s.n ? '#065F46' : '#94A3B8' }}>
                        {s.label}
                      </span>
                    </div>
                    {i === 0 && <div style={{ width: 32, height: 1, background: modalStep > 1 ? '#0090FF' : '#E2E8F0' }} />}
                  </React.Fragment>
                ))}

                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="ml-4 flex items-center justify-center rounded-xl transition-all hover:bg-slate-100"
                  style={{ width: 36, height: 36, border: '1px solid #E2E8F0', color: '#94A3B8' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* ── Modal Body ── */}
            <div className="flex-1 overflow-y-auto min-h-0 custom-scrollbar select-text" style={{ background: '#F8FAFC', padding: '24px 28px' }}>
              <div className="flex flex-col lg:flex-row gap-6">

                {/* LEFT — Form */}
                <div className="flex-1 space-y-5">

                  {modalStep === 1 ? (
                    /* ══ STEP 1: GROUP CONFIGURATION ══ */
                    <>
                      {/* Card: Target Cell */}
                      <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: '20px 24px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                        <p className="font-semibold mb-3" style={{ fontSize: 12, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                          Destination Manufacturing Cell
                        </p>
                        <div className="relative">
                          <select
                            value={modalCellId}
                            onChange={(e) => handleModalCellChange(e.target.value ? Number(e.target.value) : '')}
                            style={{
                              width: '100%', background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                              borderRadius: 12, padding: '11px 40px 11px 14px',
                              fontSize: 14, fontWeight: 600, color: '#0F172A',
                              appearance: 'none', cursor: 'pointer', outline: 'none', transition: 'border-color 150ms'
                            }}
                            onFocus={e => (e.target.style.borderColor = '#0090FF')}
                            onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                          >
                            <option value="">— Select target cell —</option>
                            {cells.map(c => (
                              <option key={c.ID} value={c.ID}>{c.NAME} (ID: {c.ID})</option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#94A3B8' }} />
                        </div>
                      </div>

                      {/* Card: Operation Group */}
                      <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: '20px 24px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                        <div className="flex items-center justify-between mb-4">
                          <p className="font-semibold" style={{ fontSize: 12, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                            Operation Group (OP)
                          </p>
                          {/* Mode toggle */}
                          <div className="flex rounded-lg overflow-hidden" style={{ border: '1.5px solid #E2E8F0', background: '#F8FAFC' }}>
                            {(['existing', 'new'] as const).map(mode => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() => {
                                  if (mode === 'existing') {
                                    setGroupMode('existing');
                                    const matching = groups.filter(g => g.id_CELL === Number(modalCellId) && g.OP === activeStation.opNumber);
                                    if (matching.length > 0) {
                                      setSelectedGroupId(matching[0].id);
                                    } else if (!selectedGroupId) {
                                      setSelectedGroupId('');
                                    }
                                  } else {
                                    setGroupMode('new');
                                    setSelectedGroupId('');
                                  }
                                }}
                                style={{
                                  padding: '6px 14px', fontSize: 11, fontWeight: 700,
                                  letterSpacing: '0.04em', textTransform: 'uppercase',
                                  cursor: 'pointer', transition: 'all 150ms',
                                  background: groupMode === mode ? '#0090FF' : 'transparent',
                                  color: groupMode === mode ? '#FFFFFF' : '#94A3B8',
                                  border: 'none', outline: 'none',
                                }}
                              >
                                {mode === 'existing' ? 'Select Existing' : '+ Create New'}
                              </button>
                            ))}
                          </div>
                        </div>

                        {groupMode === 'existing' ? (
                          <div className="relative">
                            <select
                              value={selectedGroupId}
                              onChange={(e) => {
                                const val = e.target.value ? Number(e.target.value) : '';
                                setSelectedGroupId(val);
                                if (val !== '') {
                                  const matchedGrp = groups.find(g => g.id === val);
                                  if (matchedGrp) {
                                    setModalCellId(matchedGrp.id_CELL);
                                    setGrpOpNumber(matchedGrp.OP);
                                  }
                                }
                              }}
                              style={{
                                width: '100%', background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                                borderRadius: 12, padding: '11px 40px 11px 14px',
                                fontSize: 14, fontWeight: 600, color: '#0F172A',
                                appearance: 'none', cursor: 'pointer', outline: 'none', transition: 'border-color 150ms'
                              }}
                              onFocus={e => (e.target.style.borderColor = '#0090FF')}
                              onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                            >
                              <option value="">— Select an existing group —</option>
                              {[...groups]
                                .sort((a, b) => {
                                  if (a.id_CELL !== b.id_CELL) return a.id_CELL - b.id_CELL;
                                  return a.OP - b.OP;
                                })
                                .map(g => {
                                  const cellName = cells.find(c => c.ID === g.id_CELL)?.NAME || `Cell ${g.id_CELL}`;
                                  return (
                                    <option key={g.id} value={g.id}>
                                      [{cellName}] ID: {g.id} · OP: {g.OP} — {g.Description}
                                    </option>
                                  );
                                })}
                            </select>
                            <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#94A3B8' }} />
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {/* OP Number + Description */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div>
                                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                                  OP Number
                                </label>
                                <div className="relative">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={grpOpNumber}
                                    onChange={(e) => setGrpOpNumber(e.target.value === '' ? '' : Number(e.target.value.replace(/\D/g, '')))}
                                    style={{
                                      width: '100%', background: '#F8FAFC', border: '1.5px solid #0090FF',
                                      borderRadius: 12, padding: '11px 14px',
                                      fontSize: 16, fontWeight: 700, color: '#0090FF',
                                      fontFamily: 'monospace', outline: 'none', transition: 'all 150ms',
                                      boxShadow: '0 0 0 3px rgba(0,144,255,0.08)'
                                    }}
                                    onFocus={e => (e.target.style.boxShadow = '0 0 0 4px rgba(0,144,255,0.15)')}
                                    onBlur={e => (e.target.style.boxShadow = '0 0 0 3px rgba(0,144,255,0.08)')}
                                  />
                                  {/* Auto-calculated badge */}
                                  <span className="absolute -top-2.5 right-2 px-1.5 py-0.5 rounded-md text-white font-bold" style={{ fontSize: 9, background: '#0090FF', letterSpacing: '0.05em' }}>
                                    AUTO
                                  </span>
                                </div>
                                <p style={{ fontSize: 10, color: '#94A3B8', marginTop: 4 }}>
                                  Last OP in cell + 5. Editable.
                                </p>
                              </div>
                              <div className="md:col-span-2">
                                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                                  Group Description
                                </label>
                                <input
                                  type="text"
                                  value={grpDesc}
                                  onChange={(e) => setGrpDesc(e.target.value)}
                                  style={{
                                    width: '100%', background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                                    borderRadius: 12, padding: '11px 14px',
                                    fontSize: 14, fontWeight: 500, color: '#0F172A',
                                    outline: 'none', transition: 'border-color 150ms'
                                  }}
                                  onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                  onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                  placeholder="e.g. Torque Assembly Group"
                                />
                              </div>
                            </div>

                            {/* Component (Assembly) selector */}
                            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 16 }}>
                              <div className="flex items-center justify-between mb-3">
                                <label style={{ fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                                  Component (Assembly)
                                </label>
                                <div className="flex rounded-lg overflow-hidden" style={{ border: '1.5px solid #E2E8F0', background: '#F8FAFC' }}>
                                  {(['select', 'create'] as const).map(mode => (
                                    <button
                                      key={mode}
                                      type="button"
                                      onClick={() => setComponentMode(mode)}
                                      style={{
                                        padding: '5px 12px', fontSize: 11, fontWeight: 700,
                                        letterSpacing: '0.04em', textTransform: 'uppercase',
                                        cursor: 'pointer', transition: 'all 150ms', border: 'none', outline: 'none',
                                        background: componentMode === mode ? '#0090FF' : 'transparent',
                                        color: componentMode === mode ? '#FFFFFF' : '#94A3B8',
                                      }}
                                    >
                                      {mode === 'select' ? 'Select Existing' : '+ Create New'}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {componentMode === 'select' ? (
                                <div className="relative">
                                  <select
                                    value={selectedAsmName}
                                    onChange={(e) => setSelectedAsmName(e.target.value)}
                                    style={{
                                      width: '100%', background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                                      borderRadius: 12, padding: '11px 40px 11px 14px',
                                      fontSize: 14, fontWeight: 600, color: '#0F172A',
                                      appearance: 'none', cursor: 'pointer', outline: 'none', transition: 'border-color 150ms'
                                    }}
                                    onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                    onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                  >
                                    <option value="">— Select component —</option>
                                    {assemblies.map(asm => (
                                      <option key={asm.id} value={asm.Name}>{asm.Name} — {asm.Description}</option>
                                    ))}
                                  </select>
                                  <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#94A3B8' }} />
                                </div>
                              ) : (
                                <div className="space-y-3 rounded-xl p-4" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                                  <p style={{ fontSize: 11, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                    New Component Definition
                                  </p>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {[
                                      { label: 'Code (Name)', value: newAsmName, setter: setNewAsmName, placeholder: 'e.g. UJLBL', mono: true },
                                      { label: 'Description', value: newAsmDesc, setter: setNewAsmDesc, placeholder: 'e.g. Upper Jacket Label', mono: false },
                                    ].map(field => (
                                      <div key={field.label}>
                                        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 5 }}>{field.label}</label>
                                        <input
                                          type="text"
                                          value={field.value}
                                          onChange={e => field.setter(e.target.value)}
                                          placeholder={field.placeholder}
                                          style={{
                                            width: '100%', background: '#FFFFFF', border: '1.5px solid #E2E8F0',
                                            borderRadius: 10, padding: '9px 12px',
                                            fontSize: 13, fontWeight: field.mono ? 700 : 500, color: '#0F172A',
                                            fontFamily: field.mono ? 'monospace' : 'inherit',
                                            outline: 'none', transition: 'border-color 150ms'
                                          }}
                                          onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                          onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                  <div className="grid grid-cols-3 gap-3">
                                    <div>
                                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 5 }}>Parent</label>
                                      <div className="relative">
                                        <select
                                          value={newAsmParent}
                                          onChange={e => setNewAsmParent(e.target.value)}
                                          style={{ width: '100%', background: '#FFFFFF', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '9px 32px 9px 12px', fontSize: 13, color: '#0F172A', appearance: 'none', cursor: 'pointer', outline: 'none' }}
                                          onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                          onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                        >
                                          <option value="">None (NULL)</option>
                                          {assemblies.map(asm => <option key={asm.id} value={asm.Name}>{asm.Name}</option>)}
                                        </select>
                                        <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#94A3B8' }} />
                                      </div>
                                    </div>
                                    <div>
                                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 5 }}>Main Serial</label>
                                      <div className="relative">
                                        <select
                                          value={newAsmMainSerial}
                                          onChange={e => setNewAsmMainSerial(Number(e.target.value))}
                                          style={{ width: '100%', background: '#FFFFFF', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '9px 32px 9px 12px', fontSize: 13, color: '#0F172A', appearance: 'none', cursor: 'pointer', outline: 'none' }}
                                          onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                          onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                        >
                                          <option value={0}>0 — No</option>
                                          <option value={1}>1 — Yes</option>
                                        </select>
                                        <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#94A3B8' }} />
                                      </div>
                                    </div>
                                    <div>
                                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 5 }}>Serial Length</label>
                                      <input
                                        type="number"
                                        value={newAsmSerialLength}
                                        onChange={e => setNewAsmSerialLength(e.target.value)}
                                        placeholder="NULL"
                                        style={{ width: '100%', background: '#FFFFFF', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '9px 12px', fontSize: 13, color: '#0F172A', outline: 'none' }}
                                        onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                        onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                                      />
                                    </div>
                                  </div>
                                  <div className="flex justify-end pt-1">
                                    <button
                                      type="button"
                                      onClick={handleInsertAssemblyOnly}
                                      disabled={loading || !newAsmName.trim()}
                                      className="flex items-center gap-2 font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95"
                                      style={{ background: '#0090FF', color: '#FFF', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 12, letterSpacing: '0.04em', cursor: 'pointer' }}
                                    >
                                      <Plus className="w-3.5 h-3.5" /> Register Component
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Extra flags */}
                            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 16 }}>
                              <p style={{ fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 12 }}>Group Flags</p>
                              <div className="flex flex-wrap gap-5">
                                {[
                                  { id: 'grpIsAsm', label: 'Has Related Component', val: grpIsAsm, set: setGrpIsAsm },
                                  { id: 'grpForceUtt', label: 'Force UTT Check', val: grpForceUtt, set: setGrpForceUtt },
                                  { id: 'grpForceEmpty', label: 'Force Empty Serials', val: grpForceEmpty, set: setGrpForceEmpty },
                                ].map(flag => (
                                  <label key={flag.id} className="flex items-center gap-2 cursor-pointer select-none" style={{ fontSize: 13, fontWeight: 500, color: '#0F172A' }}>
                                    <input
                                      type="checkbox"
                                      checked={flag.val === 1}
                                      onChange={e => flag.set(e.target.checked ? 1 : 0)}
                                      style={{ width: 16, height: 16, accentColor: '#0090FF', cursor: 'pointer' }}
                                    />
                                    {flag.label}
                                  </label>
                                ))}
                              </div>
                            </div>

                            {/* PLC Pass Value */}
                            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 16 }}>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                                PLC Approval Value
                              </label>
                              <input
                                type="text"
                                value={grpPlcPass}
                                onChange={e => setGrpPlcPass(e.target.value)}
                                style={{
                                  width: 120, background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                                  borderRadius: 10, padding: '9px 12px',
                                  fontSize: 14, fontWeight: 700, color: '#0F172A',
                                  fontFamily: 'monospace', outline: 'none', transition: 'border-color 150ms'
                                }}
                                onFocus={e => (e.target.style.borderColor = '#0090FF')}
                                onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* ══ STEP 2: STATION DETAILS ══ */
                    <>
                      {/* Group summary card */}
                      <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 16, padding: '16px 20px' }}>
                        <p className="font-semibold mb-3" style={{ fontSize: 11, color: '#1E6FFF', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                          Registered Operation Group
                        </p>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                          {[
                            { label: 'Group ID', value: String(resolvedGroupId ?? '—'), mono: true },
                            { label: 'OP Number', value: String(groupMode === 'existing' ? (groups.find(g => g.id === resolvedGroupId)?.OP || grpOpNumber) : grpOpNumber), mono: true },
                            { label: 'Description', value: grpDesc || '—', mono: false },
                            { label: 'Component', value: groupMode === 'existing' ? (groups.find(g => g.id === resolvedGroupId)?.AssemblyName || '—') : (componentMode === 'create' ? newAsmName : selectedAsmName) || '—', mono: true },
                          ].map(item => (
                            <div key={item.label}>
                              <span style={{ display: 'block', fontSize: 10, fontWeight: 600, color: '#60A5FA', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>{item.label}</span>
                              <span style={{ fontSize: 14, fontWeight: 700, color: '#1E3A5F', fontFamily: item.mono ? 'monospace' : 'inherit' }}>{item.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Station attributes card */}
                      <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 16, padding: '20px 24px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                        <p className="font-semibold mb-4" style={{ fontSize: 11, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                          Station Attributes
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label style={{ display: 'flex', alignItems: 'end', minHeight: 32, fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                              Physical Station ID
                            </label>
                            <input
                              type="text"
                              value={opStationId}
                              onChange={e => setOpStationId(e.target.value)}
                              style={{
                                width: '100%', background: '#F8FAFC', border: `1.5px solid ${isDuplicateStationId ? '#F43F5E' : '#E2E8F0'}`,
                                borderRadius: 12, padding: '11px 14px',
                                fontSize: 14, fontWeight: 700, color: '#0F172A',
                                fontFamily: 'monospace', outline: 'none', transition: 'border-color 150ms'
                              }}
                              onFocus={e => (e.target.style.borderColor = isDuplicateStationId ? '#F43F5E' : '#0090FF')}
                              onBlur={e => (e.target.style.borderColor = isDuplicateStationId ? '#F43F5E' : '#E2E8F0')}
                            />
                            {isDuplicateStationId && (
                              <p className="flex items-center gap-1.5 mt-1.5" style={{ fontSize: 11, color: '#F43F5E', fontWeight: 600 }}>
                                <AlertCircle className="w-3.5 h-3.5" /> StationID '{opStationId}' already exists in the database.
                              </p>
                            )}
                          </div>
                          <div>
                            <label style={{ display: 'flex', alignItems: 'end', minHeight: 32, fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                              Descriptive Name (StationName)
                            </label>
                            <input
                              type="text"
                              value={opStationName}
                              onChange={e => setOpStationName(e.target.value)}
                              style={{
                                width: '100%', background: '#F8FAFC', border: '1.5px solid #E2E8F0',
                                borderRadius: 12, padding: '11px 14px',
                                fontSize: 14, fontWeight: 500, color: '#0F172A',
                                outline: 'none', transition: 'border-color 150ms'
                              }}
                              onFocus={e => (e.target.style.borderColor = '#0090FF')}
                              onBlur={e => (e.target.style.borderColor = '#E2E8F0')}
                            />
                          </div>
                        </div>

                        <div className="space-y-4 mt-5 pt-5" style={{ borderTop: '1px solid #F1F5F9' }}>
                          {[
                            {
                              id: 'opComplexFtq', checked: opComplexFtq === 1, setter: (v: boolean) => setOpComplexFtq(v ? 1 : 0),
                              label: 'Complex FTQ',
                              desc: 'Enables the calculation of the complex First Time Quality indicator for the assembly.'
                            },
                            {
                              id: 'opDoNotMove', checked: opDoNotMove === 1, setter: (v: boolean) => setOpDoNotMove(v ? 1 : 0),
                              label: 'Do Not Move (Block re-insertions)',
                              desc: 'Blocks conveyor movement if the previous status is not approved, preventing illegal re-insertions.'
                            },
                          ].map(flag => (
                            <div key={flag.id} className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                id={flag.id}
                                checked={flag.checked}
                                onChange={e => flag.setter(e.target.checked)}
                                style={{ width: 16, height: 16, accentColor: '#0090FF', cursor: 'pointer', marginTop: 2, flexShrink: 0 }}
                              />
                              <div>
                                <label htmlFor={flag.id} className="cursor-pointer" style={{ fontSize: 13, fontWeight: 600, color: '#0F172A' }}>{flag.label}</label>
                                <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 2, lineHeight: 1.5 }}>{flag.desc}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* RIGHT — SQL Preview */}
                <div className="flex-1 flex flex-col space-y-2 lg:min-w-[380px]">
                  <p style={{ fontSize: 11, fontWeight: 600, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    SQL Preview
                  </p>
                  <SqlPreviewEditor sqlText={generatePreviewSql()} />
                </div>
              </div>
            </div>

            {/* ── Modal Footer ── */}
            <div className="flex items-center justify-end gap-3 shrink-0" style={{ padding: '16px 28px', borderTop: '1px solid #E2E8F0', background: '#FFFFFF' }}>
              {modalStep === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    style={{ padding: '10px 20px', borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#FFFFFF', color: '#64748B', fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 150ms' }}
                    onMouseEnter={e => { (e.target as HTMLElement).style.borderColor = '#94A3B8'; (e.target as HTMLElement).style.color = '#0F172A'; }}
                    onMouseLeave={e => { (e.target as HTMLElement).style.borderColor = '#E2E8F0'; (e.target as HTMLElement).style.color = '#64748B'; }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleStep1Submit}
                    disabled={loading || !modalCellId || (groupMode === 'existing' && !selectedGroupId)}
                    className="flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95"
                    style={{ padding: '10px 22px', borderRadius: 10, border: 'none', background: '#0090FF', color: '#FFFFFF', fontSize: 13, fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,144,255,0.25)' }}
                  >
                    <Sparkles className="w-4 h-4" />
                    {groupMode === 'new' ? 'Create Group & Continue' : 'Continue to Station'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setModalStep(1)}
                    style={{ padding: '10px 20px', borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#FFFFFF', color: '#64748B', fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 150ms' }}
                    onMouseEnter={e => { (e.target as HTMLElement).style.borderColor = '#94A3B8'; (e.target as HTMLElement).style.color = '#0F172A'; }}
                    onMouseLeave={e => { (e.target as HTMLElement).style.borderColor = '#E2E8F0'; (e.target as HTMLElement).style.color = '#64748B'; }}
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmInsert}
                    disabled={loading || isDuplicateStationId}
                    className="flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95"
                    style={{ padding: '10px 22px', borderRadius: 10, border: 'none', background: '#0090FF', color: '#FFFFFF', fontSize: 13, fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,144,255,0.25)' }}
                  >
                    <Sparkles className="w-4 h-4" /> Confirm & Insert Station
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}


      {/* Batch Configuration & SQL Confirmation Modal (Point 4) */}
      {batchModalOpen && selectedStationIds.length > 0 && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-6xl overflow-hidden animate-scale-in flex flex-col max-h-[90vh]">
            
            {/* Modal Header */}
            <div className="px-8 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100/50 dark:border-sky-900/30 flex items-center justify-center text-sky-600 dark:text-sky-400">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-slate-50 text-[13px] tracking-wider uppercase">
                    Batch Insertion Wizard ({selectedStationIds.length} Stations Selected)
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-extrabold uppercase tracking-widest mt-0.5">
                    Step {batchStep} of 2 • {batchStep === 1 ? 'Configure Operation Groups' : 'Register Operations'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:border-slate-300 flex items-center justify-center transition-all cursor-pointer hover:shadow-xs active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Steps Progress Indicator Bar */}
            <div className="flex items-center justify-center gap-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-900/40 shrink-0">
              <div className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all ${batchStep === 1 ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/30 shadow-3xs' : 'text-slate-400 dark:text-slate-650'}`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${batchStep === 1 ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>1</span>
                Configure Groups
              </div>
              <div className="w-12 h-px bg-slate-200 dark:bg-slate-800" />
              <div className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all ${batchStep === 2 ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/30 shadow-3xs' : 'text-slate-400 dark:text-slate-650'}`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${batchStep === 2 ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'}`}>2</span>
                Register Machines
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-8 flex flex-col lg:flex-row gap-6 min-h-0 custom-scrollbar select-text bg-[#F8FAFC] dark:bg-slate-950">
              
              {/* LEFT COLUMN: Configuration Workspace */}
              <div className="flex-1 space-y-5 min-h-0 flex flex-col overflow-hidden">
                
                {batchStep === 1 ? (
                  /* STEP 1: CONFIGURE MACHINE GROUPS */
                  <div className="space-y-4 flex flex-col flex-1 min-h-0">
                    
                    {/* Target Cell Card */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 rounded-3xl shadow-3xs shrink-0">
                      <label className="text-[10px] font-bold text-slate-450 dark:text-slate-500 uppercase tracking-wider block font-mono">
                        Target Manufacturing Cell (Common)
                      </label>
                      <div className="relative mt-1.5">
                        <select
                          value={batchCellId}
                          onChange={(e) => updateBatchCellAndSuggestOps(e.target.value ? Number(e.target.value) : '')}
                          className="w-full bg-slate-50/50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-400 focus:bg-white dark:focus:bg-slate-900 rounded-2xl py-3 px-4 text-xs font-bold text-slate-800 dark:text-slate-100 focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 focus:outline-none transition-all appearance-none cursor-pointer"
                        >
                          <option value="">-- Select Target Cell --</option>
                          {cells.map(c => (
                            <option key={c.ID} value={c.ID}>
                              {c.NAME} (ID: {c.ID})
                            </option>
                          ))}
                        </select>
                        <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                          <ChevronDown className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    {/* Machine Groups Table Card */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 rounded-3xl shadow-3xs flex-1 flex flex-col min-h-0 overflow-hidden">
                      <span className="text-[9.5px] font-black text-slate-450 dark:text-slate-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-2 font-mono shrink-0 mb-4">
                        Operation Groups to Register / Resolve
                      </span>
                      
                      <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                        {(() => {
                          const selectedStations = parsedStations.filter(s => selectedStationIds.includes(s.stationId));

                          if (selectedStations.length === 0 || !batchCellId) {
                            return (
                              <div className="py-8 text-center text-slate-400 text-xs font-bold">
                                No groups resolved. Please select a cell.
                              </div>
                            );
                          }

                          type OpGroupRow = { opNum: number; stations: ParsedStation[] };
                          const opOrder: number[] = [];
                          const opGroupsMap = new Map<number, ParsedStation[]>();
                          selectedStations.forEach(s => {
                            const sOp = batchCustomOps[s.stationId] ?? s.opNumber;
                            if (!opGroupsMap.has(sOp)) { opGroupsMap.set(sOp, []); opOrder.push(sOp); }
                            opGroupsMap.get(sOp)!.push(s);
                          });
                          const opGroups: OpGroupRow[] = opOrder.map(sOp => ({ opNum: sOp, stations: opGroupsMap.get(sOp)! }));

                          const migrateGroupConfig = (
                            setter: React.Dispatch<React.SetStateAction<Record<number, any>>>,
                            fallback: any,
                            oldOp: number,
                            newOp: number,
                            keepOld: boolean,
                            mergesIntoExisting: boolean
                          ) => {
                            setter(prev => {
                              const next = { ...prev };
                              if (!mergesIntoExisting) next[newOp] = prev[oldOp] ?? fallback;
                              if (!keepOld) delete next[oldOp];
                              return next;
                            });
                          };

                          // Moves a single station out of its current group (splits it off); joins newOp's
                          // existing config without overwriting it if that OP is already configured.
                          const moveStationToOp = (station: ParsedStation, oldOp: number, newOp: number) => {
                            if (newOp === oldOp) return;
                            const oldOpStillUsed = selectedStations.some(s2 => s2.stationId !== station.stationId && (batchCustomOps[s2.stationId] ?? s2.opNumber) === oldOp);
                            const newOpAlreadyUsed = selectedStations.some(s2 => s2.stationId !== station.stationId && (batchCustomOps[s2.stationId] ?? s2.opNumber) === newOp);

                            setBatchCustomOps(prev => ({ ...prev, [station.stationId]: newOp }));
                            migrateGroupConfig(setBatchGroupAsm, 'T_BUSH', oldOp, newOp, oldOpStillUsed, newOpAlreadyUsed);
                            migrateGroupConfig(setBatchGroupDesc, '', oldOp, newOp, oldOpStillUsed, newOpAlreadyUsed);
                            migrateGroupConfig(setBatchGroupIsAsm, 1, oldOp, newOp, oldOpStillUsed, newOpAlreadyUsed);
                            migrateGroupConfig(setBatchGroupForceUtt, 0, oldOp, newOp, oldOpStillUsed, newOpAlreadyUsed);
                            migrateGroupConfig(setBatchGroupForceEmpty, 0, oldOp, newOp, oldOpStillUsed, newOpAlreadyUsed);
                            setBatchManualOverrideOps(prev => new Set([...prev, station.stationId]));
                          };

                          // Moves an entire OP-group (all its stations together) to a new OP. When isFirstGroup,
                          // cascades a "+5" suggestion to subsequent non-overridden groups.
                          const moveGroupToOp = (movingGroup: OpGroupRow, newOp: number, isFirstGroup: boolean) => {
                            const oldOp = movingGroup.opNum;
                            if (newOp === oldOp) return;
                            const movingIds = new Set(movingGroup.stations.map(s => s.stationId));
                            const mergesIntoExisting = selectedStations.some(s2 => !movingIds.has(s2.stationId) && (batchCustomOps[s2.stationId] ?? s2.opNumber) === newOp);

                            setBatchCustomOps(prev => {
                              const next = { ...prev };
                              movingGroup.stations.forEach(st => { next[st.stationId] = newOp; });
                              return next;
                            });
                            migrateGroupConfig(setBatchGroupAsm, 'T_BUSH', oldOp, newOp, false, mergesIntoExisting);
                            migrateGroupConfig(setBatchGroupDesc, '', oldOp, newOp, false, mergesIntoExisting);
                            migrateGroupConfig(setBatchGroupIsAsm, 1, oldOp, newOp, false, mergesIntoExisting);
                            migrateGroupConfig(setBatchGroupForceUtt, 0, oldOp, newOp, false, mergesIntoExisting);
                            migrateGroupConfig(setBatchGroupForceEmpty, 0, oldOp, newOp, false, mergesIntoExisting);

                            if (isFirstGroup) {
                              opGroups.forEach((g, i) => {
                                if (i === 0) return;
                                const groupOverridden = g.stations.some(st => batchManualOverrideOps.has(st.stationId));
                                if (!groupOverridden) moveGroupToOp(g, newOp + i * 5, false);
                              });
                            } else {
                              setBatchManualOverrideOps(prev => {
                                const next = new Set(prev);
                                movingGroup.stations.forEach(st => next.add(st.stationId));
                                return next;
                              });
                            }
                          };

                          return opGroups.map((group, groupIdx) => {
                            const opNum = group.opNum;
                            const existingGrp = groups.find(g => g.id_CELL === Number(batchCellId) && g.OP === opNum);
                            const currentAsm = batchGroupAsm[opNum] || '';
                            const isAsmVal = batchGroupIsAsm[opNum] ?? 1;
                            const forceUttVal = batchGroupForceUtt[opNum] ?? 0;
                            const forceEmptyVal = batchGroupForceEmpty[opNum] ?? 0;
                            const isSuggested = groupIdx > 0 && !group.stations.some(st => batchManualOverrideOps.has(st.stationId));

                            return (
                              <div key={opNum} className="py-4 space-y-3 first:pt-0 last:pb-0">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                  {/* Left: Station ID(s) + OP input + Assembly + Description */}
                                  <div className="flex items-center gap-3 flex-wrap">
                                    {group.stations.length === 1 ? (
                                      <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black px-2 py-0.5 rounded-lg font-mono">
                                        {group.stations[0].stationId}
                                      </span>
                                    ) : (
                                      <div className="flex flex-wrap items-center gap-1">
                                        {group.stations.map(st => (
                                          <span key={st.stationId} className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-black px-2 py-0.5 rounded-lg font-mono">
                                            {st.stationId}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-bold text-slate-400 font-mono uppercase">OP</span>
                                      {isSuggested && (
                                        <span className="text-[9px] text-sky-400 font-bold font-mono">(sugerido)</span>
                                      )}
                                      <BatchOpInput
                                        opNum={opNum}
                                        disabled={!!existingGrp}
                                        onCommit={(val) => moveGroupToOp(group, val, groupIdx === 0)}
                                      />
                                    </div>

                                    {/* Assembly dropdown */}
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-bold text-slate-400 font-mono uppercase">Assembly</span>
                                      <select
                                        value={currentAsm}
                                        onChange={(e) => setBatchGroupAsm(prev => ({ ...prev, [opNum]: e.target.value }))}
                                        disabled={!!existingGrp}
                                        className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg py-1 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 disabled:opacity-60 cursor-pointer"
                                      >
                                        <option value="">-- Select Assembly --</option>
                                        {assemblies.map(a => (
                                          <option key={a.Name} value={a.Name}>
                                            {a.Name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    {/* Description Input */}
                                    <div className="flex items-center gap-1.5 min-w-[240px]">
                                      <span className="text-[10px] font-bold text-slate-400 font-mono uppercase">Description</span>
                                      <input
                                        type="text"
                                        value={batchGroupDesc[opNum] || ''}
                                        onChange={(e) => setBatchGroupDesc(prev => ({ ...prev, [opNum]: e.target.value }))}
                                        placeholder="e.g. OP10: Grease Station"
                                        disabled={!!existingGrp}
                                        className="bg-slate-50 dark:bg-slate-955 border border-slate-200 dark:border-slate-800 rounded-lg py-1 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 disabled:opacity-60 w-[220px]"
                                      />
                                    </div>
                                  </div>

                                  {/* Right: Existing/New Status Badge */}
                                  <div>
                                    {existingGrp ? (
                                      <span className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/30 text-[10px] font-bold px-2 py-0.5 rounded-lg font-mono">
                                        Exists (ID: {existingGrp.id})
                                      </span>
                                    ) : (
                                      <span className="bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/30 text-[10px] font-bold px-2 py-0.5 rounded-lg font-mono">
                                        Will Create New Group
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Row checkboxes if group is new */}
                                {!existingGrp && (
                                  <div className="flex items-center gap-4 py-1.5 px-3 bg-slate-50/50 dark:bg-slate-950/40 rounded-xl border border-slate-100 dark:border-slate-800/80">
                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={isAsmVal === 1}
                                        onChange={(e) => setBatchGroupIsAsm(prev => ({ ...prev, [opNum]: e.target.checked ? 1 : 0 }))}
                                        className="w-3.5 h-3.5 accent-[#0090FF] cursor-pointer"
                                      />
                                      Has Related Component
                                    </label>
                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={forceUttVal === 1}
                                        onChange={(e) => setBatchGroupForceUtt(prev => ({ ...prev, [opNum]: e.target.checked ? 1 : 0 }))}
                                        className="w-3.5 h-3.5 accent-[#0090FF] cursor-pointer"
                                      />
                                      Force UTT
                                    </label>
                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={forceEmptyVal === 1}
                                        onChange={(e) => setBatchGroupForceEmpty(prev => ({ ...prev, [opNum]: e.target.checked ? 1 : 0 }))}
                                        className="w-3.5 h-3.5 accent-[#0090FF] cursor-pointer"
                                      />
                                      Force Empty Serials
                                    </label>
                                  </div>
                                )}

                                {/* Per-station reassignment: split a station off this group into another OP */}
                                {group.stations.length > 1 && (
                                  <div className="flex flex-wrap items-center gap-3 pl-1">
                                    <span className="text-[10px] font-bold text-slate-400 font-mono uppercase">Move to another OP:</span>
                                    {group.stations.map(st => (
                                      <div key={st.stationId} className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950/40 rounded-lg px-2 py-1 border border-slate-100 dark:border-slate-800">
                                        <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">{st.stationId}</span>
                                        <BatchOpInput
                                          opNum={opNum}
                                          disabled={!!existingGrp}
                                          onCommit={(val) => moveStationToOp(st, opNum, val)}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* STEP 2: CONFIGURE MACHINES (OPERATIONS) */
                  <div className="space-y-4 flex flex-col flex-1 min-h-0">
                    
                    {/* Machine Operations Config Table */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 rounded-3xl shadow-3xs flex-1 flex flex-col min-h-0 overflow-hidden">
                      <span className="text-[9.5px] font-black text-slate-455 dark:text-slate-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-2 font-mono shrink-0 mb-4">
                        Register Machine Operations (TA_LINE_OPERATION)
                      </span>

                      <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                        {parsedStations.filter(s => selectedStationIds.includes(s.stationId)).map((s, index) => {
                          const customOp = batchCustomOps[s.stationId] ?? s.opNumber;
                          const resolvedGrpId = resolvedGroupIds[customOp];
                          const compFtq = batchOpComplexFtq[s.stationId] ?? 0;
                          const doNotMove = batchOpDoNotMove[s.stationId] ?? 0;
                          
                          const isDuplicate = operations.some(
                            op => op.StationID.trim().toUpperCase() === s.stationId.trim().toUpperCase()
                          );

                          return (
                            <div key={index} className="py-4 space-y-2 first:pt-0 last:pb-0">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                {/* Station details and resolved Group ID */}
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-100/50 dark:border-sky-900/30 text-[11px] font-bold px-2 py-0.5 rounded-lg font-mono">
                                    OP {customOp}
                                  </span>
                                  <span className="font-mono font-black text-slate-800 dark:text-slate-200">
                                    {s.stationId}
                                  </span>
                                  {isDuplicate ? (
                                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                                      ({s.stationName})
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-1.5 ml-2">
                                      <span className="text-[9px] text-slate-400 font-bold uppercase font-mono">Name</span>
                                      <input
                                        type="text"
                                        value={batchCustomStationNames[s.stationId] || ''}
                                        onChange={(e) => setBatchCustomStationNames(prev => ({ ...prev, [s.stationId]: e.target.value }))}
                                        placeholder="Station Name"
                                        className="bg-slate-50 dark:bg-slate-955 border border-slate-200 dark:border-slate-800 rounded-lg py-0.5 px-2 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 w-[260px]"
                                      />
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  {isDuplicate ? (
                                    <span className="bg-slate-50 dark:bg-slate-950 border border-slate-150 dark:border-slate-800 text-[10px] font-bold px-2 py-0.5 rounded-lg text-slate-600 dark:text-slate-400 font-mono">
                                      Group ID: {resolvedGrpId || 'N/A'}
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[9px] text-slate-400 font-bold uppercase font-mono">Group</span>
                                      <select
                                        value={batchCustomOpGroups[s.stationId] || ''}
                                        onChange={(e) => {
                                          const val = e.target.value === '' ? undefined : Number(e.target.value);
                                          setBatchCustomOpGroups(prev => {
                                            const updated = { ...prev };
                                            if (val === undefined) {
                                              delete updated[s.stationId];
                                            } else {
                                              updated[s.stationId] = val;
                                            }
                                            return updated;
                                          });
                                        }}
                                        className="bg-slate-50 dark:bg-slate-955 border border-slate-200 dark:border-slate-800 rounded-lg py-0.5 px-2 text-[11px] font-bold text-slate-850 dark:text-slate-200 focus:outline-none focus:border-sky-500 cursor-pointer max-w-[220px]"
                                      >
                                        <option value="">
                                          {resolvedGrpId ? `Auto Group (${resolvedGrpId})` : 'Auto (Create New)'}
                                        </option>
                                        {groups.filter(g => g.id_CELL === Number(batchCellId)).map(g => (
                                          <option key={g.id} value={g.id}>
                                            OP {g.OP} - {g.Description} (ID: {g.id})
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                  {isDuplicate && (
                                    <span className="bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/30 text-[10px] font-bold px-2 py-0.5 rounded-lg font-mono">
                                      Exists (Skip)
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Operation flags */}
                              {!isDuplicate && (
                                <div className="flex items-center gap-4 py-1.5 px-3 bg-slate-50/50 dark:bg-slate-950/40 rounded-xl border border-slate-100 dark:border-slate-800/80 w-fit">
                                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={compFtq === 1}
                                      onChange={(e) => setBatchOpComplexFtq(prev => ({ ...prev, [s.stationId]: e.target.checked ? 1 : 0 }))}
                                      className="w-3.5 h-3.5 accent-[#0090FF] cursor-pointer"
                                    />
                                    Complex FTQ
                                  </label>
                                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={doNotMove === 1}
                                      onChange={(e) => setBatchOpDoNotMove(prev => ({ ...prev, [s.stationId]: e.target.checked ? 1 : 0 }))}
                                      className="w-3.5 h-3.5 accent-[#0090FF] cursor-pointer"
                                    />
                                    Do Not Move (Block)
                                  </label>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Glossary explanation block */}
                <div className="bg-[#FAFBFD] dark:bg-slate-900/50 border border-sky-100/50 dark:border-sky-900/30 p-5 rounded-3xl shadow-xs space-y-3 shrink-0">
                  <span className="text-[9.5px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest block flex items-center gap-1.5 font-mono">
                    <Info className="w-4 h-4 text-sky-500" /> Glossary of Operation Parameters
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-450 font-medium">
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <span className="font-black text-slate-800 dark:text-slate-200 block text-[9px] uppercase tracking-wide font-mono">Complex FTQ</span>
                      Enables the complex *First Time Quality* indicator calculation for the station.
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <span className="font-black text-slate-800 dark:text-slate-200 block text-[9px] uppercase tracking-wide font-mono">Force UTT Check</span>
                      Forces system validation of the unit traceability ticket signature prior to assembly.
                    </div>
                  </div>
                </div>

              </div>

              {/* RIGHT COLUMN: Batch Live SQL Preview */}
              <div className="flex-1 flex flex-col space-y-2 lg:min-w-[440px] overflow-hidden">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-550 uppercase tracking-wider block font-mono">
                  Live Preview of Consolidated Transaction (Step {batchStep})
                </span>
                <SqlPreviewEditor 
                  sqlText={generateBatchSql()} 
                  filename={batchStep === 1 ? "step1_groups_insert.sql" : "step2_operations_insert.sql"} 
                  maxHeightClass="max-h-[300px] lg:max-h-none"
                />
              </div>

            </div>

            {/* Modal Footer */}
            <div className="p-5 border-t border-slate-100 dark:border-slate-805 bg-slate-50/50 dark:bg-slate-900/60 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-800 dark:hover:border-slate-500 text-slate-600 dark:text-slate-350 hover:text-slate-800 dark:hover:text-slate-100 font-bold text-xs px-5 py-2.5 rounded-xl transition-all active:scale-95 cursor-pointer shadow-xs"
              >
                Cancel
              </button>

              {batchStep === 1 ? (
                <button
                  type="button"
                  onClick={handleConfirmGroupsStep1}
                  disabled={loading || !batchCellId}
                  className="bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-650 text-white font-bold text-xs px-6 py-2.5 rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer shadow-sky-50/20"
                >
                  Verify & Register Groups <Sparkles className="w-4 h-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setBatchStep(1)}
                    className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-800 dark:hover:border-slate-500 text-slate-600 dark:text-slate-350 hover:text-slate-800 dark:hover:text-slate-100 font-bold text-xs px-5 py-2.5 rounded-xl transition-all active:scale-95 cursor-pointer shadow-xs"
                  >
                    ← Back to Groups
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmOperationsStep2}
                    disabled={loading}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-650 text-white font-bold text-xs px-6 py-2.5 rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer shadow-emerald-50/20"
                  >
                    Confirm & Register Machines <Check className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

          </div>
        </div>
      )}

      {/* Create Plant Modal */}
      <AnimatePresence>
        {createPlantOpen && (
          <CreatePlantModal
            onSave={handleCreatePlant}
            onClose={() => setCreatePlantOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Create Project Modal */}
      <AnimatePresence>
        {createProjectOpen && (
          <CreateProjectModal
            operations={operations}
            targetDb={targetDb}
            plants={plants}
            labels={areaLabels}
            onSave={handleSaveProject}
            onClose={() => setCreateProjectOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Project Detail Modal */}
      <AnimatePresence>
        {selectedProject && (
          <ProjectDetailModal
            project={selectedProject}
            plants={plants}
            areaLabels={areaLabels}
            onClose={() => setSelectedProject(null)}
            onUpdate={updated => {
              handleUpdateProject(updated);
              setSelectedProject(updated);
            }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}


// ── Create Plant Modal ─────────────────────────────────────────────────────────

interface CreatePlantModalProps {
  onSave: (plant: NHCPlant) => void;
  onClose: () => void;
}

function CreatePlantModal({ onSave, onClose }: CreatePlantModalProps) {
  const [name, setName]           = useState('');
  const [description, setDesc]    = useState('');
  const [totalMachines, setTotal] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      id: crypto.randomUUID(),
      name: name.trim(),
      description: description.trim(),
      totalMachines: parseInt(totalMachines) || 0,
      createdAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-sky-50 dark:bg-sky-950/30 flex items-center justify-center">
              <FolderPlus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 tracking-tight">New Plant</h3>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-widest mt-0.5">
                Configure production facility
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Plant name *
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Querétaro Plant"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all placeholder:text-slate-300 dark:placeholder:text-slate-700"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={e => setDesc(e.target.value)}
              placeholder="e.g. Steering assembly line"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all placeholder:text-slate-300 dark:placeholder:text-slate-700"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Total machines (target)
            </label>
            <input
              type="number"
              min="0"
              value={totalMachines}
              onChange={e => setTotal(e.target.value)}
              placeholder="e.g. 48"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 dark:focus:border-sky-600 transition-all placeholder:text-slate-300 dark:placeholder:text-slate-700"
            />
            <p className="text-[9px] text-slate-400 dark:text-slate-600 leading-snug">
              Expected number of machines configured in NexTrace for this plant.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 dark:hover:border-slate-500 text-slate-600 dark:text-slate-300 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="bg-sky-600 hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2.5 text-xs font-bold rounded-full transition-all active:scale-95 shadow-md flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5" /> Create Plant
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Metadatos de findings (replicados desde ProjectDetailModal para uso local) ──
const _SEV: Record<string, { label: string; color: string; bg: string }> = {
  low:      { label: 'Low',      color: '#10B981', bg: '#ECFDF5' },
  medium:   { label: 'Medium',   color: '#F59E0B', bg: '#FFFBEB' },
  high:     { label: 'High',     color: '#F97316', bg: '#FFF7ED' },
  critical: { label: 'Critical', color: '#F87171', bg: '#FEF2F2' },
};
const _STS: Record<string, { label: string; color: string }> = {
  open:      { label: 'Open',      color: '#F87171' },
  in_review: { label: 'In Review', color: '#F59E0B' },
  resolved:  { label: 'Resolved',  color: '#10B981' },
};

function BatchOpInput({ opNum, disabled, onCommit }: { opNum: number; disabled: boolean; onCommit: (val: number) => void }) {
  const [localVal, setLocalVal] = React.useState(String(opNum));
  React.useEffect(() => { setLocalVal(String(opNum)); }, [opNum]);
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={localVal}
      disabled={disabled}
      onChange={(e) => setLocalVal(e.target.value.replace(/\D/g, ''))}
      onBlur={() => {
        const val = localVal === '' ? opNum : Number(localVal);
        if (val !== opNum) onCommit(val);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      style={{
        background: disabled ? '#F1F5F9' : '#F8FAFC',
        border: '1.5px solid #E2E8F0',
        borderRadius: 8,
        padding: '5px 8px',
        fontSize: 13,
        fontWeight: 700,
        color: disabled ? '#64748B' : '#0090FF',
        fontFamily: 'monospace',
        width: 70,
        textAlign: 'center',
        outline: 'none',
      }}
    />
  );
}
const _CAT: Record<string, { label: string }> = {
  trace_input:   { label: 'Trace Input' },
  database:      { label: 'Database' },
  configuration: { label: 'Configuration' },
  other:         { label: 'Other' },
};

interface FlatFinding extends Finding {
  projectId: string;
  projectName: string;
  projectArea: string;
}

interface AllFindingsPanelProps {
  projects: NHCProject[];
  onOpenProject: (id: string) => void;
  selectedPlantName?: string;
}

function AllFindingsPanel({ projects, onOpenProject, selectedPlantName }: AllFindingsPanelProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [filterStatus, setFilterStatus] = React.useState<FindingStatus | 'all'>('all');
  const [filterSeverity, setFilterSeverity] = React.useState<FindingSeverity | 'all'>('all');
  const [search, setSearch] = React.useState('');

  const allFindings = React.useMemo<FlatFinding[]>(() => {
    return projects.flatMap(p =>
      (p.findings ?? []).map(f => ({
        ...f,
        projectId: p.id,
        projectName: p.name,
        projectArea: p.area,
      }))
    );
  }, [projects]);

  const visible = React.useMemo(() => {
    return allFindings.filter(f => {
      if (filterStatus !== 'all' && f.status !== filterStatus) return false;
      if (filterSeverity !== 'all' && f.severity !== filterSeverity) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!f.title.toLowerCase().includes(q) && !f.projectName.toLowerCase().includes(q) && !f.description.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [allFindings, filterStatus, filterSeverity, search]);

  const totalOpen     = allFindings.filter(f => f.status === 'open').length;
  const totalCritical = allFindings.filter(f => f.severity === 'critical').length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
      {/* Header */}
      <button
        type="button"
        onClick={() => setCollapsed(v => !v)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center">
            <FileText className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-left">
            <p className="text-xs font-black text-slate-900 dark:text-slate-50 tracking-tight">Logged Cases</p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">
              {allFindings.length === 0
                ? 'No cases logged yet'
                : `${allFindings.length} ${allFindings.length === 1 ? 'case' : 'cases'} in ${projects.filter(p => (p.findings ?? []).length > 0).length} projects${selectedPlantName ? ` · ${selectedPlantName}` : ''}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {totalCritical > 0 && (
            <span style={{ fontSize: 9, fontWeight: 800, color: '#F87171', backgroundColor: '#FEF2F2', borderRadius: 9999, padding: '2px 8px' }}>
              {totalCritical} critical
            </span>
          )}
          {totalOpen > 0 && (
            <span style={{ fontSize: 9, fontWeight: 800, color: 'white', backgroundColor: '#F87171', borderRadius: 9999, padding: '2px 8px' }}>
              {totalOpen} open
            </span>
          )}
          <ChevronUp className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* Body */}
      {!collapsed && (
        <div>
          {/* Toolbar — solo cuando hay findings */}
          <div style={{ padding: '0 20px 14px', borderTop: '1px solid #F1F5F9', display: allFindings.length === 0 ? 'none' : 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Search */}
            <div style={{ position: 'relative', flex: '1 1 180px', minWidth: 140 }}>
              <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 13, height: 13, color: '#94A3B8' }} />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search cases..."
                style={{ width: '100%', paddingLeft: 30, paddingRight: 10, paddingTop: 7, paddingBottom: 7, fontSize: 11, fontWeight: 500, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, background: '#F8FAFC', outline: 'none', boxSizing: 'border-box' }}
              />
            </div>

            {/* Status filter chips */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {([
                { key: 'all'      as const, label: 'All',        count: allFindings.length,                                   color: '#64748B' },
                { key: 'open'     as const, label: 'Open',       count: allFindings.filter(f => f.status === 'open').length,       color: '#F87171' },
                { key: 'in_review'as const, label: 'In Review',  count: allFindings.filter(f => f.status === 'in_review').length,  color: '#F59E0B' },
                { key: 'resolved' as const, label: 'Resolved',   count: allFindings.filter(f => f.status === 'resolved').length,   color: '#10B981' },
              ] as { key: FindingStatus | 'all'; label: string; count: number; color: string }[]).map(({ key, label, count, color }) => (
                <button
                  key={key}
                  onClick={() => setFilterStatus(key)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 5,
                    fontSize: 10, fontWeight: 700, border: '1.5px solid',
                    borderRadius: 9999, padding: '4px 10px', cursor: 'pointer', transition: 'all 0.15s',
                    backgroundColor: filterStatus === key ? color + '15' : 'transparent',
                    borderColor:     filterStatus === key ? color + '60' : '#E2E8F0',
                    color:           filterStatus === key ? color : '#94A3B8',
                  }}
                >
                  {label}
                  <span style={{ fontSize: 9, fontWeight: 800, backgroundColor: filterStatus === key ? color : '#E2E8F0', color: filterStatus === key ? 'white' : '#94A3B8', borderRadius: 9999, padding: '0 5px' }}>
                    {count}
                  </span>
                </button>
              ))}
            </div>

            {/* Severity filter */}
            <select
              value={filterSeverity}
              onChange={e => setFilterSeverity(e.target.value as FindingSeverity | 'all')}
              style={{ fontSize: 10, fontWeight: 700, color: '#64748B', border: '1.5px solid #E2E8F0', borderRadius: 9999, padding: '4px 10px', background: 'transparent', outline: 'none', cursor: 'pointer' }}
            >
              <option value="all">Severity: All</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          {/* Findings list */}
          <div style={{ maxHeight: 420, overflowY: 'auto', padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {allFindings.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                <div style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#F8FAFC', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                  <FileText style={{ width: 20, height: 20, color: '#CBD5E1' }} />
                </div>
                <p style={{ fontSize: 12, fontWeight: 700, color: '#CBD5E1', margin: 0 }}>No cases logged</p>
                <p style={{ fontSize: 11, color: '#E2E8F0', margin: '5px 0 0' }}>Open a project and go to the Findings section to add cases.</p>
              </div>
            ) : visible.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0' }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: '#CBD5E1', margin: 0 }}>No cases match the filters</p>
              </div>
            ) : visible.map(f => {
              const sev = _SEV[f.severity] ?? _SEV.medium;
              const sts = _STS[f.status]   ?? _STS.open;
              const cat = _CAT[f.category] ?? _CAT.other;
              const fdate = new Date(f.createdAt).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
              return (
                <div
                  key={f.id + f.projectId}
                  style={{
                    border: '1px solid #E2E8F0',
                    borderLeft: `4px solid ${sev.color}`,
                    borderRadius: 12,
                    padding: '12px 14px',
                    backgroundColor: 'white',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: '#0F172A', margin: 0 }}>{f.title}</p>
                      {f.description && (
                        <p style={{ fontSize: 11, color: '#64748B', margin: '3px 0 0', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{f.description}</p>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                      <span style={{ fontSize: 9, fontWeight: 800, color: sts.color, backgroundColor: sts.color + '15', borderRadius: 9999, padding: '2px 8px' }}>
                        {sts.label}
                      </span>
                      <span style={{ fontSize: 9, fontWeight: 700, color: sev.color, backgroundColor: sev.bg, borderRadius: 9999, padding: '2px 8px' }}>
                        {sev.label}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      onClick={() => onOpenProject(f.projectId)}
                      style={{ fontSize: 9, fontWeight: 700, color: '#0090FF', backgroundColor: '#EFF6FF', borderRadius: 9999, padding: '2px 8px', border: 'none', cursor: 'pointer' }}
                    >
                      {f.projectName}
                    </button>
                    {f.projectArea && (
                      <span style={{ fontSize: 9, color: '#94A3B8', fontWeight: 600 }}>{f.projectArea}</span>
                    )}
                    <span style={{ fontSize: 9, color: '#CBD5E1' }}>·</span>
                    <span style={{ fontSize: 9, color: '#94A3B8' }}>{cat.label}</span>
                    <span style={{ fontSize: 9, color: '#CBD5E1' }}>·</span>
                    <span style={{ fontSize: 9, color: '#CBD5E1', fontFamily: 'monospace' }}>{fdate}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

