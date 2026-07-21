import React from 'react';

interface SqlPreviewEditorProps {
  sqlText: string;
  filename?: string;
  maxHeightClass?: string;
}

export const SqlPreviewEditor: React.FC<SqlPreviewEditorProps> = ({
  sqlText,
  filename = 'migration_query.sql',
  maxHeightClass = 'max-h-[320px] lg:max-h-none'
}) => {
  const renderHighlightedSql = (text: string) => {
    if (!text) return null;
    const lines = text.split('\n');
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
        <div key={lineIndex} className="min-h-[1.2rem] font-mono">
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
            return <span key={partIndex} className="text-slate-300">{part}</span>;
          })}
          {commentPart && <span style={{ color: '#00FF00', fontStyle: 'italic' }}>{commentPart}</span>}
        </div>
      );
    });
  };

  return (
    <div className="flex-1 flex flex-col border border-slate-850 bg-[#0A0E17] rounded-3xl overflow-hidden shadow-xl">
      <div className="bg-[#0D131F] border-b border-slate-850 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
          <span className="w-2.5 h-2.5 rounded-full bg-[#EAB308]"></span>
          <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]"></span>
          <span className="text-[10px] text-slate-500 font-mono ml-2">{filename}</span>
        </div>
        <span className="text-[9px] text-sky-400 font-mono font-bold">SQL LIVE</span>
      </div>
      <div className={`flex-1 p-6 font-mono text-[10.5px] leading-relaxed text-slate-350 overflow-auto custom-scrollbar select-text ${maxHeightClass}`}>
        {renderHighlightedSql(sqlText)}
      </div>
    </div>
  );
};

export default SqlPreviewEditor;
