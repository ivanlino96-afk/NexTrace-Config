import { useState, useCallback } from 'react';
import { WizardState, LineCell, AssemblyDef, LineGroup, LineOperation } from '../../domain/entities';
import { 
  createCellUseCase, 
  createAssemblyUseCase, 
  createGroupUseCase, 
  createOperationUseCase 
} from '../../di';
import { ToastType } from '../components/Toast';

interface UseWizardViewModelProps {
  cells: LineCell[];
  assemblies: AssemblyDef[];
  groups: LineGroup[];
  operations: LineOperation[];
  showToast: (msg: string, type: ToastType) => void;
  setCurrentStep: (step: number | null) => void;
  refreshData: () => void;
  setLoading?: (loading: boolean) => void;
  dbName?: string;
}

export function useWizardViewModel({
  cells,
  assemblies,
  groups,
  operations,
  showToast,
  setCurrentStep,
  refreshData,
  setLoading,
  dbName
}: UseWizardViewModelProps) {
  const defaultWizardState = useCallback((): WizardState => ({
    currentStep: 1,
    cellMode: 'select',
    selectedCellId: cells[0]?.ID || '',
    newCellName: '',
    assemblyMode: 'select',
    selectedAssemblyName: assemblies[0]?.Name || '',
    newAssemblyName: '',
    newAssemblyDesc: '',
    newAssemblyParent: '',
    newAssemblyMainSerial: true,
    newAssemblySerialLength: '12',
    groupMode: 'select',
    selectedGroupId: groups[0]?.id || '',
    newGroupOP: '',
    newGroupDesc: '',
    newGroupIsAsm: true,
    newGroupForceUtt: false,
    newGroupForceEmpty: false,
    newGroupPlcPass: '9999',
    stationMode: 'create',
    newStationID: '',
    newStationName: '',
    newStationComplexFtq: false,
    newStationFtqRes: true,
    newStationFtqUtt: false,
    newStationDoNotMove: false
  }), [cells, assemblies, groups]);

  const [wizardState, setWizardState] = useState<WizardState>(defaultWizardState);
  const [showCodeFlash, setShowCodeFlash] = useState(false);
  const [cmdLogs, setCmdLogs] = useState<string[]>([
    "Microsoft Windows [Version 10.0.22631]",
    "(c) Microsoft Corporation. All rights reserved.",
    "",
    "C:\\NexTrace\\Configurator> _"
  ]);

  const appendLog = useCallback((cmd: string, output: string | string[]) => {
    setCmdLogs(prev => {
      const cleanPrev = prev.filter(line => line !== "C:\\NexTrace\\Configurator> _" && line !== "C:\\NexTrace\\Configurator>");
      const newLines = [
        ...cleanPrev,
        `C:\\NexTrace\\Configurator> ${cmd}`,
      ];
      if (Array.isArray(output)) {
        newLines.push(...output);
      } else {
        newLines.push(output);
      }
      newLines.push("");
      newLines.push("C:\\NexTrace\\Configurator> _");
      return newLines;
    });
  }, []);

  const triggerCodeFlash = useCallback(() => {
    setShowCodeFlash(true);
    setTimeout(() => setShowCodeFlash(false), 300);
  }, []);

  const handleWizardChange = useCallback((updates: Partial<WizardState>) => {
    setWizardState(prev => {
      const next = { ...prev, ...updates };
      return next;
    });
    triggerCodeFlash();
  }, [triggerCodeFlash]);

  // Inline creations using UseCases
  const handleAddCellInline = useCallback(async (name: string): Promise<number> => {
    const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_LINE_CELL (NAME) VALUES ('${name}')"`;
    setLoading?.(true);
    try {
      const cell = await createCellUseCase.execute(name);
      await refreshData();
      appendLog(cmdStr, [
        "(1 row affected)",
        `Cell '${name}' successfully inserted. ID_CELL: ${cell.ID}`
      ]);
      return cell.ID;
    } catch (err: any) {
      appendLog(cmdStr, [
        `Msg 50000, Level 16, State 1`,
        `SQL Server Error: ${err.message || 'Unknown network error'}`
      ]);
      showToast(err.message || 'Error creating cell', 'error');
      throw err;
    } finally {
      setLoading?.(false);
    }
  }, [refreshData, showToast, appendLog, setLoading]);

  const handleAddAssemblyInline = useCallback(async (def: Omit<AssemblyDef, 'id'>): Promise<string> => {
    const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_ASSEMBLY_DEF (Name, Description, Parent) VALUES ('${def.Name}', '${def.Description}', ${def.Parent ? `'${def.Parent}'` : 'NULL'})"`;
    setLoading?.(true);
    try {
      const asm = await createAssemblyUseCase.execute(def);
      await refreshData();
      appendLog(cmdStr, [
        "(1 row affected)",
        `Assembly component '${asm.Name}' registered successfully in catalogs.`
      ]);
      return asm.Name;
    } catch (err: any) {
      appendLog(cmdStr, [
        `Msg 547, Level 16, State 0`,
        `SQL Server Error (FK Conflict): ${err.message || 'Unknown error'}`
      ]);
      showToast(err.message || 'Error creating assembly catalog', 'error');
      throw err;
    } finally {
      setLoading?.(false);
    }
  }, [refreshData, showToast, appendLog, setLoading]);

  const handleAddGroupInline = useCallback(async (def: Omit<LineGroup, 'id'>): Promise<number> => {
    const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_LINE_GROUP (id_CELL, OP, Description, AssemblyName) VALUES (${def.id_CELL}, ${def.OP}, '${def.Description}', '${def.AssemblyName}')"`;
    setLoading?.(true);
    try {
      const grp = await createGroupUseCase.execute(def);
      await refreshData();
      appendLog(cmdStr, [
        "(1 row affected)",
        `Operation Group OP ${grp.OP} registered successfully. id_GROUP: ${grp.id}`
      ]);
      return grp.id;
    } catch (err: any) {
      appendLog(cmdStr, [
        `Msg 2627, Level 14, State 1`,
        `SQL Server Error (Unique Constraint Violation): ${err.message || 'Unknown error'}`
      ]);
      showToast(err.message || 'Error creating operation group', 'error');
      throw err;
    } finally {
      setLoading?.(false);
    }
  }, [refreshData, showToast, appendLog, setLoading]);

  const handleAddOperationInline = useCallback(async (def: Omit<LineOperation, 'ID'>): Promise<void> => {
    const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_LINE_OPERATION (id_GROUP, StationOP, StationID, StationName, Deleted, Complex_FTQ, FTQ_DATA_Result, FTQ_DATA_UTT, DoNotMove) VALUES (${def.id_GROUP}, ${def.StationOP}, '${def.StationID}', '${def.StationName}', 0, ${def.Complex_FTQ}, ${def.FTQ_DATA_Result !== null ? def.FTQ_DATA_Result : 'NULL'}, ${def.FTQ_DATA_UTT !== null ? def.FTQ_DATA_UTT : 'NULL'}, ${def.DoNotMove})"`;
    setLoading?.(true);
    try {
      await createOperationUseCase.execute(def);
      await refreshData();
      appendLog(cmdStr, [
        "(1 row affected)",
        `StationID '${def.StationID}' registered successfully. Station Name: ${def.StationName}`
      ]);
    } catch (err: any) {
      appendLog(cmdStr, [
        `Msg 50000, Level 16, State 1`,
        `SQL Server Error: ${err.message || 'Unknown error'}`
      ]);
      showToast(err.message || 'Error creating operation station', 'error');
      throw err;
    } finally {
      setLoading?.(false);
    }
  }, [refreshData, showToast, appendLog, setLoading]);

  // Step transitions & validation
  const handleNextStep = useCallback((currentStepNum: number) => {
    if (currentStepNum === 1) {
      if (wizardState.cellMode === 'select' && !wizardState.selectedCellId) {
        showToast('Nomenclature Error: Please select an active Cell to branch the hierarchy.', 'error');
        return;
      }
      if (wizardState.cellMode === 'create' && !wizardState.newCellName.trim()) {
        showToast('Nomenclature Error: Cell Name is required to build a new sector.', 'error');
        return;
      }
      
      const cellName = cells.find(c => c.ID === Number(wizardState.selectedCellId))?.NAME || 'NEW_CELL_PENDING';
      appendLog(`set ACTIVE_CELL_ID=${wizardState.selectedCellId || 'NEW'}`, [
        `Referenced Cell: '${cellName}'`
      ]);
      
      setCurrentStep(2);
      handleWizardChange({ currentStep: 2 });
    } else if (currentStepNum === 2) {
      // Step 2: Component (Assembly Def)
      if (wizardState.assemblyMode === 'select' && !wizardState.selectedAssemblyName) {
        showToast('Nomenclature Error: Please select an active Assembly Component.', 'error');
        return;
      }
      if (wizardState.assemblyMode === 'create' && !wizardState.newAssemblyName.trim()) {
        showToast('Nomenclature Error: Component Name is required to register it.', 'error');
        return;
      }

      const asmName = wizardState.assemblyMode === 'create' ? wizardState.newAssemblyName : wizardState.selectedAssemblyName;
      appendLog(`set ACTIVE_ASM_NAME=${asmName}`, [
        `Referenced Component Assembly: '${asmName}'`
      ]);

      setCurrentStep(3);
      handleWizardChange({ currentStep: 3 });
    } else if (currentStepNum === 3) {
      // Step 3: Group
      if (wizardState.groupMode === 'select' && !wizardState.selectedGroupId) {
        showToast('Nomenclature Error: Please align this station with an active Operation Group.', 'error');
        return;
      }
      if (wizardState.groupMode === 'create') {
        const opVal = parseInt(wizardState.newGroupOP);
        if (isNaN(opVal)) {
          showToast('Nomenclature Error: Operation Group OP must be an integer.', 'error');
          return;
        }
        if (opVal % 5 !== 0) {
          showToast('Nomenclature Error: Operation (OP) code must be a multiple of 5 (plant rule).', 'error');
          return;
        }
        if (!wizardState.newGroupDesc.trim()) {
          showToast('Nomenclature Error: Group Description / Operational Name is required.', 'error');
          return;
        }
      }

      const grp = groups.find(g => g.id === Number(wizardState.selectedGroupId));
      const activeGrpId = wizardState.groupMode === 'create' ? 'NEW' : (wizardState.selectedGroupId || 'REF');
      const grpDesc = grp ? grp.Description : 'NEW_GROUP_PENDING';
      appendLog(`set ACTIVE_GROUP_ID=${activeGrpId}`, [
        `Referenced Operation Group: '${grpDesc}'`
      ]);

      setCurrentStep(4);
      handleWizardChange({ currentStep: 4 });
    } else if (currentStepNum === 4) {
      // Step 4: Machine / Station
      if (!wizardState.newStationID.trim()) {
        showToast('Nomenclature Error: StationID is required for PLC mapping.', 'error');
        return;
      }
      const duplicateId = operations.some(
        op => op.StationID.toUpperCase() === wizardState.newStationID.toUpperCase()
      );
      if (duplicateId) {
        showToast('Collision Warning: StationID is already registered in the plant cluster.', 'error');
        return;
      }
      if (!wizardState.newStationName.trim()) {
        showToast('Nomenclature Error: Station descriptive name is required.', 'error');
        return;
      }

      appendLog(`set STATION_ID=${wizardState.newStationID.toUpperCase()}`, [
        `Target Station Name: '${wizardState.newStationName}'`,
        `FTQ Verification Matrix: ${wizardState.newStationComplexFtq ? 'ENABLED' : 'DISABLED'}`
      ]);

      setCurrentStep(5);
      handleWizardChange({ currentStep: 5 });
    }
  }, [wizardState, operations, cells, groups, showToast, setCurrentStep, handleWizardChange, appendLog]);

  const handlePrevStep = useCallback((currentStepNum: number) => {
    const prev = currentStepNum - 1;
    if (prev >= 1) {
      setCurrentStep(prev);
      handleWizardChange({ currentStep: prev });
    }
  }, [setCurrentStep, handleWizardChange]);

  const handleCommit = useCallback(async () => {
    setLoading?.(true);
    try {
      let finalCellId = Number(wizardState.selectedCellId);
      let finalAssemblyName = wizardState.selectedAssemblyName;
      let finalGroupId = Number(wizardState.selectedGroupId);

      // 1. Cell Creation
      if (wizardState.cellMode === 'create' && wizardState.newCellName.trim()) {
        finalCellId = await handleAddCellInline(wizardState.newCellName.trim());
      }

      // 2. Assembly Creation
      if (wizardState.assemblyMode === 'create' && wizardState.newAssemblyName.trim()) {
        finalAssemblyName = await handleAddAssemblyInline({
          Name: wizardState.newAssemblyName.trim().toUpperCase().replace(/\s/g, '_'),
          Description: wizardState.newAssemblyDesc.trim() || 'No description',
          Parent: wizardState.newAssemblyParent ? wizardState.newAssemblyParent : null,
          MainSerial: wizardState.newAssemblyMainSerial ? 1 : 0,
          SerialLength: wizardState.newAssemblyMainSerial ? (parseInt(wizardState.newAssemblySerialLength) || null) : null
        });
      }

      // 3. Group Creation
      if (wizardState.groupMode === 'create' && wizardState.newGroupOP.trim()) {
        finalGroupId = await handleAddGroupInline({
          id_CELL: finalCellId,
          OP: parseInt(wizardState.newGroupOP),
          Description: wizardState.newGroupDesc.trim(),
          AssemblyName: finalAssemblyName,
          isAsmOP_or_FTC: wizardState.newGroupIsAsm ? 1 : 0,
          Force_UTT_Check: wizardState.newGroupForceUtt ? 1 : 0,
          Force_EmptySerials: wizardState.newGroupForceEmpty ? 1 : 0,
          PLC_PassValue: wizardState.newGroupPlcPass || '9999'
        });
      }

      // 4. Create Operation (Station)
      const matchedGroup = groups.find(g => g.id === finalGroupId) || { OP: parseInt(wizardState.newGroupOP) || 0 };

      const newOperation: Omit<LineOperation, 'ID'> = {
        id_GROUP: finalGroupId,
        StationOP: matchedGroup.OP,
        StationID: wizardState.newStationID.trim().toUpperCase(),
        StationName: wizardState.newStationName.trim(),
        Deleted: 0,
        Complex_FTQ: wizardState.newStationComplexFtq ? 1 : 0,
        FTQ_DATA_Result: wizardState.newStationComplexFtq && wizardState.newStationFtqRes ? 1 : null,
        FTQ_DATA_UTT: wizardState.newStationComplexFtq && wizardState.newStationFtqUtt ? 0 : null,
        DoNotMove: wizardState.newStationDoNotMove ? 1 : 0
      };

      const targetDbName = dbName || 'NexTrace_CD6';
      const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_LINE_OPERATION (id_GROUP, StationOP, StationID, StationName, Complex_FTQ, DoNotMove) VALUES (${newOperation.id_GROUP}, ${newOperation.StationOP}, '${newOperation.StationID}', '${newOperation.StationName}', ${newOperation.Complex_FTQ}, ${newOperation.DoNotMove})"`;
      await createOperationUseCase.execute(newOperation);
      await refreshData();

      appendLog(cmdStr, [
        "(1 row affected)",
        `StationID ${newOperation.StationID} successfully committed into ${targetDbName} database.`
      ]);

      // Exit Wizard and reset state
      setCurrentStep(null);
      setWizardState(defaultWizardState());
      showToast(`Station ${newOperation.StationID} successfully committed into ${targetDbName}!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Error executing SQL transactions', 'error');
    } finally {
      setLoading?.(false);
    }
  }, [wizardState, groups, handleAddCellInline, handleAddAssemblyInline, handleAddGroupInline, showToast, refreshData, setCurrentStep, defaultWizardState, appendLog, setLoading, dbName]);

  const handleCloseWizard = useCallback(() => {
    if (window.confirm('Are you sure you want to cancel the Wizard? All unsaved inputs will be lost.')) {
      setCurrentStep(null);
      setWizardState(defaultWizardState());
      showToast('Wizard cancelled', 'info');
    }
  }, [setCurrentStep, defaultWizardState, showToast]);

  return {
    wizardState,
    showCodeFlash,
    cmdLogs,
    handleWizardChange,
    handleNextStep,
    handlePrevStep,
    handleCommit,
    handleCloseWizard,
    handleAddCellInline,
    handleAddAssemblyInline,
    handleAddGroupInline,
    handleAddOperationInline
  };
}
