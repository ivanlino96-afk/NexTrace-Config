import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CustomDropdownProps {
  options: DropdownOption[];
  selectedValue: string;
  onSelect: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  icon?: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
  triggerClassName?: string;
  boldLabel?: boolean;
}

export function CustomDropdown({
  options,
  selectedValue,
  onSelect,
  placeholder = 'Select option...',
  searchPlaceholder = 'Search...',
  icon,
  align = 'left',
  className = '',
  triggerClassName = '',
  boldLabel = true
}: CustomDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOption = options.find(opt => opt.value === selectedValue);

  const filtered = options.filter(opt =>
    opt.label.toLowerCase().includes(search.toLowerCase()) ||
    (opt.sublabel && opt.sublabel.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          setSearch('');
        }}
        className={`w-full flex items-center justify-between bg-white dark:bg-slate-900 border rounded-2xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-all duration-200 shadow-xs hover:bg-slate-50/50 dark:hover:bg-slate-850/50 focus:outline-none focus:ring-2 focus:ring-sky-500/20 ${
          isOpen ? 'border-sky-600 ring-2 ring-sky-500/10' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
        } ${triggerClassName}`}
      >
        <div className="flex items-center gap-2.5 truncate">
          {icon && <div className="text-slate-400 shrink-0">{icon}</div>}
          <div className="flex flex-col text-left truncate">
            {selectedOption ? (
              <>
                <span className={`${boldLabel ? 'font-bold' : 'font-normal'} text-slate-900 dark:text-slate-100 truncate leading-none`}>{selectedOption.label}</span>
                {selectedOption.sublabel && (
                  <span className="text-[9px] text-slate-455 dark:text-slate-500 font-medium truncate mt-1 leading-none">{selectedOption.sublabel}</span>
                )}
              </>
            ) : (
              <span className="text-slate-400 dark:text-slate-500 font-semibold">{placeholder}</span>
            )}
          </div>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ml-2 ${isOpen ? 'rotate-180 text-sky-600' : ''}`} />
      </button>

      {isOpen && (
        <div className={`absolute z-9200 mt-2 min-w-65 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-xl max-h-72 flex flex-col overflow-hidden animate-slide-up ${
          align === 'right' ? 'right-0' : 'left-0'
        }`}>
          {options.length > 3 && (
            <div className="p-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-slate-50/50 dark:bg-slate-950 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-slate-700 dark:text-slate-200 outline-none placeholder-slate-400 py-1"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          )}
          
          <div className="overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin max-h-60">
            {filtered.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-4 font-medium">No results found</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === selectedValue;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onSelect(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition-colors duration-150 cursor-pointer ${
                      isSelected
                        ? `bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 ${boldLabel ? 'font-bold' : 'font-medium'}`
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-805 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <div className="flex flex-col truncate">
                      <span className="truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className={`text-[9px] truncate mt-0.5 ${isSelected ? 'text-sky-400' : 'text-slate-450 dark:text-slate-500'}`}>
                          {opt.sublabel}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
