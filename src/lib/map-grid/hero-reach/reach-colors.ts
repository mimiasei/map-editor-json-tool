// Colour-blind-safe palette (Okabe-Ito) for the players' reach. The Map Grid has no per-player colour of its own.
export const REACH_PLAYER_COLORS = ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#0072b2', '#d55e00', '#cc79a7', '#999999']

export const reachColor = (index: number): string => REACH_PLAYER_COLORS[index % REACH_PLAYER_COLORS.length]

export function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}
