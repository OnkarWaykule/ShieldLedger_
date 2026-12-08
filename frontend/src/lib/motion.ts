export const MOTION_DURATION = {
  micro: 0.15,
  hover: 0.2,
  standard: 0.3,
  reveal: 0.6,
  heading: 0.75,
  chart: 1.0,
  modal: 0.3,
} as const;

export const MOTION_EASE = {
  standard: [0.22, 1, 0.36, 1] as const,
  smooth: [0.16, 1, 0.3, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_VIEWPORT = {
  once: true,
  amount: 0.18,
} as const;

export const REVEAL_DISTANCE_PX = 22;
export const CARD_STAGGER_S = 0.09;
