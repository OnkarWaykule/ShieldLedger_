import React, { lazy, memo, Suspense, useRef } from "react";
import { Reveal } from "../motion/Reveal";
import type { HeroPointerState } from "../three/ShieldVaultCanvas";

const ShieldVaultCanvas = lazy(() => import("../three/ShieldVaultCanvas"));
const AUTH_ORB_OFFSET: [number, number, number] = [0, 0, 0];

const AuthParticleBackdrop = memo(function AuthParticleBackdrop({
  pointerRef,
  stageRef,
}: {
  pointerRef: React.MutableRefObject<HeroPointerState>;
  stageRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-0">
      <Suspense fallback={null}>
        <ShieldVaultCanvas
          pointerRef={pointerRef}
          stageRef={stageRef}
          showCoreAndRings={false}
          playIntroAnimation={false}
          shape="rectangle"
          orbOffset={AUTH_ORB_OFFSET}
        />
      </Suspense>
    </div>
  );
});

interface AuthPageLayoutProps {
  children: React.ReactNode;
}

/**
 * Shared authentication page shell centering the form inside a broad
 * rectangular particle perimeter.
 */
export function AuthPageLayout({ children }: AuthPageLayoutProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HeroPointerState>({ x: 0, y: 0, active: false });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerRef.current.active = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative min-h-dvh overflow-hidden graphite-spotlight flex items-center justify-center px-4 sm:px-8 py-8 sm:py-12"
    >
      <AuthParticleBackdrop pointerRef={pointerRef} stageRef={stageRef} />

      <div ref={stageRef} className="relative z-10 w-full max-w-md">
        <Reveal className="w-full">{children}</Reveal>
      </div>
    </div>
  );
}
