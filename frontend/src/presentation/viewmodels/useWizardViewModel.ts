import { useState, useCallback } from 'react';
import { WizardState, GroupEntry, MachineEntry, LineCell, AssemblyDef, LineGroup, LineOperation } from '../../domain/entities';
import {
  createCellUseCase,
  createAssemblyUseCase,
  updateAssemblyUseCase,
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

const defaultGroupEntry = (groups: LineGroup[]): GroupEntry => ({
  mode: 'select',
  selectedGroupId: groups[0]?.id || '',
  newGroupOP: '',
  newGroupDesc: '',
  newGroupIsAsm: true,
  newGroupForceUtt: false,
  newGroupForceEmpty: false,
  newGroupPlcPass: '9999',
  committed: false
});

const defaultMachineEntry = (): MachineEntry => ({
  newStationID: '',
  newStationName: '',
  newStationComplexFtq: false,
  newStationFtqRes: true,
  newStationFtqUtt: false,
  newStationDoNotMove: false,
  committed: false
});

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
    groupEntries: [defaultGroupEntry(groups)],
    machineEntries: [defaultMachineEntry()]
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
    setWizardState(prev => ({ ...prev, ...updates }));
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

  const handleUpdateAssemblyInline = useCallback(async (id: number, def: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> => {
    const cmdStr = `sqlcmd -S SERVER -Q "UPDATE TA_ASSEMBLY_DEF SET Name='${def.Name}', Description='${def.Description}', Parent=${def.Parent ? `'${def.Parent}'` : 'NULL'}, MainSerial=${def.MainSerial}, SerialLength=${def.SerialLength !== null ? def.SerialLength : 'NULL'} WHERE id=${id}"`;
    setLoading?.(true);
    try {
      const asm = await updateAssemblyUseCase.execute(id, def);
      await refreshData();
      appendLog(cmdStr, [
        "(1 row affected)",
        `Assembly component '${asm.Name}' updated successfully in catalogs.`
      ]);
      return asm;
    } catch (err: any) {
      appendLog(cmdStr, [
        `Msg 547, Level 16, State 0`,
        `SQL Server Error (FK Conflict): ${err.message || 'Unknown error'}`
      ]);
      showToast(err.message || 'Error updating assembly catalog', 'error');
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
      // Validate all group entries
      for (let i = 0; i < wizardState.groupEntries.length; i++) {
        const entry = wizardState.groupEntries[i];
        if (entry.mode === 'select' && !entry.selectedGroupId) {
          showToast(`Group ${i + 1}: Please select or create an Operation Group.`, 'error');
          return;
        }
        if (entry.mode === 'create') {
          const opVal = parseInt(entry.newGroupOP);
          if (isNaN(opVal)) {
            showToast(`Group ${i + 1}: Operation Group OP must be an integer.`, 'error');
            return;
          }
          if (!entry.newGroupDesc.trim()) {
            showToast(`Group ${i + 1}: Group Description is required.`, 'error');
            return;
          }
        }
      }

      // Ensure machineEntries length matches groupEntries
      const currentMachines = wizardState.machineEntries;
      const needed = wizardState.groupEntries.length;
      let newMachines = [...currentMachines];
      while (newMachines.length < needed) newMachines.push(defaultMachineEntry());
      newMachines = newMachines.slice(0, needed);

      appendLog(`set GROUP_COUNT=${needed}`, [
        `${needed} Operation Group(s) staged for commit.`
      ]);

      setCurrentStep(4);
      handleWizardChange({ currentStep: 4, machineEntries: newMachines });
    } else if (currentStepNum === 4) {
      // Validate all machine entries before advancing
      for (let i = 0; i < wizardState.machineEntries.length; i++) {
        const machine = wizardState.machineEntries[i];
        if (machine.committed) continue;
        if (!machine.newStationID.trim()) {
          showToast(`Machine ${i + 1}: StationID is required.`, 'error');
          return;
        }
        const duplicateInDB = operations.some(
          op => op.StationID.toUpperCase() === machine.newStationID.toUpperCase()
        );
        const duplicateInWizard = wizardState.machineEntries.some(
          (m, j) => j !== i && m.newStationID.trim() && m.newStationID.toUpperCase() === machine.newStationID.toUpperCase()
        );
        if (duplicateInDB || duplicateInWizard) {
          showToast(`Machine ${i + 1}: StationID '${machine.newStationID}' is already registered.`, 'error');
          return;
        }
        if (!machine.newStationName.trim()) {
          showToast(`Machine ${i + 1}: Station name is required.`, 'error');
          return;
        }
      }

      wizardState.machineEntries.forEach((m, i) => {
        appendLog(`set STATION_ID_${i + 1}=${m.newStationID.toUpperCase()}`, [
          `Target Station Name: '${m.newStationName}'`,
          `FTQ Verification Matrix: ${m.newStationComplexFtq ? 'ENABLED' : 'DISABLED'}`
        ]);
      });

      setCurrentStep(5);
      handleWizardChange({ currentStep: 5 });
    }
  }, [wizardState, operations, cells, showToast, setCurrentStep, handleWizardChange, appendLog]);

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

      const targetDbName = dbName || 'NexTrace_CD6';
      const committedIds: string[] = [];

      // 3. For each group+machine pair
      for (let i = 0; i < wizardState.groupEntries.length; i++) {
        const groupEntry = wizardState.groupEntries[i];
        const machineEntry = wizardState.machineEntries[i];

        let finalGroupId = Number(groupEntry.selectedGroupId);

        if (groupEntry.mode === 'create' && groupEntry.newGroupOP.trim() && !groupEntry.committed) {
          finalGroupId = await handleAddGroupInline({
            id_CELL: finalCellId,
            OP: parseInt(groupEntry.newGroupOP),
            Description: groupEntry.newGroupDesc.trim(),
            AssemblyName: finalAssemblyName,
            isAsmOP_or_FTC: groupEntry.newGroupIsAsm ? 1 : 0,
            Force_UTT_Check: groupEntry.newGroupForceUtt ? 1 : 0,
            Force_EmptySerials: groupEntry.newGroupForceEmpty ? 1 : 0,
            PLC_PassValue: groupEntry.newGroupPlcPass || '9999'
          });
        }

        if (!machineEntry.committed) {
          const matchedGroup = groups.find(g => g.id === finalGroupId) || { OP: parseInt(groupEntry.newGroupOP) || 0 };
          const newOperation: Omit<LineOperation, 'ID'> = {
            id_GROUP: finalGroupId,
            StationOP: matchedGroup.OP,
            StationID: machineEntry.newStationID.trim().toUpperCase(),
            StationName: machineEntry.newStationName.trim(),
            Deleted: 0,
            Complex_FTQ: machineEntry.newStationComplexFtq ? 1 : 0,
            FTQ_DATA_Result: machineEntry.newStationComplexFtq && machineEntry.newStationFtqRes ? 1 : null,
            FTQ_DATA_UTT: machineEntry.newStationComplexFtq && machineEntry.newStationFtqUtt ? 0 : null,
            DoNotMove: machineEntry.newStationDoNotMove ? 1 : 0
          };

          const cmdStr = `sqlcmd -S SERVER -Q "INSERT INTO TA_LINE_OPERATION (...) VALUES (${finalGroupId}, '${newOperation.StationID}', ...)"`;
          await createOperationUseCase.execute(newOperation);
          committedIds.push(newOperation.StationID);
          appendLog(cmdStr, [
            "(1 row affected)",
            `StationID ${newOperation.StationID} successfully committed into ${targetDbName} database.`
          ]);
        }
      }

      await refreshData();

      setCurrentStep(null);
      setWizardState(defaultWizardState());
      const summary = committedIds.length > 0 ? committedIds.join(', ') : 'stations already committed';
      showToast(`${committedIds.length} station(s) committed into ${targetDbName}: ${summary}`, 'success');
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

  const resetWizard = useCallback(() => {
    setWizardState(defaultWizardState());
  }, [defaultWizardState]);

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
    handleUpdateAssemblyInline,
    handleAddGroupInline,
    handleAddOperationInline,
    resetWizard
  };
}
