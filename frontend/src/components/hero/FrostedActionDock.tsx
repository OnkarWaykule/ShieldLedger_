import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "../ui/Button";

interface FrostedActionDockProps {
  isAuthenticated: boolean;
}

/** Single restrained frosted-glass action dock for the landing hero. */
export function FrostedActionDock({ isAuthenticated }: FrostedActionDockProps) {
  return (
    <div className="inline-flex flex-wrap items-center justify-center gap-2 sm:gap-3 surface-glass px-3 py-2.5 shadow-xl">
      <Link to={isAuthenticated ? "/dashboard" : "/register"}>
        <Button size="md">
          {isAuthenticated ? "Open Dashboard" : "Create Free Account"}
          <ArrowRight className="w-4 h-4" />
        </Button>
      </Link>
      <Link to="/login">
        <Button variant="secondary" size="md">
          Sign In
        </Button>
      </Link>
      <a
        href="#capabilities"
        className="px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-gold transition-colors"
      >
        Capabilities
      </a>
    </div>
  );
}
