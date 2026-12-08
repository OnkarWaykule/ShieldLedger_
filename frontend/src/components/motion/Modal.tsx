import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE } from "../../lib/motion";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

/** Accessible modal with opacity + scale entrance/exit and Escape key support. */
export function Modal({ open, onClose, title, children }: ModalProps) {
  const prefersReduced = useReducedMotion();

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: MOTION_DURATION.modal, ease: MOTION_EASE.standard }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg surface-matte p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <h2 className="type-card-title text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-ink-muted hover:text-ink px-2 py-1 rounded-btn"
            aria-label="Close modal"
          >
            Esc
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </motion.div>
    </div>
  );
}
