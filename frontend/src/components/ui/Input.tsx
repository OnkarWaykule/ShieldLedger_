import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export function Input({ label, id, error, className = "", ...props }: InputProps) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-[0.875rem] font-medium text-ink-secondary"
      >
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full rounded-btn border px-3.5 py-2 text-sm bg-elevated border-line text-ink placeholder:text-ink-muted transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-gold focus:border-gold ${
          error ? "border-semantic-danger" : ""
        } ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-semantic-danger">{error}</p>}
    </div>
  );
}
