import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';

interface ModalProps {
  open:        boolean;
  onClose:     () => void;
  title?:      ReactNode;
  children:    ReactNode;
  footer?:     ReactNode;
  size?:       'sm' | 'md' | 'lg' | 'xl';
  closeOnOverlay?: boolean;
}

const sizeMap = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-3xl' };

export function Modal({ open, onClose, title, children, footer, size = 'md', closeOnOverlay = true }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
      onClick={closeOnOverlay ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
    >
      <div
        ref={ref}
        className={clsx(
          'relative w-full bg-white dark:bg-surface-dark rounded-xl3 border border-gray-200 dark:border-surface-dark-4 shadow-modal flex flex-col max-h-[90vh] animate-slide-down',
          sizeMap[size]
        )}
      >
        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 flex-shrink-0">
            <div className="font-sora font-bold text-lg text-gray-900 dark:text-white flex items-center gap-2">{title}</div>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-surface-dark-3 text-gray-400 hover:text-gray-700 transition-colors">
              <X size={16} />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">{children}</div>

        {/* Footer */}
        {footer && (
          <div className="modal-actions flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 dark:border-surface-dark-4 flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
