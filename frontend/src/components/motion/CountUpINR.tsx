import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { formatINR, toNumericAmount } from "../../lib/currency";

interface CountUpINRProps {
  value: number | string | null | undefined;
  durationMs?: number;
}

/**
 * Animates a monetary KPI from 0 to its exact backend value once when entering the viewport,
 * always settling on the exact source value and respecting prefers-reduced-motion.
 */
export function CountUpINR({ value, durationMs = 850 }: CountUpINRProps) {
  const target = toNumericAmount(value);
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const [displayValue, setDisplayValue] = useState<number>(() => (prefersReduced ? target : 0));
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (prefersReduced) {
      setDisplayValue(target);
      return;
    }
    if (!isInView) return;

    if (hasAnimatedRef.current) {
      setDisplayValue(target);
      return;
    }

    hasAnimatedRef.current = true;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayValue(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, isInView, prefersReduced, durationMs]);

  return (
    <span ref={ref} className="financial-num">
      {formatINR(displayValue)}
    </span>
  );
}
