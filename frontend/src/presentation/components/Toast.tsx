import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastNotification {
  message: string;
  type: ToastType;
  title?: string;
}

interface ToastProps {
  notification: ToastNotification | null;
}

const CONFIG = {
  success: { icon: CheckCircle2, title: 'All set', background: 'bg-[#04734f] dark:bg-[#066345]' },
  error: { icon: AlertCircle, title: 'Something went wrong', background: 'bg-[#b91c1c] dark:bg-[#a61f24]' },
  info: { icon: Info, title: 'Heads up', background: 'bg-[#08657a] dark:bg-[#07576b]' },
};

export default function Toast({ notification }: ToastProps) {
  const reduceMotion = useReducedMotion();
  const config = notification ? CONFIG[notification.type] : CONFIG.info;
  const Icon = config.icon;

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(14px_+_env(safe-area-inset-bottom))] z-[9999] flex justify-center px-3">
      <AnimatePresence>
        {notification && (
          <motion.div
            id="toast-container"
            role={notification.type === 'error' ? 'alert' : 'status'}
            aria-atomic="true"
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.96 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
            className={`flex w-full max-w-[470px] items-center gap-2.5 rounded-[14px] px-[15px] py-2 text-white shadow-[0_8px_20px_#15223726] dark:shadow-[0_8px_20px_#0006] ${config.background}`}
          >
            <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-4">{notification.title ?? config.title}</p>
              <p className="mt-0.5 break-words text-xs leading-[15px] text-white/95">{notification.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
