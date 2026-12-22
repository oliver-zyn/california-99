import { ExtrudeGeometry, Path, Shape } from 'three';

/** Letras gordas e sem serifa, com 1 de altura e o centro em (0, 0), só as do título. */
const G = 0.27;

type Pontos = [number, number][];

function poligono(pontos: Pontos): Shape {
  const s = new Shape();
  pontos.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

/** Anel oval; `de` e `ate` em radianos abrem o C. */
function oval(rx: number, ry: number, cy = 0): Shape {
  const s = new Shape();
  s.absellipse(0, cy, rx, ry, 0, Math.PI * 2, false);
  const furo = new Path();
  furo.absellipse(0, cy, rx - G, ry - G * 0.88, 0, Math.PI * 2, true);
  s.holes.push(furo);
  return s;
}

function letraC(): Shape {
  const s = new Shape();
  const a = 0.62;
  const [rx, ry] = [0.46, 0.52];
  s.moveTo(Math.cos(a) * rx, Math.sin(a) * ry);
  s.absellipse(0, 0, rx, ry, a, Math.PI * 2 - a, false);
  s.lineTo(Math.cos(a) * (rx - G) + 0.03, -Math.sin(a) * (ry - G * 0.88) - 0.03);
  s.absellipse(0, 0, rx - G, ry - G * 0.88, Math.PI * 2 - a - 0.1, a + 0.1, true);
  s.closePath();
  return s;
}

const FORMAS: Record<string, () => { formas: Shape[]; largura: number }> = {
  C: () => ({ formas: [letraC()], largura: 0.86 }),
  A: () => {
    const s = poligono([
      [-0.48, -0.5], [-0.2, -0.5], [-0.14, -0.31], [0.14, -0.31], [0.2, -0.5], [0.48, -0.5], [0.15, 0.5], [-0.15, 0.5],
    ]);
    const furo = new Path();
    furo.moveTo(-0.08, -0.11);
    furo.lineTo(0, 0.2);
    furo.lineTo(0.08, -0.11);
    furo.closePath();
    s.holes.push(furo);
    return { formas: [s], largura: 0.9 };
  },
  L: () => ({
    formas: [poligono([[-0.34, -0.5], [0.34, -0.5], [0.34, -0.27], [-0.34 + G, -0.27], [-0.34 + G, 0.5], [-0.34, 0.5]])],
    largura: 0.72,
  }),
  I: () => ({ formas: [poligono([[-G / 2, -0.5], [G / 2, -0.5], [G / 2, 0.5], [-G / 2, 0.5]])], largura: 0.36 }),
  F: () => ({
    formas: [
      poligono([
        [-0.34, -0.5], [-0.34 + G, -0.5], [-0.34 + G, -0.13], [0.26, -0.13], [0.26, 0.09], [-0.34 + G, 0.09],
        [-0.34 + G, 0.28], [0.34, 0.28], [0.34, 0.5], [-0.34, 0.5],
      ]),
    ],
    largura: 0.74,
  }),
  O: () => ({ formas: [oval(0.48, 0.52)], largura: 0.98 }),
  R: () => {
    const s = new Shape();
    s.moveTo(-0.4, -0.5);
    s.lineTo(-0.4 + G, -0.5);
    s.lineTo(-0.4 + G, -0.12);
    s.lineTo(-0.02, -0.12);
    s.lineTo(0.13, -0.5);
    s.lineTo(0.43, -0.5);
    s.lineTo(0.22, -0.06);
    s.bezierCurveTo(0.46, 0.04, 0.46, 0.5, 0.1, 0.5);
    s.lineTo(-0.4, 0.5);
    s.closePath();
    const furo = new Path();
    furo.moveTo(-0.4 + G, 0.08);
    furo.lineTo(-0.4 + G, 0.29);
    furo.lineTo(0.02, 0.29);
    furo.bezierCurveTo(0.14, 0.29, 0.14, 0.08, 0.02, 0.08);
    furo.closePath();
    s.holes.push(furo);
    return { formas: [s], largura: 0.86 };
  },
  N: () => ({
    formas: [
      poligono([
        [-0.41, -0.5], [-0.41 + G - 0.02, -0.5], [-0.41 + G - 0.02, 0.1], [0.14, -0.5], [0.41, -0.5], [0.41, 0.5],
        [0.43 - G, 0.5], [0.43 - G, -0.1], [-0.14, 0.5], [-0.41, 0.5],
      ]),
    ],
    largura: 0.88,
  }),
  '9': () => {
    const cabeca = new Shape();
    cabeca.absellipse(0, 0.17, 0.39, 0.34, 0, Math.PI * 2, false);
    const furo = new Path();
    furo.absellipse(-0.01, 0.18, 0.14, 0.13, 0, Math.PI * 2, true);
    cabeca.holes.push(furo);
    const cauda = new Shape();
    cauda.moveTo(0.39, 0.17);
    cauda.bezierCurveTo(0.41, -0.3, 0.22, -0.52, -0.1, -0.52);
    cauda.bezierCurveTo(-0.24, -0.52, -0.33, -0.45, -0.37, -0.34);
    cauda.lineTo(-0.11, -0.24);
    cauda.bezierCurveTo(-0.02, -0.36, 0.12, -0.26, 0.13, 0.02);
    cauda.closePath();
    return { formas: [cabeca, cauda], largura: 0.8 };
  },
};

export function letra3d(letra: string): { geometria: ExtrudeGeometry; largura: number } | null {
  const forma = FORMAS[letra]?.();
  if (!forma) return null;
  const geometria = new ExtrudeGeometry(forma.formas, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.02,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geometria.translate(0, 0, -0.1);
  return { geometria, largura: forma.largura };
}

/** Estrela de cinco pontas com a borda chanfrada, raio 1. */
export function estrela3d(espessura = 0.42, miolo = 0.5): ExtrudeGeometry {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? miolo : 1;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const geometria = new ExtrudeGeometry(s, {
    depth: espessura,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.06,
    bevelSegments: 2,
  });
  geometria.translate(0, 0, -espessura / 2);
  return geometria;
}
