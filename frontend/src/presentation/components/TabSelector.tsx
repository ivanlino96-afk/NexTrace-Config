import React from 'react';

interface TabOption {
  value: string;
  label: string;
}

interface TabSelectorProps {
  options: TabOption[];
  selectedValue: string;
  onChange: (value: string) => void;
}

export const TabSelector: React.FC<TabSelectorProps> = ({
  options,
  selectedValue,
  onChange
}) => {
  return (
    <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200/50">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`text-[9.5px] font-black uppercase px-3 py-1.5 rounded-lg transition-all cursor-pointer active:scale-95 ${
            selectedValue === opt.value
              ? 'bg-white text-sky-655 shadow-xs border border-slate-200/20 font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
};

export default TabSelector;
