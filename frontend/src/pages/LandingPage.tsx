import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Lock,
  Menu,
  Moon,
  PiggyBank,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { FrostedActionDock } from "../components/hero/FrostedActionDock";
import { HeadingReveal } from "../components/motion/HeadingReveal";
import { Reveal } from "../components/motion/Reveal";
import { StaggerGrid, StaggerItem } from "../components/motion/StaggerGrid";
import type { HeroPointerState } from "../components/three/ShieldVaultCanvas";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const ShieldVaultCanvas = lazy(() => import("../components/three/ShieldVaultCanvas"));

const FEATURES = [
  {
    icon: ShieldAlert,
    tag: "ML Pipeline",
    title: "ML Fraud Intelligence",
    desc: "Score transfers and cash-outs using our preserved HistGradientBoostingClassifier pipeline with 6 engineered balance signals.",
  },
  {
    icon: PiggyBank,
    tag: "Ledger & Budgets",
    title: "Personal Finance & Budgets",
    desc: "Track accounts, income, expenses, and monthly category budgets in INR with automated overspend alerts and CSV import/export.",
  },
  {
    icon: BarChart3,
    tag: "Telemetry",
    title: "Multi-Granularity Analytics",
    desc: "Inspect daily, weekly, monthly, and yearly cash flow, category distribution, and financial health indicators.",
  },
  {
    icon: Lock,
    tag: "Zero-Trust",
    title: "Security-First Architecture",
    desc: "Argon2id password hashing, rotating HttpOnly refresh tokens, strict user isolation, and immutable fraud audit logs.",
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const heroRef = useRef<HTMLElement | null>(null);
  const orbStageRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HeroPointerState>({ x: 0, y: 0, active: false });
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 16);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return;
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerRef.current.active = true;
  };

  const handleHeroPointerLeave = () => {
    pointerRef.current.active = false;
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      {/* Borderless Floating Top Navigation */}
      <header
        className={`fixed top-0 inset-x-0 z-40 transition-colors duration-300 ${
          isScrolled
            ? "bg-[#F2F4F3]/80 dark:bg-[#12181F]/80 backdrop-blur-md"
            : "bg-transparent"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 md:gap-3 lg:gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-btn"
          >
            <div className="h-8 w-8 rounded-btn bg-gold/15 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-gold" />
            </div>
            <span className="font-display font-semibold text-base sm:text-lg tracking-tight whitespace-nowrap text-ink">
              ShieldLedger
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center md:gap-3.5 lg:gap-8 text-[11px] lg:text-xs font-medium tracking-wider uppercase text-ink"
          >
            <a
              href="#capabilities"
              className="whitespace-nowrap hover:text-gold focus-visible:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm px-1 py-0.5 transition-colors"
            >
              Capabilities
            </a>
            <Link
              to={user ? "/fraud" : "/login"}
              className="whitespace-nowrap hover:text-gold focus-visible:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm px-1 py-0.5 transition-colors"
            >
              Fraud Engine
            </Link>
            <Link
              to={user ? "/analytics" : "/login"}
              className="whitespace-nowrap hover:text-gold focus-visible:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm px-1 py-0.5 transition-colors"
            >
              Analytics
            </Link>
            <a
              href="#transparency"
              className="whitespace-nowrap hover:text-gold focus-visible:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-sm px-1 py-0.5 transition-colors"
            >
              Transparency
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-2 flex items-center justify-center rounded-btn text-ink hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold transition-colors"
              aria-label="Toggle color theme"
            >
              {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <Link
              to={user ? "/dashboard" : "/register"}
              className="hidden sm:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-btn"
            >
              <Button
                size="sm"
                className="!bg-[#0C5459] !text-white hover:!bg-[#1E6B3D] dark:hover:!bg-[#1E6B3D]"
              >
                {user ? "Dashboard" : "Get Started"}
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden min-h-[44px] min-w-[44px] p-2 flex items-center justify-center rounded-btn text-ink hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold transition-colors"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Minimal Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile"
            className="md:hidden bg-matte/95 backdrop-blur-md border-b border-line px-4 py-3 flex flex-col gap-1 text-xs font-medium tracking-wider uppercase text-ink"
          >
            <a
              href="#capabilities"
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] flex items-center hover:text-gold focus-visible:text-gold focus-visible:outline-none transition-colors"
            >
              Capabilities
            </a>
            <Link
              to={user ? "/fraud" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] flex items-center hover:text-gold focus-visible:text-gold focus-visible:outline-none transition-colors"
            >
              Fraud Engine
            </Link>
            <Link
              to={user ? "/analytics" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] flex items-center hover:text-gold focus-visible:text-gold focus-visible:outline-none transition-colors"
            >
              Analytics
            </Link>
            <a
              href="#transparency"
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] flex items-center hover:text-gold focus-visible:text-gold focus-visible:outline-none transition-colors"
            >
              Transparency
            </a>
            <Link
              to={user ? "/dashboard" : "/register"}
              onClick={() => setMobileMenuOpen(false)}
              className="sm:hidden mt-1"
            >
              <Button
                size="sm"
                className="w-full !bg-[#0C5459] !text-white hover:!bg-[#1E6B3D]"
              >
                {user ? "Dashboard" : "Get Started"}
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </nav>
        )}
      </header>

      {/* Asymmetrical Editorial Hero */}
      <section
        ref={heroRef}
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={handleHeroPointerLeave}
        className="relative md:min-h-dvh pt-16 flex flex-col justify-between overflow-hidden bg-canvas border-b border-line"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none graphite-spotlight"
        />

        {/* Full-hero transparent WebGL layer so scattered particles never clip against a stage box */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-0">
          <Suspense fallback={null}>
            <ShieldVaultCanvas
              pointerRef={pointerRef}
              stageRef={orbStageRef}
              orbOffset={[0, 0.04, 0]}
            />
          </Suspense>
        </div>

        {/* Dedicated Text Region + Separate Orb Stage Spacer (Zero Headline Overlap) */}
        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-8 py-10 md:py-6 grid md:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="md:col-span-7 min-w-0 space-y-6">
            <HeadingReveal
              lines={["Financial clarity", "backed by explainable", "fraud intelligence."]}
              className="font-display font-semibold text-ink leading-[1.08] tracking-[-0.03em] text-[clamp(1.85rem,4.4vw,3.85rem)]"
              highlightLastLine
            />

            <Reveal delay={0.1}>
              <p className="text-base sm:text-lg text-ink-secondary leading-relaxed max-w-lg">
                Manage your accounts, cash flow, and monthly INR budgets in one place—while
                screening high-risk transfers with deterministic balance checks and ML risk signals.
              </p>
            </Reveal>

            <Reveal delay={0.16}>
              <div className="pt-2 relative z-30">
                <FrostedActionDock isAuthenticated={Boolean(user)} />
              </div>
            </Reveal>
          </div>

          <div
            ref={orbStageRef}
            aria-hidden="true"
            className="md:col-span-5 min-w-0 relative h-80 sm:h-96 md:h-[420px] lg:h-[480px] pointer-events-none"
          />
        </div>

        {/* Bottom Hero Section Indicators */}
        <div className="relative z-20 max-w-7xl mx-auto w-full px-4 sm:px-8 pb-8 sm:pb-10 pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4 sm:gap-6 items-baseline">
            <div>
              <p className="text-[10px] tracking-[0.2em] text-gold font-medium">
                01 // ENGINE
              </p>
              <p className="text-[11px] tracking-[0.12em] text-ink-secondary font-medium mt-1">
                AI-POWERED FINANCIAL INTELLIGENCE
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-[0.2em] text-gold font-medium">
                02 // ML PIPELINE
              </p>
              <p className="text-[11px] tracking-[0.12em] text-ink-secondary font-medium mt-1">
                TRANSACTION RISK ANALYSIS
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-[0.2em] text-gold font-medium">
                03 // ANALYTICS
              </p>
              <p className="text-[11px] tracking-[0.12em] text-ink-secondary font-medium mt-1">
                REAL-TIME FINANCIAL INSIGHTS
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-[0.2em] text-gold font-medium">
                04 // INR LEDGER
              </p>
              <p className="text-[11px] tracking-[0.12em] text-ink-secondary font-medium mt-1">
                SMART SPENDING VISIBILITY
              </p>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 pt-12 pb-16 space-y-12">
        <section id="capabilities" className="space-y-6">
          <Reveal>
            <div className="space-y-2">
              <h2 className="type-section-title text-ink">
                Engineered for precision and restraint
              </h2>
            </div>
          </Reveal>
          <StaggerGrid className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATURES.map(({ icon: Icon, tag, title, desc }) => (
              <StaggerItem key={title}>
                <Card surface="matte" className="h-full hover:border-gold/50">
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-btn bg-elevated border border-line flex items-center justify-center text-gold">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                        {tag}
                      </span>
                    </div>
                    <h3 className="type-card-title text-ink">{title}</h3>
                    <p className="text-sm text-ink-secondary leading-relaxed">{desc}</p>
                  </CardContent>
                </Card>
              </StaggerItem>
            ))}
          </StaggerGrid>
        </section>

        <Reveal>
          <section id="transparency" className="surface-glass px-6 py-4 text-xs text-ink-secondary">
            <strong className="text-ink">Model Transparency Notice:</strong> Fraud risk
            probabilities are generated by a HistGradientBoostingClassifier trained on synthetic
            PaySim-style transaction data. Risk scores are probabilistic decision-support
            indicators—not proof of fraud—and require analyst review before taking action.
          </section>
        </Reveal>
      </main>
    </div>
  );
}
