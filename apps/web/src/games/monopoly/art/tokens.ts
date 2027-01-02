/**
 * Original Gamermon player seat tokens — 8 distinct shapes & high-contrast colors
 * so ownership is always readable with or without color perception.
 */
export interface SeatTokenStyle {
  index: number;
  label: string;
  glyph: string;
  color: string;
  ink: string;
  shape: "circle" | "diamond" | "hex" | "triangle" | "square" | "plus" | "chevron" | "ring";
}

export const SEAT_TOKENS: readonly SeatTokenStyle[] = [
  { index: 0, label: "Seat 1", glyph: "◆", color: "#e11d48", ink: "#ffffff", shape: "diamond" },
  { index: 1, label: "Seat 2", glyph: "★", color: "#2563eb", ink: "#ffffff", shape: "circle" },
  { index: 2, label: "Seat 3", glyph: "⬡", color: "#10b981", ink: "#052e16", shape: "hex" },
  { index: 3, label: "Seat 4", glyph: "▲", color: "#f59e0b", ink: "#1c1917", shape: "triangle" },
  { index: 4, label: "Seat 5", glyph: "■", color: "#9333ea", ink: "#ffffff", shape: "square" },
  { index: 5, label: "Seat 6", glyph: "✚", color: "#06b6d4", ink: "#083344", shape: "plus" },
  { index: 6, label: "Seat 7", glyph: "❖", color: "#f97316", ink: "#1c1917", shape: "chevron" },
  { index: 7, label: "Seat 8", glyph: "◉", color: "#ec4899", ink: "#ffffff", shape: "ring" },
];

export function getSeatToken(index: number): SeatTokenStyle {
  const safe = Math.abs(index) % SEAT_TOKENS.length;
  return SEAT_TOKENS[safe]!;
}
