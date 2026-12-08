import React from "react";

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "gold";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-elevated text-ink-secondary border border-line",
  success: "bg-semantic-success/15 text-semantic-success border border-semantic-success/30",
  warning: "bg-semantic-warning/15 text-semantic-warning border border-semantic-warning/30",
  danger: "bg-semantic-danger/15 text-semantic-danger border border-semantic-danger/30",
  info: "bg-semantic-info/15 text-semantic-info border border-semantic-info/30",
  gold: "bg-gold/15 text-gold border border-gold/30",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
