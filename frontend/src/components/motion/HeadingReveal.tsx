import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE, MOTION_VIEWPORT } from "../../lib/motion";

interface HeadingRevealProps {
  lines: string[];
  as?: "h1" | "h2";
  className?: string;
  highlightLastLine?: boolean;
}

/** Line-by-line cinematic heading reveal (650–800ms), safe above the fold. */
export function HeadingReveal({
  lines,
  as = "h1",
  className = "",
  highlightLastLine = false,
}: HeadingRevealProps) {
  const prefersReduced = useReducedMotion();
  const Tag = as;

  if (prefersReduced) {
    return (
      <Tag className={className}>
        {lines.map((line, i) => (
          <span
            key={i}
            className={`block ${
              highlightLastLine && i === lines.length - 1 ? "text-gold" : ""
            }`}
          >
            {line}{" "}
          </span>
        ))}
      </Tag>
    );
  }

  return (
    <Tag className={className}>
      {lines.map((line, i) => (
        <motion.span
          key={i}
          className={`block ${
            highlightLastLine && i === lines.length - 1 ? "text-gold" : ""
          }`}
          initial={{ y: 18, opacity: 0 }}
          {...(as === "h1"
            ? { animate: { y: 0, opacity: 1 } }
            : { whileInView: { y: 0, opacity: 1 }, viewport: MOTION_VIEWPORT })}
          transition={{
            duration: MOTION_DURATION.heading,
            delay: i * 0.08,
            ease: MOTION_EASE.smooth,
          }}
        >
          {line}{" "}
        </motion.span>
      ))}
    </Tag>
  );
}
