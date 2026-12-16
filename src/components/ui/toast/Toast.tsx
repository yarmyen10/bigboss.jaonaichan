import { useEffect, useRef } from "react";

interface ToastProps {
  message: string;
  /** how long it stays; use ~6000 for a message that says what to do next (ADR rule 16) */
  ms?: number;
  onHide: () => void;
}

// Success toast, bottom of the screen (full width on a phone, bottom right from sm). Render it only while there is a message.
const Toast: React.FC<ToastProps> = ({ message, ms = 3000, onHide }) => {
  const hide = useRef(onHide);   // a new inline onHide on every render must not restart the timer
  useEffect(() => { hide.current = onHide; });
  useEffect(() => {
    const t = setTimeout(() => hide.current(), ms);
    return () => clearTimeout(t);
  }, [message, ms]);

  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-50 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-lg dark:border-gray-800 dark:bg-gray-900 sm:inset-x-auto sm:right-6">
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500">✓</span>
      <p className="text-sm font-medium text-gray-800 dark:text-white/90">{message}</p>
    </div>
  );
};

export default Toast;
