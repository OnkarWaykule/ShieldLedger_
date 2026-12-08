import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE, MOTION_VIEWPORT } from "../../lib/motion";

interface BudgetProgressBarProps {
  percentage: number;
  status: "ok" | "warning" | "exceeded";
}

const BAR_CLASS: Record<BudgetProgressBarProps["status"], string> = {
  ok: "bg-semantic-success",
  warning: "bg-semantic-warning",
  exceeded: "bg-semantic-danger",
};

/** Animated budget fill bar that clearly distinguishes safe, warning, and exceeded states. */
export function BudgetProgressBar({ percentage, status }: BudgetProgressBarProps) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(percentage, 100));

  return (
    <div className="h-2.5 rounded-full bg-elevated border border-line overflow-hidden">
      <motion.div
        initial={prefersReduced ? { width: `${clamped}%` } : { width: "0%" }}
        whileInView={{ width: `${clamped}%` }}
        viewport={MOTION_VIEWPORT}
        transition={{
          duration: prefersReduced ? 0 : MOTION_DURATION.reveal,
          ease: MOTION_EASE.standard,
        }}
        className={`h-full rounded-full ${BAR_CLASS[status]}`}
      />
    </div>
  );
}
