import React from "react";

interface CardProps {
  className?: string;
  surface?: "matte" | "glass";
  children: React.ReactNode;
}

export function Card({ className = "", surface = "matte", children }: CardProps) {
  const surfaceClass = surface === "glass" ? "surface-glass" : "surface-matte";
  return (
    <div
      className={`${surfaceClass} transition-[border-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`px-5 py-4 border-b border-line flex items-center justify-between gap-3 ${className}`}
    >
      {children}
    </div>
  );
}

export function CardTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="type-card-title text-ink">{children}</h2>;
}

export function CardContent({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}
