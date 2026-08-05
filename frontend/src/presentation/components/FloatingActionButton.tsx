import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Zap, X } from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';

export interface FABAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  color?: string;
  hoverColor?: string;
}

interface Props {
  actions: FABAction[];
}

export default function FloatingActionButton({ actions }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const { nexteerMode } = useDatabase();
  const primaryColor = nexteerMode ? '#DC0202' : '#0284C7';
  const closedColor  = nexteerMode ? '#AA0202' : '#0B192C';

  return (
    <>
      {/* Click-outside backdrop */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="fab-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0"
            style={{ zIndex: 8990 }}
            onClick={() => setIsOpen(false)}
          />
        )}
      </AnimatePresence>

      <div
        className="fixed bottom-6 right-6 flex flex-col items-end gap-3"
        style={{ zIndex: 9000 }}
      >
        {/* Action items — rendered bottom-to-top above the FAB */}
        <AnimatePresence>
          {isOpen &&
            [...actions].reverse().map((action, i) => {
              const reverseIndex = actions.length - 1 - i;
              return (
                <motion.div
                  key={action.id}
                  initial={{ opacity: 0, x: 12, scale: 0.7 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 12, scale: 0.7 }}
                  transition={{
                    delay: reverseIndex * 0.06,
                    type: 'spring',
                    stiffness: 480,
                    damping: 26,
                  }}
                  className="flex items-center gap-3"
                >
                  {/* Tooltip label */}
                  <div className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-full shadow-xl font-mono whitespace-nowrap select-none border border-slate-700">
                    {action.label}
                  </div>

                  {/* Action button */}
                  <button
                    onClick={() => {
                      action.onClick();
                      setIsOpen(false);
                    }}
                    className="w-11 h-11 rounded-full shadow-xl flex items-center justify-center transition-transform active:scale-90 hover:scale-110"
                    style={{ backgroundColor: action.color ?? primaryColor }}
                    title={action.label}
                  >
                    {action.icon}
                  </button>
                </motion.div>
              );
            })}
        </AnimatePresence>

        {/* Main FAB trigger */}
        <motion.button
          onClick={() => setIsOpen((v) => !v)}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.9 }}
          className="w-14 h-14 rounded-full flex items-center justify-center text-white shadow-2xl shadow-sky-600/40 transition-colors"
          style={{ backgroundColor: isOpen ? closedColor : primaryColor }}
          aria-label="Quick actions"
        >
          <motion.div
            animate={{ rotate: isOpen ? 90 : 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
          >
            {isOpen ? (
              <X className="w-6 h-6" />
            ) : (
              <Zap className="w-6 h-6" />
            )}
          </motion.div>
        </motion.button>
      </div>
    </>
  );
}
