/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"General Sans"', '"Geist"', "system-ui", "sans-serif"],
        sans: ['"Geist"', "system-ui", "-apple-system", "sans-serif"],
      },
      colors: {
        canvas: "var(--bg)",
        "canvas-secondary": "var(--bg-secondary)",
        matte: "var(--surface-matte)",
        elevated: "var(--surface-elevated)",
        hover: "var(--surface-hover)",
        ink: "var(--text-primary)",
        "ink-secondary": "var(--text-secondary)",
        "ink-muted": "var(--text-muted)",
        gold: "rgb(var(--gold-rgb) / <alpha-value>)",
        "gold-highlight": "rgb(var(--gold-highlight-rgb) / <alpha-value>)",
        line: "var(--border)",
        semantic: {
          success: "rgb(var(--success-rgb) / <alpha-value>)",
          warning: "rgb(var(--warning-rgb) / <alpha-value>)",
          danger: "rgb(var(--danger-rgb) / <alpha-value>)",
          info: "rgb(var(--info-rgb) / <alpha-value>)",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        lg: "var(--radius-lg)",
        btn: "var(--radius-btn)",
      },
    },
  },
  plugins: [],
};
