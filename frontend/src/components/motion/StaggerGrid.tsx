import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  CARD_STAGGER_S,
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_VIEWPORT,
  REVEAL_DISTANCE_PX,
} from "../../lib/motion";

export function StaggerGrid({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={MOTION_VIEWPORT}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: CARD_STAGGER_S } },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: REVEAL_DISTANCE_PX },
        visible: {
          opacity: 1,
          y: 0,
          transition: {
            duration: MOTION_DURATION.reveal,
            ease: MOTION_EASE.standard,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
