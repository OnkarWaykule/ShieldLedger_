import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/transactions", label: "Transactions", icon: Receipt },
  { to: "/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/fraud", label: "Fraud Intelligence", icon: ShieldAlert },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/security", label: "Security Center", icon: Activity },
  { to: "/learn", label: "Learning & Media", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const handleLogout = async () => {
    setDrawerOpen(false);
    await logout();
    navigate("/login");
  };

  const navContent = (
    <>
      <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-btn text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                isActive
                  ? "bg-elevated text-gold border border-gold/30"
                  : "text-ink-secondary hover:bg-hover hover:text-ink"
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-line space-y-2">
        <div className="px-3 py-1.5 text-xs text-ink-muted truncate">{user?.email}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 min-h-[44px] lg:min-h-0 flex items-center justify-center gap-2 px-3 py-2 rounded-btn text-xs font-medium border border-line bg-elevated hover:bg-hover text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            aria-label="Toggle color theme"
          >
            {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{theme === "light" ? "Dark" : "Light"}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex-1 min-h-[44px] lg:min-h-0 flex items-center justify-center gap-2 px-3 py-2 rounded-btn text-xs font-medium text-semantic-danger border border-line bg-elevated hover:bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-semantic-danger"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-canvas text-ink">
      {/* Mobile & Tablet Top Bar (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 border-b border-line bg-canvas-secondary/95 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-btn bg-gold/15 border border-gold/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-gold" />
          </div>
          <span className="font-display font-semibold text-base tracking-tight truncate">
            ShieldLedger
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-btn text-ink hover:bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            aria-label="Toggle color theme"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-btn text-ink hover:bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            aria-label="Toggle workspace menu"
            aria-expanded={drawerOpen}
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-canvas-secondary border-r border-line flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-line">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-btn bg-gold/15 border border-gold/40 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-gold" />
                </div>
                <span className="font-display font-semibold text-base tracking-tight">
                  ShieldLedger
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-btn text-ink hover:bg-hover"
                aria-label="Close workspace menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-line bg-canvas-secondary flex-col sticky top-0 h-dvh">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-line shrink-0">
          <div className="h-8 w-8 rounded-btn bg-gold/15 border border-gold/40 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-gold" />
          </div>
          <span className="font-display font-semibold text-lg tracking-tight">ShieldLedger</span>
        </div>
        {navContent}
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto graphite-spotlight">
        <Outlet />
      </main>
    </div>
  );
}
