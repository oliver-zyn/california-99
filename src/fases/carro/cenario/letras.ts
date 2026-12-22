/** Letras de placa por traços redondos: caixa de 4 × 6, com o zero embaixo. */
type Ponto = readonly [number, number];

const arco = (cx: number, cy: number, rx: number, ry: number, de: number, ate: number, n = 10): Ponto[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((de + ((ate - de) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const;
  });
const O = arco(2, 3, 2, 3, 0, 360, 22);
const barriga = (y: number, ry: number, x = 2): Ponto[] => [[0, y - ry], ...arco(x, y, 3.8 - x, ry, -90, 90), [0, y + ry]];

const LETRAS: Record<string, [largura: number, ...tracos: Ponto[][]]> = {
  A: [4, [[0, 0], [2, 6], [4, 0]], [[0.75, 2.1], [3.25, 2.1]]],
  B: [3.8, [[0, 0], [0, 6]], barriga(1.6, 1.6), barriga(4.6, 1.4)],
  C: [3.9, arco(2.1, 3, 2.1, 3, 48, 312, 18)],
  D: [4, [[0, 0], [0, 6]], barriga(3, 3, 1.4)],
  E: [3.4, [[3.4, 6], [0, 6], [0, 0], [3.4, 0]], [[0, 3.1], [2.9, 3.1]]],
  F: [3.4, [[3.4, 6], [0, 6], [0, 0]], [[0, 3.1], [2.8, 3.1]]],
  G: [4, [...arco(2.1, 3, 2.1, 3, 48, 330, 18), [4, 2.8], [2.5, 2.8]]],
  H: [3.8, [[0, 0], [0, 6]], [[3.8, 0], [3.8, 6]], [[0, 3.1], [3.8, 3.1]]],
  I: [0.2, [[0.1, 0], [0.1, 6]]],
  J: [3, [[3, 6], ...arco(1.5, 1.6, 1.5, 1.6, 0, -170, 10)]],
  K: [3.8, [[0, 0], [0, 6]], [[3.6, 6], [0, 2.5]], [[1.3, 3.7], [3.8, 0]]],
  L: [3.2, [[0, 6], [0, 0], [3.2, 0]]],
  M: [4.8, [[0, 0], [0, 6], [2.4, 1.6], [4.8, 6], [4.8, 0]]],
  N: [4, [[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [4, O],
  P: [3.8, [[0, 0], [0, 6]], barriga(4.4, 1.6)],
  R: [3.9, [[0, 0], [0, 6]], barriga(4.4, 1.6), [[1.9, 2.8], [3.9, 0]]],
  S: [3.7, [...arco(1.85, 4.45, 1.75, 1.55, 35, 270, 14), ...arco(1.85, 1.5, 1.85, 1.5, 90, -150, 14)]],
  T: [3.8, [[0, 6], [3.8, 6]], [[1.9, 0], [1.9, 6]]],
  U: [3.9, [[0, 6], ...arco(1.95, 1.95, 1.95, 1.95, 180, 360, 14), [3.9, 6]]],
  V: [4, [[0, 6], [2, 0], [4, 6]]],
  W: [5.4, [[0, 6], [1.35, 0], [2.7, 4.6], [4.05, 0], [5.4, 6]]],
  X: [3.8, [[0, 0], [3.8, 6]], [[0, 6], [3.8, 0]]],
  Y: [4, [[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [3.7, [[0, 6], [3.7, 6], [0, 0], [3.7, 0]]],
  0: [3.6, arco(1.8, 3, 1.8, 3, 0, 360, 22)],
  1: [1.4, [[0, 4.9], [1.2, 6], [1.2, 0]]],
  2: [3.6, [...arco(1.8, 4.3, 1.7, 1.7, 165, -35, 12), [0, 0], [3.6, 0]]],
  5: [3.6, [[3.3, 6], [0.4, 6], [0.2, 3.3], ...arco(1.7, 1.95, 1.9, 1.95, 125, -150, 14)]],
  9: [3.6, arco(1.8, 4.2, 1.8, 1.8, 0, 360, 18), [[3.6, 4.2], [2.6, 0]]],
  ' ': [2],
};

export interface Texto {
  largura: number;
  /** Distância até o traço mais próximo, nas unidades da caixa. */
  distancia: (x: number, y: number) => number;
}

export function escrever(texto: string, espaco = 1.7): Texto {
  const lista: { x0: number; x1: number; segmentos: number[] }[] = [];
  let x = 0;
  for (const c of texto) {
    const [largura, ...tracos] = LETRAS[c]!;
    const segmentos: number[] = [];
    for (const t of tracos) for (let i = 1; i < t.length; i++) segmentos.push(t[i - 1]![0], t[i - 1]![1], t[i]![0], t[i]![1]);
    lista.push({ x0: x, x1: x + largura, segmentos });
    x += largura + espaco;
  }
  return {
    largura: x - espaco,
    distancia(px, py) {
      let perto = 9;
      for (const { x0, x1, segmentos } of lista) {
        if (px < x0 - 1.4 || px > x1 + 1.4) continue;
        for (let i = 0; i < segmentos.length; i += 4) {
          const [ax, ay, bx, by] = [segmentos[i]! + x0, segmentos[i + 1]!, segmentos[i + 2]! + x0, segmentos[i + 3]!];
          const [dx, dy] = [bx - ax, by - ay];
          const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
          perto = Math.min(perto, Math.hypot(px - ax - dx * t, py - ay - dy * t));
        }
      }
      return perto;
    },
  };
}
