import React from "react";
import { Card, CardContent } from "./Card";

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  sublabel?: string;
  icon?: React.ReactNode;
}

export function MetricCard({ label, value, sublabel, icon }: MetricCardProps) {
  return (
    <Card surface="matte">
      <CardContent className="flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
            {label}
          </p>
          <div className="type-kpi text-ink whitespace-nowrap">{value}</div>
          {sublabel && <p className="text-xs text-ink-secondary">{sublabel}</p>}
        </div>
        {icon && (
          <div className="p-2 rounded-btn bg-elevated border border-line text-gold shrink-0">
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
