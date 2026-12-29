// The single source of design values. build.ts emits each group into Tailwind's @theme,
// so `COLOR.pane` becomes `bg-pane`, `TEXT.caption` becomes `text-caption`, and so on.
// Name tokens by role, never by value. A light app theme (owner 2026-12-17) and a dark one
// (spec §8.10): `COLOR_DARK` overrides the app roles under the `theme-dark` class.

export const COLOR = {
  // Sheet (the page around mock-ups)
  sheet: "#ecedf0",
  ink: "#1b1b1e",
  rule: "#cfd1d6",
  note: "#62656d",
  // App theme (inside mock-ups)
  canvas: "#ffffff",
  pane: "#f5f6f8",
  hover: "#eceef2",
  selected: "#dfe9fb",
  border: "#e1e3e8",
  frame: "#b9bcc4",
  text: "#1d1f23",
  muted: "#6a6f78",
  dim: "#a0a5ad",
  accent: "#2f6fde",
  accentFill: "#2f6fde",
  accentInk: "#ffffff",
  accentSoft: "#e8f0fd",
  // Accent text on `accentSoft` or `selected`, where `accent` is below 4.5:1.
  accentOnSoft: "#2563cc",
  focus: "#2f6fde",
  danger: "#c4382f",
  dangerFill: "#c4382f",
  dangerSoft: "#fcebea",
  warn: "#a8650f",
  warnSoft: "#fdf3e3",
  ok: "#2f8a4c",
  scrim: "rgb(29 31 35 / 32%)",
} as const;

export type ColorToken = keyof typeof COLOR;

/// The dark app theme: every app role of `COLOR`, none of the sheet roles (the page around mock-ups).
export const COLOR_DARK = {
  canvas: "#1c1d21",
  pane: "#232428",
  hover: "#2d2f34",
  selected: "#22375a",
  border: "#34363c",
  frame: "#4b4e56",
  text: "#e6e7ea",
  muted: "#a2a6ae",
  dim: "#6e727b",
  accent: "#4f86ee",
  accentFill: "#2f6bd8",
  accentInk: "#ffffff",
  accentSoft: "#1e2c47",
  accentOnSoft: "#78a4f4",
  focus: "#6b9bf2",
  danger: "#f0675c",
  dangerFill: "#cc4036",
  dangerSoft: "#3c2321",
  warn: "#e0a043",
  warnSoft: "#382c19",
  ok: "#55b878",
  scrim: "rgb(0 0 0 / 55%)",
} as const satisfies Record<Exclude<ColorToken, "sheet" | "ink" | "rule" | "note">, string>;

/// Text sizes with their line heights: [size, line-height].
/// Desktop sizes first; `phone*` sizes follow the iOS defaults (17 pt body).
export const TEXT = {
  micro: ["11px", "14px"],
  caption: ["12px", "16px"],
  body: ["14px", "20px"],
  title: ["16px", "22px"],
  heading: ["24px", "30px"],
  phoneCaption: ["13px", "18px"],
  phoneBody: ["17px", "22px"],
  phoneTitle: ["20px", "25px"],
  phoneLarge: ["34px", "41px"],
} as const;

export const RADIUS = {
  chip: "4px",
  control: "6px",
  panel: "10px",
  device: "44px",
} as const;

export const SHADOW = {
  frame: "0 1px 3px rgb(0 0 0 / 12%)",
  menu: "0 6px 20px rgb(0 0 0 / 18%)",
  focus: "0 0 0 2px #2f6fde",
} as const;

export const FONT = {
  sans: '-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang TC","Noto Sans TC","Helvetica Neue",Arial,sans-serif',
  mono: '"SF Mono",Menlo,Monaco,Consolas,monospace',
} as const;

/// Mock-up outer sizes, in CSS pixels.
export const SCREEN = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
} as const;
