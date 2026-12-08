import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import { useTheme } from "../../context/ThemeContext";
import type { ThemeMode } from "../../types/api";

const DESKTOP_PARTICLES = 4800;
const TABLET_PARTICLES = 2800;
const MOBILE_PARTICLES = 1500;
const SMALL_MOBILE_PARTICLES = 1100;
const ORB_RADIUS = 1.32;
const INFLUENCE_RADIUS = 2.1;
const SPRING_STRENGTH = 2.25;
const DAMPING = 0.93;
const MAX_SCATTER_DISTANCE = 3.25;
const INTRO_DURATION_SECONDS = 2.0;

export interface HeroPointerState {
  x: number;
  y: number;
  active: boolean;
}

interface OrbSceneProps {
  theme: ThemeMode;
  particleCount: number;
  orbOffset: [number, number, number];
  orbScale: number;
  reducedMotion: boolean;
  showCoreAndRings: boolean;
  playIntroAnimation: boolean;
  shape: "sphere" | "rectangle";
  rectHalfSize: [number, number];
  pointerRef: React.MutableRefObject<HeroPointerState>;
  scrollProgressRef: React.MutableRefObject<number>;
  scrollVelocityRef: React.MutableRefObject<number>;
}

function createCoreHaloTexture(isDark: boolean): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.48,
  );
  if (isDark) {
    grad.addColorStop(0, "rgba(187, 216, 242, 0.5)");
    grad.addColorStop(0.32, "rgba(12, 84, 89, 0.28)");
    grad.addColorStop(0.68, "rgba(12, 84, 89, 0.1)");
    grad.addColorStop(1, "rgba(18, 24, 31, 0)");
  } else {
    // Deeper teal/slate aura against #F2F4F3 Paper
    grad.addColorStop(0, "rgba(12, 84, 89, 0.34)");
    grad.addColorStop(0.36, "rgba(67, 84, 90, 0.16)");
    grad.addColorStop(0.7, "rgba(18, 24, 31, 0.05)");
    grad.addColorStop(1, "rgba(242, 244, 243, 0)");
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createGroundShadowTexture(isDark: boolean, isContact = false): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * (isContact ? 0.04 : 0.08),
    size / 2,
    size / 2,
    size * 0.48,
  );
  if (isDark) {
    // Subtle cool-toned elliptical shadow visible against #12181F Slate
    grad.addColorStop(0, isContact ? "rgba(187, 216, 242, 0.18)" : "rgba(170, 183, 188, 0.12)");
    grad.addColorStop(0.45, isContact ? "rgba(120, 150, 165, 0.075)" : "rgba(100, 125, 140, 0.055)");
    grad.addColorStop(0.8, isContact ? "rgba(70, 95, 110, 0.02)" : "rgba(60, 85, 100, 0.015)");
    grad.addColorStop(1, "rgba(60, 85, 100, 0)");
  } else {
    // Subtle neutral blue-grey shadow against #F2F4F3 Paper
    grad.addColorStop(0, isContact ? "rgba(42, 56, 62, 0.44)" : "rgba(67, 84, 90, 0.24)");
    grad.addColorStop(0.5, isContact ? "rgba(56, 72, 78, 0.18)" : "rgba(67, 84, 90, 0.09)");
    grad.addColorStop(1, "rgba(67, 84, 90, 0)");
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function fillThemeParticleColors(target: Float32Array, particleCount: number, isDark: boolean) {
  const c1 = new THREE.Color(isDark ? "#0C5459" : "#0C5459"); // teal
  const c2 = new THREE.Color(isDark ? "#BBD8F2" : "#43545A"); // sky highlight / slate-grey
  const c3 = new THREE.Color(isDark ? "#5E7B85" : "#12181F"); // cool blue-grey / slate
  const cSky = new THREE.Color("#BBD8F2");
  const tmp = new THREE.Color();

  for (let i = 0; i < particleCount; i++) {
    const mod = i % 10;
    if (mod < 5) tmp.copy(c1);
    else if (mod < 8) tmp.copy(c2);
    else if (!isDark && mod === 9) tmp.copy(cSky);
    else tmp.copy(c3);

    const idx = i * 3;
    target[idx] = tmp.r;
    target[idx + 1] = tmp.g;
    target[idx + 2] = tmp.b;
  }
}

const ParticleOrbScene = memo(function ParticleOrbScene({
  theme,
  particleCount,
  orbOffset,
  orbScale,
  reducedMotion,
  showCoreAndRings,
  playIntroAnimation,
  shape,
  rectHalfSize,
  pointerRef,
  scrollProgressRef,
  scrollVelocityRef,
}: OrbSceneProps) {
  const isDark = theme === "dark";
  const groupRef = useRef<THREE.Group | null>(null);
  const pointsRef = useRef<THREE.Points | null>(null);
  const innerCoreMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const glassShellMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const haloSpriteMatRef = useRef<THREE.SpriteMaterial | null>(null);
  const nodeLineMatRef = useRef<THREE.LineBasicMaterial | null>(null);
  const ring1MatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ring2MatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const sweepLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ring1Ref = useRef<THREE.Mesh | null>(null);
  const ring2Ref = useRef<THREE.Mesh | null>(null);
  const { camera, gl } = useThree();

  const prevPointerWorldRef = useRef(new THREE.Vector3());
  const pointerWorldRef = useRef(new THREE.Vector3(999, 999, 0));
  const pointerDirLocalRef = useRef(new THREE.Vector3());
  const pointerNdcVec = useRef(new THREE.Vector2());
  const raycasterRef = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0));
  const clickPulseRef = useRef<{
    origin: THREE.Vector3;
    age: number;
    strength: number;
    active: boolean;
  }>({
    origin: new THREE.Vector3(0, 0, 0),
    age: 0,
    strength: 0,
    active: false,
  });
  const scrollSmoothVelRef = useRef(0);
  const glowBoostRef = useRef(0);
  const introElapsedRef = useRef(0);
  const introCompletedRef = useRef(reducedMotion || !playIntroAnimation);

  const darkHaloTex = useMemo(() => createCoreHaloTexture(true), []);
  const lightHaloTex = useMemo(() => createCoreHaloTexture(false), []);
  const darkShadowTex = useMemo(() => createGroundShadowTexture(true, false), []);
  const lightShadowTex = useMemo(() => createGroundShadowTexture(false, false), []);
  const darkContactTex = useMemo(() => createGroundShadowTexture(true, true), []);
  const lightContactTex = useMemo(() => createGroundShadowTexture(false, true), []);

  useEffect(() => {
    return () => {
      darkHaloTex?.dispose();
      lightHaloTex?.dispose();
      darkShadowTex?.dispose();
      lightShadowTex?.dispose();
      darkContactTex?.dispose();
      lightContactTex?.dispose();
    };
  }, [darkHaloTex, lightHaloTex, darkShadowTex, lightShadowTex, darkContactTex, lightContactTex]);

  const rectW = rectHalfSize[0];
  const rectH = rectHalfSize[1];

  // Geometry & simulation buffers are created once per particleCount/shape/frame size — never rebuilt on typing or theme switch
  const { originalPositions, introPositions, currentPositions, velocities, colors, nodeLineGeo } =
    useMemo(() => {
      const orig = new Float32Array(particleCount * 3);
      const intro = new Float32Array(particleCount * 3);
      const curr = new Float32Array(particleCount * 3);
      const vel = new Float32Array(particleCount * 3);
      const col = new Float32Array(particleCount * 3);

      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      const anchorNodes: THREE.Vector3[] = [];

      const hash = (seed: number) => {
        const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
        return s - Math.floor(s);
      };

      const cornerR = Math.min(0.28, rectW * 0.25, rectH * 0.25);
      const straightW = Math.max(0.01, (rectW - cornerR) * 2);
      const straightH = Math.max(0.01, (rectH - cornerR) * 2);
      const arcLen = (Math.PI / 2) * cornerR;
      const totalPerimeter = 2 * straightW + 2 * straightH + 4 * arcLen;

      for (let i = 0; i < particleCount; i++) {
        let x = 0;
        let py = 0;
        let z = 0;

        if (shape === "rectangle") {
          const s = ((i + 0.5) / particleCount) * totalPerimeter;
          const jitter = (hash(i * 5 + 1) - 0.5) * 0.14;
          const zDepth = (hash(i * 5 + 2) - 0.5) * 0.34;
          let rem = s;

          if (rem < straightW) {
            // Top edge (left -> right)
            x = -(rectW - cornerR) + rem;
            py = rectH + jitter;
          } else if ((rem -= straightW) < arcLen) {
            // Top-right corner
            const a = Math.PI / 2 - (rem / arcLen) * (Math.PI / 2);
            const r = cornerR + jitter;
            x = rectW - cornerR + Math.cos(a) * r;
            py = rectH - cornerR + Math.sin(a) * r;
          } else if ((rem -= arcLen) < straightH) {
            // Right edge (top -> bottom)
            x = rectW + jitter;
            py = rectH - cornerR - rem;
          } else if ((rem -= straightH) < arcLen) {
            // Bottom-right corner
            const a = -(rem / arcLen) * (Math.PI / 2);
            const r = cornerR + jitter;
            x = rectW - cornerR + Math.cos(a) * r;
            py = -(rectH - cornerR) + Math.sin(a) * r;
          } else if ((rem -= arcLen) < straightW) {
            // Bottom edge (right -> left)
            x = rectW - cornerR - rem;
            py = -rectH + jitter;
          } else if ((rem -= straightW) < arcLen) {
            // Bottom-left corner
            const a = -Math.PI / 2 - (rem / arcLen) * (Math.PI / 2);
            const r = cornerR + jitter;
            x = -(rectW - cornerR) + Math.cos(a) * r;
            py = -(rectH - cornerR) + Math.sin(a) * r;
          } else if ((rem -= arcLen) < straightH) {
            // Left edge (bottom -> top)
            x = -rectW + jitter;
            py = -(rectH - cornerR) + rem;
          } else {
            // Top-left corner
            rem -= straightH;
            const a = Math.PI - (rem / arcLen) * (Math.PI / 2);
            const r = cornerR + jitter;
            x = -(rectW - cornerR) + Math.cos(a) * r;
            py = rectH - cornerR + Math.sin(a) * r;
          }
          z = zDepth;
        } else {
          const t = (i + 0.5) / particleCount;
          const y = 1 - 2 * t;
          const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
          const theta = goldenAngle * i;

          const shellOffset = ORB_RADIUS + ((i % 7) - 3) * 0.015;
          x = Math.cos(theta) * rSlice * shellOffset;
          py = y * shellOffset;
          z = Math.sin(theta) * rSlice * shellOffset;

          if (i % 105 === 0 && anchorNodes.length < 36) {
            anchorNodes.push(new THREE.Vector3(x * 0.88, py * 0.88, z * 0.88));
          }
        }

        const idx = i * 3;
        orig[idx] = x;
        orig[idx + 1] = py;
        orig[idx + 2] = z;

        // Temporary hero-wide dispersed buffer (originalPositions remains immutable)
        const ix = -6.8 + hash(i * 3 + 1) * 9.4;
        const iy = -2.4 + hash(i * 3 + 2) * 4.8;
        const iz = -1.8 + hash(i * 3 + 3) * 3.6;
        intro[idx] = ix;
        intro[idx + 1] = iy;
        intro[idx + 2] = iz;

        curr[idx] = reducedMotion || !playIntroAnimation ? x : ix;
        curr[idx + 1] = reducedMotion || !playIntroAnimation ? py : iy;
        curr[idx + 2] = reducedMotion || !playIntroAnimation ? z : iz;
      }

      fillThemeParticleColors(col, particleCount, isDark);

      const lineVerts: number[] = [];
      for (let a = 0; a < anchorNodes.length; a++) {
        for (let b = a + 1; b < anchorNodes.length; b++) {
          if (anchorNodes[a].distanceTo(anchorNodes[b]) < 1.15) {
            lineVerts.push(
              anchorNodes[a].x,
              anchorNodes[a].y,
              anchorNodes[a].z,
              anchorNodes[b].x,
              anchorNodes[b].y,
              anchorNodes[b].z,
            );
          }
        }
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(lineVerts, 3));

      return {
        originalPositions: orig,
        introPositions: intro,
        currentPositions: curr,
        velocities: vel,
        colors: col,
        nodeLineGeo: lineGeo,
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [particleCount, shape, rectW, rectH]);

  const positionArgs = useMemo(
    () => [currentPositions, 3] as [Float32Array, number],
    [currentPositions],
  );
  const colorArgs = useMemo(() => [colors, 3] as [Float32Array, number], [colors]);

  useEffect(() => {
    return () => {
      nodeLineGeo.dispose();
    };
  }, [nodeLineGeo]);

  useEffect(() => {
    if (reducedMotion) return;

    const onGlobalPointerDown = (e: PointerEvent) => {
      const group = groupRef.current;
      const canvasEl = gl.domElement;
      if (!group || !canvasEl) return;

      const rect = canvasEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      pointerNdcVec.current.set(ndcX, ndcY);
      raycasterRef.current.setFromCamera(pointerNdcVec.current, camera);
      const hit = new THREE.Vector3();

      if (raycasterRef.current.ray.intersectPlane(planeRef.current, hit)) {
        const localHit = hit.clone();
        group.worldToLocal(localHit);
        const distFromCenter = localHit.length();
        const isNearOrb = distFromCenter < ORB_RADIUS * 2.4;

        clickPulseRef.current.origin.copy(
          isNearOrb ? localHit : localHit.normalize().multiplyScalar(ORB_RADIUS * 0.45),
        );
        clickPulseRef.current.strength = isNearOrb ? 0.95 : 0.55;
        clickPulseRef.current.age = 0;
        clickPulseRef.current.active = true;
      }
    };

    window.addEventListener("pointerdown", onGlobalPointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onGlobalPointerDown);
      clickPulseRef.current.active = false;
    };
  }, [camera, gl, reducedMotion]);

  // Smoothly update vertex colors and material properties in-place on theme switch
  useEffect(() => {
    const points = pointsRef.current;
    if (points) {
      const colorAttr = points.geometry.getAttribute("color") as THREE.BufferAttribute;
      if (colorAttr) {
        fillThemeParticleColors(colorAttr.array as Float32Array, particleCount, isDark);
        colorAttr.needsUpdate = true;
      }
    }

    if (innerCoreMatRef.current) {
      innerCoreMatRef.current.color.set(isDark ? "#F2F4F3" : "#F2F4F3");
      innerCoreMatRef.current.emissive.set(isDark ? "#BBD8F2" : "#0C5459");
      innerCoreMatRef.current.needsUpdate = true;
    }

    if (glassShellMatRef.current) {
      glassShellMatRef.current.color.set(isDark ? "#0C5459" : "#12181F");
      glassShellMatRef.current.opacity = isDark ? 0.24 : 0.34;
      glassShellMatRef.current.metalness = isDark ? 0.18 : 0.52;
      glassShellMatRef.current.roughness = isDark ? 0.14 : 0.18;
      glassShellMatRef.current.needsUpdate = true;
    }

    if (haloSpriteMatRef.current) {
      haloSpriteMatRef.current.map = isDark ? darkHaloTex : lightHaloTex;
      haloSpriteMatRef.current.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
      haloSpriteMatRef.current.needsUpdate = true;
    }

    if (nodeLineMatRef.current) {
      nodeLineMatRef.current.color.set(isDark ? "#BBD8F2" : "#0C5459");
      nodeLineMatRef.current.opacity = isDark ? 0.18 : 0.26;
      nodeLineMatRef.current.needsUpdate = true;
    }

    if (ring1MatRef.current) {
      ring1MatRef.current.color.set(isDark ? "#BBD8F2" : "#0C5459");
      ring1MatRef.current.emissive.set(isDark ? "#0C5459" : "#12181F");
      ring1MatRef.current.opacity = isDark ? 0.52 : 0.65;
      ring1MatRef.current.needsUpdate = true;
    }

    if (ring2MatRef.current) {
      ring2MatRef.current.color.set(isDark ? "#5E7B85" : "#43545A");
      ring2MatRef.current.opacity = isDark ? 0.28 : 0.44;
      ring2MatRef.current.needsUpdate = true;
    }
  }, [isDark, particleCount, darkHaloTex, lightHaloTex]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const group = groupRef.current;
    const points = pointsRef.current;
    if (!group || !points) return;
    if (reducedMotion) return;

    const time = state.clock.elapsedTime;

    group.position.y = orbOffset[1] + Math.sin(time * 0.55) * (shape === "rectangle" ? 0.025 : 0.055);
    if (shape === "rectangle") {
      group.rotation.y = Math.sin(time * 0.35) * 0.015;
      group.rotation.x = THREE.MathUtils.lerp(
        group.rotation.x,
        Math.sin(time * 0.35) * 0.012,
        dt * 2.5,
      );
    } else {
      group.rotation.y += dt * 0.065;
      group.rotation.x = THREE.MathUtils.lerp(
        group.rotation.x,
        Math.sin(time * 0.35) * 0.04 + scrollProgressRef.current * 0.16,
        dt * 2.5,
      );
    }

    if (sweepLightRef.current) {
      const cycle = (time * 0.11) % 1;
      const angle = (cycle - 0.5) * Math.PI * 1.4;
      sweepLightRef.current.position.set(Math.sin(angle) * 4.5, 2.2, Math.cos(angle) * 3.5);
      sweepLightRef.current.intensity = (isDark ? 0.55 : 0.45) + Math.sin(cycle * Math.PI) * 0.6;
    }

    let cursorSpeed = 0;
    let cursorNearOrb = false;
    const localCursor = new THREE.Vector3(999, 999, 999);
    const localDir = pointerDirLocalRef.current;
    localDir.set(0, 0, 0);

    if (pointerRef.current.active) {
      pointerNdcVec.current.set(pointerRef.current.x, pointerRef.current.y);
      raycasterRef.current.setFromCamera(pointerNdcVec.current, camera);
      const hit = new THREE.Vector3();
      if (raycasterRef.current.ray.intersectPlane(planeRef.current, hit)) {
        prevPointerWorldRef.current.copy(pointerWorldRef.current);
        pointerWorldRef.current.copy(hit);
        const worldDeltaX = pointerWorldRef.current.x - prevPointerWorldRef.current.x;
        const worldDeltaY = pointerWorldRef.current.y - prevPointerWorldRef.current.y;
        const deltaLen = Math.hypot(worldDeltaX, worldDeltaY);
        cursorSpeed = Math.min(deltaLen / Math.max(dt, 0.008), 16);
        if (deltaLen > 0.0005 && deltaLen < 2.5) {
          localDir.set(worldDeltaX / deltaLen, worldDeltaY / deltaLen, 0);
        }
        localCursor.copy(hit);
        group.worldToLocal(localCursor);
        cursorNearOrb = localCursor.length() < ORB_RADIUS * 1.5;
      }
    }

    const targetBoost = cursorNearOrb ? 0.14 : 0.0;
    glowBoostRef.current = THREE.MathUtils.lerp(glowBoostRef.current, targetBoost, dt * 4);
    const pulse = Math.sin(time * 1.1) * 0.04;

    if (innerCoreMatRef.current) {
      const baseEmissive = isDark ? 0.78 : 0.62;
      innerCoreMatRef.current.emissiveIntensity = baseEmissive + pulse + glowBoostRef.current;
    }
    if (haloSpriteMatRef.current) {
      const baseHalo = isDark ? 0.45 : 0.52;
      haloSpriteMatRef.current.opacity = baseHalo + pulse * 0.35 + glowBoostRef.current * 0.6;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * (0.05 + (cursorNearOrb ? 0.08 : 0));
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * (0.04 + (cursorNearOrb ? 0.06 : 0));
    }

    const posAttr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;

    // Introductory animation: interpolate from temporary hero-wide buffer to immutable originalPositions
    if (!introCompletedRef.current) {
      introElapsedRef.current += dt;
      const rawProgress = Math.min(introElapsedRef.current / INTRO_DURATION_SECONDS, 1);

      for (let i = 0; i < particleCount; i++) {
        const idx = i * 3;
        const delay = ((i * 0.6180339887) % 1) * 0.32;
        const localT = Math.min(Math.max((rawProgress - delay) / (1 - 0.32), 0), 1);
        const eased = 1 - Math.pow(1 - localT, 3);

        posArr[idx] = introPositions[idx] + (originalPositions[idx] - introPositions[idx]) * eased;
        posArr[idx + 1] =
          introPositions[idx + 1] + (originalPositions[idx + 1] - introPositions[idx + 1]) * eased;
        posArr[idx + 2] =
          introPositions[idx + 2] + (originalPositions[idx + 2] - introPositions[idx + 2]) * eased;
      }

      if (rawProgress >= 1) {
        posArr.set(originalPositions);
        velocities.fill(0);
        introCompletedRef.current = true;
      }

      posAttr.needsUpdate = true;
      return;
    }

    const radiusSq = INFLUENCE_RADIUS * INFLUENCE_RADIUS;
    const maxScatterSq = MAX_SCATTER_DISTANCE * MAX_SCATTER_DISTANCE;
    const frameDamping = Math.pow(DAMPING, dt * 60);
    const dirCarryBase = Math.min(cursorSpeed, 12) * 0.24 * dt;

    // Smoothly settle scroll velocity with strong damping (~200-300ms after scrolling stops)
    scrollSmoothVelRef.current = THREE.MathUtils.lerp(
      scrollSmoothVelRef.current,
      scrollVelocityRef.current,
      Math.min(1, dt * 16),
    );
    scrollVelocityRef.current *= Math.pow(0.72, dt * 60);
    const scrollVel = Math.abs(scrollSmoothVelRef.current) > 0.005 ? scrollSmoothVelRef.current : 0;

    // Advance active global click ripple wave
    const pulseState = clickPulseRef.current;
    let pulseWaveRadius = 0;
    let pulseEnvelope = 0;
    if (pulseState.active) {
      pulseState.age += dt;
      pulseWaveRadius = pulseState.age * 7.5;
      pulseEnvelope = Math.exp(-pulseState.age * 5.2) * pulseState.strength;
      if (pulseState.age > 0.75) {
        pulseState.active = false;
      }
    }

    for (let i = 0; i < particleCount; i++) {
      const idx = i * 3;
      const ox = originalPositions[idx];
      const oy = originalPositions[idx + 1];
      const oz = originalPositions[idx + 2];

      let cx = posArr[idx];
      let cy = posArr[idx + 1];
      let cz = posArr[idx + 2];

      let vx = velocities[idx];
      let vy = velocities[idx + 1];
      let vz = velocities[idx + 2];

      vx += (ox - cx) * SPRING_STRENGTH * dt;
      vy += (oy - cy) * SPRING_STRENGTH * dt;
      vz += (oz - cz) * SPRING_STRENGTH * dt;

      if (pointerRef.current.active) {
        const dx = cx - localCursor.x;
        const dy = cy - localCursor.y;
        const dz = cz - localCursor.z;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < radiusSq && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / INFLUENCE_RADIUS;
          const force = falloff * (8.6 + cursorSpeed * 1.3) * dt;
          const invDist = 1 / dist;

          // Radial repulsion + restrained orbital swirl
          vx += dx * invDist * force - dz * invDist * force * 0.38;
          vy += dy * invDist * force;
          vz += dz * invDist * force + dx * invDist * force * 0.38;

          // Cursor movement direction influence
          const dirCarry = falloff * dirCarryBase;
          vx += localDir.x * dirCarry;
          vy += localDir.y * dirCarry;

          // Organic per-particle turbulence
          const phase = i * 1.618 + time * 2.4;
          const turb = falloff * 1.65 * dt;
          vx += Math.sin(phase) * turb;
          vy += Math.cos(phase * 1.3) * turb;
          vz += Math.sin(phase * 0.7 + 1.1) * turb;
        }
      }

      // Global click bounce & soft ripple wave (composes cleanly with cursor forces)
      if (pulseState.active) {
        const rdx = cx - pulseState.origin.x;
        const rdy = cy - pulseState.origin.y;
        const rdz = cz - pulseState.origin.z;
        const rDist = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz) + 0.0001;
        const waveDiff = rDist - pulseWaveRadius;
        const wave = Math.exp(-(waveDiff * waveDiff) / 0.55);
        const variation = 0.85 + 0.3 * Math.sin(i * 1.73);
        const impulse = wave * pulseEnvelope * variation * 2.2 * dt;

        vx += (rdx / rDist) * impulse;
        vy += (rdy / rDist) * impulse;
        vz += (rdz / rDist) * impulse;
      }

      // Faint ambient scroll velocity drift with restrained depth variation
      if (scrollVel !== 0) {
        const depthFactor = 0.9 + 0.2 * ((oz + ORB_RADIUS) / (2 * ORB_RADIUS));
        vy += -scrollVel * 0.006 * depthFactor * dt * 60;
        vz += scrollVel * 0.002 * (oy / ORB_RADIUS) * dt * 60;
      }

      vx *= frameDamping;
      vy *= frameDamping;
      vz *= frameDamping;

      cx += vx * dt * 12;
      cy += vy * dt * 12;
      cz += vz * dt * 12;

      // Softly bound maximum scatter distance so particles disperse widely without shooting off-screen
      const sdx = cx - ox;
      const sdy = cy - oy;
      const sdz = cz - oz;
      const dispSq = sdx * sdx + sdy * sdy + sdz * sdz;
      if (dispSq > maxScatterSq) {
        const disp = Math.sqrt(dispSq);
        const clampRatio = MAX_SCATTER_DISTANCE / disp;
        cx = ox + sdx * clampRatio;
        cy = oy + sdy * clampRatio;
        cz = oz + sdz * clampRatio;
        vx *= 0.65;
        vy *= 0.65;
        vz *= 0.65;
      }

      posArr[idx] = cx;
      posArr[idx + 1] = cy;
      posArr[idx + 2] = cz;

      velocities[idx] = vx;
      velocities[idx + 1] = vy;
      velocities[idx + 2] = vz;
    }

    posAttr.needsUpdate = true;
  });

  const activeHaloTex = isDark ? darkHaloTex : lightHaloTex;
  const activeShadowTex = isDark ? darkShadowTex : lightShadowTex;
  const activeContactTex = isDark ? darkContactTex : lightContactTex;

  return (
    <>
      <ambientLight intensity={isDark ? 0.35 : 0.55} />
      <directionalLight
        position={[3.5, 4.5, 4]}
        intensity={isDark ? 1.65 : 1.5}
        color={isDark ? "#F2F4F3" : "#FFFFFF"}
      />
      <directionalLight
        position={[-4, -1.5, -3.5]}
        intensity={isDark ? 0.55 : 0.75}
        color="#0C5459"
      />
      <directionalLight
        ref={sweepLightRef}
        position={[2, 2, 3]}
        intensity={0.6}
        color={isDark ? "#BBD8F2" : "#1E6B3D"}
      />

      <group ref={groupRef} position={orbOffset} scale={orbScale}>
        {showCoreAndRings && activeHaloTex && (
          <sprite scale={[2.1, 2.1, 1]}>
            <spriteMaterial
              ref={haloSpriteMatRef}
              map={activeHaloTex}
              transparent
              opacity={isDark ? 0.45 : 0.52}
              blending={isDark ? THREE.AdditiveBlending : THREE.NormalBlending}
              depthWrite={false}
            />
          </sprite>
        )}

        {showCoreAndRings && (
          <>
            {/* Luminous central core */}
            <mesh>
              <sphereGeometry args={[0.42, 32, 32]} />
              <meshStandardMaterial
                ref={innerCoreMatRef}
                color="#F2F4F3"
                emissive={isDark ? "#BBD8F2" : "#0C5459"}
                emissiveIntensity={isDark ? 0.78 : 0.62}
                roughness={0.22}
                metalness={0.25}
              />
            </mesh>

            {/* Translucent 3D glass-like outer shell with defined metallic edge in light mode */}
            <mesh>
              <sphereGeometry args={[0.78, 40, 40]} />
              <meshPhysicalMaterial
                ref={glassShellMatRef}
                color={isDark ? "#0C5459" : "#12181F"}
                roughness={isDark ? 0.14 : 0.18}
                metalness={isDark ? 0.18 : 0.52}
                clearcoat={1.0}
                clearcoatRoughness={0.08}
                transparent
                opacity={isDark ? 0.24 : 0.34}
                depthWrite={false}
              />
            </mesh>

            <lineSegments geometry={nodeLineGeo}>
              <lineBasicMaterial
                ref={nodeLineMatRef}
                color={isDark ? "#BBD8F2" : "#0C5459"}
                transparent
                opacity={isDark ? 0.18 : 0.26}
              />
            </lineSegments>

            <mesh ref={ring1Ref} rotation={[Math.PI / 2.35, 0.28, 0]}>
              <torusGeometry args={[1.64, 0.011, 16, 100]} />
              <meshStandardMaterial
                ref={ring1MatRef}
                color={isDark ? "#BBD8F2" : "#0C5459"}
                emissive={isDark ? "#0C5459" : "#12181F"}
                emissiveIntensity={0.18}
                transparent
                opacity={isDark ? 0.52 : 0.65}
                metalness={0.9}
                roughness={0.2}
              />
            </mesh>
            <mesh ref={ring2Ref} rotation={[-Math.PI / 3.1, -0.36, 0]}>
              <torusGeometry args={[1.48, 0.008, 16, 100]} />
              <meshStandardMaterial
                ref={ring2MatRef}
                color={isDark ? "#5E7B85" : "#43545A"}
                transparent
                opacity={isDark ? 0.28 : 0.44}
                metalness={0.85}
                roughness={0.2}
              />
            </mesh>
          </>
        )}

        <points ref={pointsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={positionArgs} />
            <bufferAttribute attach="attributes-color" args={colorArgs} />
          </bufferGeometry>
          <pointsMaterial
            size={isDark ? 0.024 : 0.027}
            vertexColors
            transparent
            opacity={isDark ? 0.92 : 0.96}
            sizeAttenuation
            depthWrite={false}
          />
        </points>
      </group>

      {/* Directional grounded shadow + tighter contact shadow beneath the orb base */}
      {shape === "sphere" && activeShadowTex && (
        <mesh
          position={[orbOffset[0] - 0.16 * orbScale, orbOffset[1] - 1.56 * orbScale, orbOffset[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[3.15 * orbScale, 1.35 * orbScale]} />
          <meshBasicMaterial
            map={activeShadowTex}
            transparent
            opacity={isDark ? 0.9 : 0.92}
            depthWrite={false}
          />
        </mesh>
      )}
      {shape === "sphere" && activeContactTex && (
        <mesh
          position={[orbOffset[0] - 0.05 * orbScale, orbOffset[1] - 1.53 * orbScale, orbOffset[2] + 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[1.65 * orbScale, 0.72 * orbScale]} />
          <meshBasicMaterial
            map={activeContactTex}
            transparent
            opacity={isDark ? 0.9 : 0.96}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
});

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const DEFAULT_ORB_OFFSET: [number, number, number] = [0, 0.04, 0];

interface ShieldVaultCanvasProps {
  pointerRef: React.MutableRefObject<HeroPointerState>;
  orbOffset?: [number, number, number];
  scaleMultiplier?: number;
  stageRef?: React.RefObject<HTMLDivElement | null>;
  showCoreAndRings?: boolean;
  playIntroAnimation?: boolean;
  shape?: "sphere" | "rectangle";
}

function ShieldVaultCanvas({
  pointerRef,
  orbOffset = DEFAULT_ORB_OFFSET,
  scaleMultiplier = 1,
  stageRef,
  showCoreAndRings = true,
  playIntroAnimation = true,
  shape = "sphere",
}: ShieldVaultCanvasProps) {
  const { theme } = useTheme();
  const prefersReduced = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [viewportTier, setViewportTier] = useState<
    "smallMobile" | "mobile" | "tablet" | "desktop"
  >("desktop");
  const [stagePlacement, setStagePlacement] = useState<{
    offset: [number, number, number];
    scaleRatio: number;
    rectHalfSize: [number, number];
  }>({
    offset: orbOffset,
    scaleRatio: 1,
    rectHalfSize: [1.8, 1.4],
  });
  const scrollProgressRef = useRef(0);
  const scrollVelocityRef = useRef(0);

  const orbOffsetX = orbOffset[0];
  const orbOffsetY = orbOffset[1];
  const orbOffsetZ = orbOffset[2];

  useEffect(() => {
    const updateTier = () => {
      const w = window.innerWidth;
      if (w < 430) setViewportTier("smallMobile");
      else if (w < 768) setViewportTier("mobile");
      else if (w < 1024) setViewportTier("tablet");
      else setViewportTier("desktop");
    };
    updateTier();
    window.addEventListener("resize", updateTier);
    return () => window.removeEventListener("resize", updateTier);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const stage = stageRef?.current;
    if (!container || !stage) {
      setStagePlacement((prev) => ({
        ...prev,
        offset: [orbOffsetX, orbOffsetY, orbOffsetZ],
        scaleRatio: 1,
      }));
      return;
    }

    const updatePlacement = () => {
      const cRect = container.getBoundingClientRect();
      const sRect = stage.getBoundingClientRect();
      if (cRect.width <= 0 || cRect.height <= 0 || sRect.height <= 0) return;

      const cameraZ = 4.6;
      const fovRad = (42 * Math.PI) / 180;
      const worldHeight = 2 * cameraZ * Math.tan(fovRad / 2);
      const worldWidth = worldHeight * (cRect.width / cRect.height);

      const centerX = sRect.left + sRect.width / 2 - cRect.left;
      const centerY = sRect.top + sRect.height / 2 - cRect.top;
      const ndcX = (centerX / cRect.width) * 2 - 1;
      const ndcY = -((centerY / cRect.height) * 2 - 1);

      const scaleRatio = shape === "rectangle" ? 1 : sRect.height / cRect.height;

      const formWorldHalfW = ((sRect.width / cRect.width) * worldWidth) / 2;
      const formWorldHalfH = ((sRect.height / cRect.height) * worldHeight) / 2;
      const maxWorldHalfW = worldWidth * 0.46;
      const maxWorldHalfH = worldHeight * 0.45;
      const targetHalfW = Math.min(
        Math.max(formWorldHalfW * 1.45, formWorldHalfW + 0.35),
        maxWorldHalfW,
      );
      const targetHalfH = Math.min(
        Math.max(formWorldHalfH * 1.16, formWorldHalfH + 0.2),
        maxWorldHalfH,
      );
      const qHalfW = Math.round(targetHalfW * 20) / 20;
      const qHalfH = Math.round(targetHalfH * 20) / 20;

      const nextOffset: [number, number, number] = [
        ndcX * (worldWidth / 2) + orbOffsetX * scaleRatio,
        ndcY * (worldHeight / 2) + orbOffsetY * scaleRatio,
        orbOffsetZ,
      ];

      setStagePlacement((prev) => {
        if (
          Math.abs(prev.offset[0] - nextOffset[0]) < 0.002 &&
          Math.abs(prev.offset[1] - nextOffset[1]) < 0.002 &&
          Math.abs(prev.scaleRatio - scaleRatio) < 0.002 &&
          prev.rectHalfSize[0] === qHalfW &&
          prev.rectHalfSize[1] === qHalfH
        ) {
          return prev;
        }
        return {
          offset: nextOffset,
          scaleRatio,
          rectHalfSize: [qHalfW, qHalfH],
        };
      });
    };

    updatePlacement();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePlacement) : null;
    ro?.observe(container);
    ro?.observe(stage);
    window.addEventListener("resize", updatePlacement);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updatePlacement);
    };
  }, [stageRef, orbOffsetX, orbOffsetY, orbOffsetZ, shape]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.02 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let lastScrollY = window.scrollY;
    let rafId = 0;
    let pending = false;

    const onScroll = () => {
      if (pending) return;
      pending = true;
      rafId = window.requestAnimationFrame(() => {
        pending = false;
        const currentY = window.scrollY;
        const deltaY = currentY - lastScrollY;
        lastScrollY = currentY;
        scrollProgressRef.current = Math.min(currentY / 600, 1);
        if (!prefersReduced) {
          scrollVelocityRef.current = THREE.MathUtils.clamp(
            scrollVelocityRef.current + deltaY * 0.035,
            -2.0,
            2.0,
          );
        }
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [prefersReduced]);

  if (!hasWebGL()) {
    return (
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div
          className="h-56 w-56 rounded-full opacity-75"
          style={{
            background:
              theme === "dark"
                ? "radial-gradient(circle, rgba(187,216,242,0.48) 0%, rgba(12,84,89,0.28) 38%, rgba(18,24,31,0.1) 68%, transparent 78%)"
                : "radial-gradient(circle, rgba(12,84,89,0.42) 0%, rgba(67,84,90,0.24) 42%, rgba(18,24,31,0.1) 68%, transparent 78%)",
          }}
        />
      </div>
    );
  }

  const particleCount =
    viewportTier === "smallMobile"
      ? SMALL_MOBILE_PARTICLES
      : viewportTier === "mobile"
        ? MOBILE_PARTICLES
        : viewportTier === "tablet"
          ? TABLET_PARTICLES
          : DESKTOP_PARTICLES;

  const baseScale =
    viewportTier === "smallMobile" || viewportTier === "mobile"
      ? 0.68
      : viewportTier === "tablet"
        ? 0.82
        : 0.94;

  const effectiveOrbScale =
    shape === "rectangle" ? 1 : baseScale * scaleMultiplier * stagePlacement.scaleRatio;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none bg-transparent"
    >
      <Canvas
        dpr={viewportTier === "smallMobile" || viewportTier === "mobile" ? [1, 1.5] : [1, 1.75]}
        frameloop={isVisible && !prefersReduced ? "always" : "demand"}
        camera={{ position: [0, 0, 4.6], fov: 42 }}
        gl={{ alpha: true, antialias: true }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
        }}
        style={{ pointerEvents: "none", background: "transparent" }}
      >
        <ParticleOrbScene
          theme={theme}
          particleCount={particleCount}
          orbOffset={stagePlacement.offset}
          orbScale={effectiveOrbScale}
          reducedMotion={prefersReduced}
          showCoreAndRings={showCoreAndRings}
          playIntroAnimation={playIntroAnimation}
          shape={shape}
          rectHalfSize={stagePlacement.rectHalfSize}
          pointerRef={pointerRef}
          scrollProgressRef={scrollProgressRef}
          scrollVelocityRef={scrollVelocityRef}
        />
      </Canvas>
    </div>
  );
}

export default memo(ShieldVaultCanvas);
