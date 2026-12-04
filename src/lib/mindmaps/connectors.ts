/** Geometria das setas puxadas entre elementos e tópicos. */

export type Box = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Side = "cima" | "direita" | "baixo" | "esquerda";

type Point = { x: number; y: number };

const NORMAL: Record<Side, Point> = {
  cima: { x: 0, y: -1 },
  direita: { x: 1, y: 0 },
  baixo: { x: 0, y: 1 },
  esquerda: { x: -1, y: 0 },
};

/** Meio de um lado: cai no contorno do retângulo, do círculo e do losango. */
export function anchor(box: Box, side: Side): Point {
  return {
    x: box.x + (box.w / 2) * (1 + NORMAL[side].x),
    y: box.y + (box.h / 2) * (1 + NORMAL[side].y),
  };
}

/** Lado de `box` virado para o ponto. */
export function facingSide(box: Box, to: Point): Side {
  const dx = (to.x - (box.x + box.w / 2)) / box.w;
  const dy = (to.y - (box.y + box.h / 2)) / box.h;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "direita" : "esquerda";
  return dy >= 0 ? "baixo" : "cima";
}

const center = (box: Box): Point => ({
  x: box.x + box.w / 2,
  y: box.y + box.h / 2,
});

/** Curva de um elemento ao outro, com a ponta virada para o destino. */
export function connectorPath(
  from: Box,
  to: Box,
): { line: string; head: string; middle: Point } {
  const fromSide = facingSide(from, center(to));
  const toSide = facingSide(to, center(from));
  const a = anchor(from, fromSide);
  const b = anchor(to, toSide);
  const bend = Math.min(120, Math.hypot(b.x - a.x, b.y - a.y) / 2);
  const n = NORMAL[fromSide];
  const m = NORMAL[toSide];
  const c1 = { x: a.x + n.x * bend, y: a.y + n.y * bend };
  const c2 = { x: b.x + m.x * bend, y: b.y + m.y * bend };
  // A ponta segue a normal do lado de chegada; as hastes abrem para fora.
  const wing = (s: number): string =>
    `${b.x + m.x * 9 - m.y * 5 * s} ${b.y + m.y * 9 + m.x * 5 * s}`;
  return {
    line: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`,
    head: `M ${wing(1)} L ${b.x} ${b.y} L ${wing(-1)}`,
    middle: {
      x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8,
      y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8,
    },
  };
}
