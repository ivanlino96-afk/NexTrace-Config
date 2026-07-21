import React, { useState, useEffect, useRef } from 'react';
import { Database, Copy, Check, Download, Terminal, Unlock } from 'lucide-react';
import { WizardState } from '../../domain/entities';

interface CodePreviewProps {
  state: WizardState;
  showFlash: boolean;
  cmdLogs: string[];
  dbName?: string;
}

export default function CodePreview({ state, showFlash, cmdLogs, dbName }: CodePreviewProps) {
  const [activeTab, setActiveTab] = useState<'sql' | 'json' | 'env'>('sql');
  const [copied, setCopied] = useState(false);
  const cmdBottomRef = useRef<HTMLDivElement>(null);
  const targetDb = dbName || 'NexTrace_CD6';

  useEffect(() => {
    if (cmdBottomRef.current) {
      cmdBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [cmdLogs]);

  // Helper to escape single quotes in SQL strings
  const esc = (str: string, defaultValue = '[PENDING]') => {
    if (!str) return defaultValue;
    return str.replace(/'/g, "''");
  };

  const getSqlText = () => {
    let sql = `-- NexTrace Hierarchy Configurator Script\n`;
    sql += `-- System Target: [${targetDb}] (MS SQL Server 2019/2022)\n`;
    sql += `-- Generated: ${new Date().toISOString().replace('T', ' ').substring(0, 19)} UTC\n\n`;

    // 1. Cell (TA_LINE_CELL)
    if (state.cellMode === 'create') {
      const cellNameVal = esc(state.newCellName, 'NEW_CELL_PENDING');
      sql += `-- LEVEL 1: PROJECT & CELLS\n`;
      sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_CELL] (\n`;
      sql += `    [NAME]\n`;
      sql += `) \n`;
      sql += `VALUES (\n`;
      sql += `    '${cellNameVal}'\n`;
      sql += `);\n`;
      sql += `DECLARE @cell_id INT = SCOPE_IDENTITY(); -- Captured auto-increment ID\n\n`;
    } else {
      const cid = state.selectedCellId || '@cell_id';
      sql += `-- LEVEL 1: REFERENCE EXISTING CELL (ID: ${cid})\n`;
      sql += `DECLARE @cell_id INT = ${cid};\n\n`;
    }

    // 2. Assembly (TA_ASSEMBLY_DEF)
    if (state.assemblyMode === 'create') {
      const asmNameVal = esc(state.newAssemblyName, 'NEW_ASM_PENDING');
      const asmDescVal = esc(state.newAssemblyDesc, 'No Description');
      const asmParentVal = state.newAssemblyParent ? `'${esc(state.newAssemblyParent)}'` : 'NULL';
      const mainSerialVal = state.newAssemblyMainSerial ? 1 : 0;
      const serialLenVal = state.newAssemblySerialLength ? parseInt(state.newAssemblySerialLength) || 'NULL' : 'NULL';

      sql += `-- CREAR COMPONENTES -------------------------------------------- \n`;
      sql += `/*\n`;
      sql += `INSERT INTO [${targetDb}].[dbo].[TA_ASSEMBLY_DEF]\n`;
      sql += `(\n`;
      sql += `       [Name]\n`;
      sql += `      ,[Description]\n`;
      sql += `      ,[Parent]\n`;
      sql += `      ,[MainSerial]\n`;
      sql += `      ,[SerialLength]\n`;
      sql += `)\n`;
      sql += `VALUES \n`;
      sql += `(\n`;
      sql += `       '${asmNameVal}'\n`;
      sql += `      ,'${asmDescVal}'\n`;
      sql += `      ,${asmParentVal === 'NULL' ? 'NULL' : asmParentVal}\n`;
      sql += `      ,${mainSerialVal}\n`;
      sql += `      ,${serialLenVal}\n`;
      sql += `)\n`;
      sql += `*/\n\n`;
    } else {
      sql += `-- SELECCIONAR COMPONENTES -------------------------------------------- \n`;
      sql += `SELECT [id]\n`;
      sql += `      ,[Name]\n`;
      sql += `      ,[Description]\n`;
      sql += `      ,[Parent]\n`;
      sql += `      ,[MainSerial]\n`;
      sql += `      ,[SerialLength]\n`;
      sql += `  FROM [${targetDb}].[dbo].[TA_ASSEMBLY_DEF] WITH (NOLOCK)\n`;
      sql += `  ORDER BY id DESC;\n\n`;
    }

    // 3. Group (TA_LINE_GROUP)
    const asmNameString = state.assemblyMode === 'create' 
      ? esc(state.newAssemblyName, 'PENDING_ASM') 
      : esc(state.selectedAssemblyName, 'PENDING_ASM');

    if (state.groupMode === 'create') {
      const opNum = state.newGroupOP || '0';
      const grpDesc = esc(state.newGroupDesc, 'New Group Description');
      const isAsmVal = state.newGroupIsAsm ? 1 : 0;
      const forceUttVal = state.newGroupForceUtt ? 1 : 0;
      const forceEmptyVal = state.newGroupForceEmpty ? 1 : 0;
      const plcPassVal = esc(state.newGroupPlcPass || '9999');

      sql += `-- LEVEL 2: OPERATION GROUPS\n`;
      sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_GROUP] (\n`;
      sql += `    [id_CELL],\n`;
      sql += `    [OP],\n`;
      sql += `    [Description],\n`;
      sql += `    [AssemblyName],\n`;
      sql += `    [isAsmOP_or_FTC],\n`;
      sql += `    [Force_UTT_Check],\n`;
      sql += `    [Force_EmptySerials],\n`;
      sql += `    [PLC_PassValue]\n`;
      sql += `) \n`;
      sql += `VALUES (\n`;
      sql += `    @cell_id,\n`;
      sql += `    ${opNum},\n`;
      sql += `    '${grpDesc}',\n`;
      sql += `    '${asmNameString}',\n`;
      sql += `    ${isAsmVal},\n`;
      sql += `    ${forceUttVal},\n`;
      sql += `    ${forceEmptyVal},\n`;
      sql += `    '${plcPassVal}'\n`;
      sql += `);\n`;
      sql += `DECLARE @group_id INT = SCOPE_IDENTITY(); -- Captured auto-increment ID\n`;
      sql += `DECLARE @station_op INT = ${opNum};\n\n`;
    } else {
      const gid = state.selectedGroupId || '@group_id';
      sql += `-- LEVEL 2: REFERENCE EXISTING OPERATION GROUP (ID: ${gid})\n`;
      sql += `DECLARE @group_id INT = ${gid};\n`;
      sql += `DECLARE @station_op INT = (SELECT TOP 1 [OP] FROM [${targetDb}].[dbo].[TA_LINE_GROUP] WHERE [id] = @group_id);\n\n`;
    }

    // 4. Operation (TA_LINE_OPERATION)
    const stId = esc(state.newStationID, 'STATION_ID_PENDING');
    const stName = esc(state.newStationName, 'New Station / Machine');
    const complexFtqVal = state.newStationComplexFtq ? 1 : 0;
    const ftqResVal = state.newStationComplexFtq && state.newStationFtqRes ? 1 : 'NULL';
    const ftqUttVal = state.newStationComplexFtq && state.newStationFtqUtt ? 0 : 'NULL';
    const doNotMoveVal = state.newStationDoNotMove ? 1 : 0;

    sql += `-- CREATE MACHINE -----------------------------------\n`;
    sql += `/*\n`;
    sql += `INSERT INTO [${targetDb}].[dbo].[TA_LINE_OPERATION]  (\n`;
    sql += `     [id_GROUP]\n`;
    sql += `    ,[StationOP]\n`;
    sql += `    ,[StationID]\n`;
    sql += `    ,[StationName]\n`;
    sql += `    ,[Deleted]\n`;
    sql += `    ,[Complex_FTQ]\n`;
    sql += `    ,[FTQ_DATA_Result]\n`;
    sql += `    ,[FTQ_DATA_UTT]\n`;
    sql += `    ,[DoNotMove])\n`;
    sql += `VALUES(\n`;
    sql += `     @group_id\n`;
    sql += `    ,@station_op                                       -- OP identification number\n`;
    sql += `    ,'${stId}'                              -- StationID\n`;
    sql += `    ,'${stName}'  -- StationName\n`;
    sql += `    ,0                           -- \n`;
    sql += `    ,${complexFtqVal}                           -- \n`;
    sql += `    ,${ftqResVal}                        -- \n`;
    sql += `    ,${ftqUttVal}                        -- \n`;
    sql += `    ,${doNotMoveVal}\n`;
    sql += `)\n`;
    sql += `*/\n\n`;

    sql += `-- MACHINES ---------------------------------------------\n`;
    sql += `SELECT \n`;
    sql += `     [ID]\n`;
    sql += `    ,[id_GROUP]\n`;
    sql += `    ,[StationOP]\n`;
    sql += `    ,[StationID]\n`;
    sql += `    ,[StationName]\n`;
    sql += `    ,[Deleted]\n`;
    sql += `    ,[Complex_FTQ]\n`;
    sql += `    ,[FTQ_DATA_Result]\n`;
    sql += `    ,[FTQ_DATA_UTT]\n`;
    sql += `    ,[DoNotMove]\n`;
    sql += `FROM [${targetDb}].[dbo].[TA_LINE_OPERATION] WITH (NOLOCK)\n`;
    sql += `ORDER BY id DESC;\n`;

    return sql;
  };

  const getJsonText = () => {
    return JSON.stringify(
      {
        system: "NexTrace Hierarchy Configurator (NHC)",
        database: targetDb,
        configuratorVersion: "v1.5.2",
        payload: {
          cell: {
            mode: state.cellMode,
            id: state.cellMode === 'select' ? state.selectedCellId : 'PENDING_IDENTITY',
            name: state.cellMode === 'select' ? '[REFERENCED]' : state.newCellName || 'PENDING'
          },
          assembly: {
            mode: state.assemblyMode,
            name: state.assemblyMode === 'select' ? state.selectedAssemblyName : state.newAssemblyName || 'NONE',
            description: state.assemblyMode === 'select' ? '[REFERENCED]' : state.newAssemblyDesc || '',
            parent: state.newAssemblyParent || null,
            mainSerial: state.newAssemblyMainSerial ? 1 : 0,
            serialLength: state.newAssemblySerialLength ? parseInt(state.newAssemblySerialLength) || null : null
          },
          group: {
            mode: state.groupMode,
            id: state.groupMode === 'select' ? state.selectedGroupId : 'PENDING_IDENTITY',
            op: state.groupMode === 'select' ? '[REFERENCED]' : parseInt(state.newGroupOP) || 0,
            description: state.groupMode === 'select' ? '[REFERENCED]' : state.newGroupDesc || '',
            isAsmOP_or_FTC: state.newGroupIsAsm ? 1 : 0,
            forceUtt: state.newGroupForceUtt ? 1 : 0,
            forceEmpty: state.newGroupForceEmpty ? 1 : 0,
            plcPassValue: state.newGroupPlcPass || '9999'
          },
          station: {
            station_id: state.newStationID || 'PENDING',
            station_name: state.newStationName || 'PENDING',
            deleted: 0,
            complex_ftq: state.newStationComplexFtq ? 1 : 0,
            ftq_res: state.newStationFtqRes ? 1 : null,
            ftq_utt: state.newStationFtqUtt ? 1 : null,
            do_not_move: state.newStationDoNotMove ? 1 : 0
          }
        },
        compiledAt: new Date().toISOString()
      },
      null,
      2
    );
  };

  const getEnvText = () => {
    const activeCellStr = state.cellMode === 'select' ? state.selectedCellId : 'NEW';
    const activeOpStr = state.groupMode === 'select' ? 'REF' : (state.newGroupOP || 'PENDING');
    return `# NexTrace Hierarchy Configuration Environment Variables
NEXTRACE_DB_SERVER="nxtrace-sql-prod.intranet.local"
NEXTRACE_DB_PORT="1433"
NEXTRACE_DB_NAME="${targetDb}"
NEXTRACE_ACTIVE_CELL_ID="${activeCellStr}"
NEXTRACE_ACTIVE_OP_NUMBER="${activeOpStr}"
NEXTRACE_STATION_ID="${state.newStationID || 'SD-PENDING'}"
NEXTRACE_STATION_NAME="${state.newStationName || 'PENDING'}"
NEXTRACE_PLC_PASS_VAL="${state.newGroupPlcPass || '9999'}"
`;
  };

  const getCurrentText = () => {
    if (activeTab === 'sql') return getSqlText();
    if (activeTab === 'json') return getJsonText();
    return getEnvText();
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(getCurrentText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const text = getCurrentText();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    
    let filename = 'nextrace_config';
    if (activeTab === 'sql') filename += '.sql';
    else if (activeTab === 'json') filename += '.json';
    else if (activeTab === 'env') filename += '.env';

    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderHighlightedSql = (text: string) => {
    const lines = text.split('\n');
    return lines.map((line, lineIndex) => {
      let codePart = line;
      let commentPart = '';
      const commentIndex = line.indexOf('--');
      if (commentIndex !== -1) {
        codePart = line.substring(0, commentIndex);
        commentPart = line.substring(commentIndex);
      }

      const tokenRegex = /(\'\'|\'[^\']*\'|@[a-zA-Z0-9_]+|\b(?:SELECT|INSERT|INTO|VALUES|DECLARE|INT|SCOPE_IDENTITY|TOP|FROM|WHERE|NULL)\b)/gi;
      const parts = codePart.split(tokenRegex);

      return (
        <div key={lineIndex} className="min-h-[1.2rem] text-slate-200">
          {parts.map((part, partIndex) => {
            if (!part) return null;
            const lowerPart = part.toLowerCase();

            if (part.startsWith("'") && part.endsWith("'")) {
              return <span key={partIndex} style={{ color: '#F97316' }}>{part}</span>;
            }
            if (part.startsWith("@")) {
              return <span key={partIndex} style={{ color: '#E2E8F0' }}>{part}</span>;
            }
            if (['select', 'insert', 'into', 'values', 'declare', 'int', 'top', 'from', 'where'].includes(lowerPart)) {
              return <span key={partIndex} style={{ color: '#38BDF8' }}>{part}</span>;
            }
            if (lowerPart === 'scope_identity') {
              return <span key={partIndex} style={{ color: '#F472B6' }}>{part}</span>;
            }
            if (lowerPart === 'null') {
              return <span key={partIndex} style={{ color: '#38BDF8' }}>{part}</span>;
            }
            return <span key={partIndex}>{part}</span>;
          })}
          {commentPart && <span style={{ color: '#64748B', fontStyle: 'italic' }}>{commentPart}</span>}
        </div>
      );
    });
  };

  return (    <aside className="w-full lg:w-1/2 bg-[#0B1329] border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col relative overflow-hidden shrink-0">
      
      {/* Sidebar Header */}
      <div className="p-4 border-b border-slate-800 bg-[#080E1E] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-500" />
          <span className="text-xs font-bold tracking-wider uppercase text-slate-200">
            {activeTab === 'sql' ? 'SQL Query Preview' : activeTab === 'json' ? 'JSON Payload Schema' : 'Node .env Manifest'}
          </span>
        </div>

        <div className="flex items-center gap-4">
          {/* Format Tabs formatted elegantly in Bento rounded pill design */}
          <div className="flex bg-[#0c1222]/85 p-1 rounded-xl text-[11px] border border-slate-800">
            <button
              onClick={() => setActiveTab('sql')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'sql'
                  ? 'bg-[#1E293B] text-white shadow-sm border border-slate-700/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              SQL
            </button>
            <button
              onClick={() => setActiveTab('json')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'json'
                  ? 'bg-[#1E293B] text-white shadow-sm border border-slate-700/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              JSON
            </button>
            <button
              onClick={() => setActiveTab('env')}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                activeTab === 'env'
                  ? 'bg-[#1E293B] text-white shadow-sm border border-slate-700/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ENV
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
            <span className="text-[10px] font-extrabold text-emerald-400 tracking-wider">LIVE</span>
          </div>
        </div>
      </div>

      {/* Code Text Area Wrapper */}
      <div className="flex-1 flex flex-col relative overflow-hidden">
        
        {/* Code Text Area */}
        <div 
          className={`flex-1 p-6 font-mono text-[13.5px] overflow-y-auto leading-relaxed relative z-10 transition-colors duration-300 ${
            showFlash ? 'bg-[#1E293B]/40' : 'bg-[#0B1329]'
          }`}
        >
          {activeTab === 'sql' ? (
            <pre className="whitespace-pre-wrap font-mono text-[13.5px] break-all select-all">
              {renderHighlightedSql(getSqlText())}
            </pre>
          ) : (
            <pre className="whitespace-pre-wrap text-slate-200 text-[13.5px] break-all select-all">
              {getCurrentText()}
            </pre>
          )}
        </div>

        {/* Floating Buttons */}
        <div className="absolute right-6 bottom-6 z-20 flex gap-2">
          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 bg-[#1E293B] border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-md transition-all active:scale-95"
            title="Download script file"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>

          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 bg-sky-600 text-white hover:bg-sky-700 text-xs font-bold px-4 py-2.5 rounded-2xl shadow-lg shadow-sky-950/40 transition-all active:scale-95"
            title="Copy payload to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* CMD Terminal Console Panel */}
      <div className="h-[200px] border-t border-slate-800 bg-slate-950 flex flex-col font-mono text-[10px] text-slate-300 leading-normal overflow-hidden relative shrink-0">
        {/* Terminal Title Bar */}
        <div className="bg-slate-900 border-b border-slate-800 px-3 py-1.5 flex items-center justify-between text-slate-400 select-none">
          <div className="flex items-center gap-1.5 font-sans font-bold text-[9px] uppercase tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse"></span>
            NexTrace Console Log (cmd.exe)
          </div>
          <span className="text-[9px] font-mono text-slate-500">sqlcmd.exe</span>
        </div>
        
        {/* Terminal Output */}
        <div className="flex-1 p-3.5 overflow-y-auto space-y-1 font-mono text-emerald-400 select-text selection:bg-emerald-900">
          {cmdLogs.map((logLine, index) => {
            if (logLine.startsWith("C:\\NexTrace\\Configurator>")) {
              return (
                <div key={index} className="text-slate-200 font-bold">
                  {logLine}
                </div>
              );
            }
            if (logLine.toLowerCase().includes("error") || logLine.toLowerCase().includes("msg ")) {
              return (
                <div key={index} className="text-rose-500 font-bold">
                  {logLine}
                </div>
              );
            }
            if (logLine.includes("1 row affected") || logLine.toLowerCase().includes("success")) {
              return (
                <div key={index} className="text-emerald-400 font-semibold">
                  {logLine}
                </div>
              );
            }
            return (
              <div key={index} className="text-slate-400">
                {logLine}
              </div>
            );
          })}
          <div ref={cmdBottomRef}></div>
        </div>
      </div>

    </aside>
  );
}
