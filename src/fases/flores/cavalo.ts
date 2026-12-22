import { BufferAttribute, BufferGeometry, Color, DoubleSide, type IUniform, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

/** Um anel do tubo: centro, meia largura e meia altura. */
type Anel = readonly [x: number, y: number, z: number, largo: number, alto: number];

const CLARO = new Color('#e9ebf4');
const SOMBRA = new Color('#8f97b8');
const CRINA = new Color('#c9cee2');
const CASCO = new Color('#4a4c5c');

/** Pele lisa por cima de anéis, com curva suave entre eles. `ate` é a cor da ponta. */
function tubo(aneis: readonly Anel[], cor: Color, ate = cor, lados = 14, passos = 5): BufferGeometry {
  const p: number[] = [];
  const c: number[] = [];
  const indices: number[] = [];
  const tinta = new Color();
  const total = (aneis.length - 1) * passos;
  const em = (t: number): number[] => {
    const i = Math.min(aneis.length - 2, Math.floor(t));
    const f = t - i;
    const [a, b, d, e] = [aneis[Math.max(0, i - 1)]!, aneis[i]!, aneis[i + 1]!, aneis[Math.min(aneis.length - 1, i + 2)]!];
    return b.map((v, k) => v + 0.5 * f * (d[k]! - a[k]! + f * (2 * a[k]! - 5 * v + 4 * d[k]! - e[k]! + f * (3 * (v - d[k]!) + e[k]! - a[k]!))));
  };
  const frente = new Vector3();
  const lado = new Vector3();
  const cima = new Vector3();
  for (let j = 0; j <= total; j++) {
    const t = j / passos;
    const [x, y, z, largo, alto] = em(Math.min(t, aneis.length - 1 - 1e-6)) as [number, number, number, number, number];
    const [antes, depois] = [em(Math.max(0, t - 0.05)), em(Math.min(aneis.length - 1 - 1e-6, t + 0.05))];
    frente.set(depois[0]! - antes[0]!, depois[1]! - antes[1]!, depois[2]! - antes[2]!).normalize();
    lado.set(1, 0, 0).addScaledVector(frente, -frente.x).normalize();
    cima.crossVectors(frente, lado);
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * TAU;
      const [s, k] = [Math.sin(a) * largo, Math.cos(a) * alto];
      p.push(x + lado.x * s + cima.x * k, y + lado.y * s + cima.y * k, z + lado.z * s + cima.z * k);
      tinta.lerpColors(cor, ate, (j / total) ** 3).toArray(c, c.length);
      if (j === total || i === lados) continue;
      const b = j * (lados + 1) + i;
      indices.push(b, b + lados + 1, b + 1, b + 1, b + lados + 1, b + lados + 2);
    }
  }
  return montar(p, c, indices, 0);
}

function montar(p: number[], c: number[], indices: number[], asa: number | number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  g.setAttribute('asa', new BufferAttribute(typeof asa === 'number' ? new Float32Array(p.length / 3).fill(asa) : new Float32Array(asa), 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Asa de três fileiras de penas. `asa` guarda a distância do ombro, com o sinal do lado. */
function penas(l: 1 | -1): BufferGeometry {
  const s = new Sorteio(31);
  const p: number[] = [];
  const c: number[] = [];
  const asa: number[] = [];
  const indices: number[] = [];
  const cor = new Color();
  const pena = (x: number, y: number, z: number, comprida: number, abre: number, meia: number, claro: number) => {
    const inicio = p.length / 3;
    const [dx, dz] = [Math.sin(abre), -Math.cos(abre)];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const largo = meia * [0.55, 0.95, 1, 0.8, 0.12][j]!;
      for (const u of [-1, 0, 1]) {
        const px = x + dx * comprida * t - dz * largo * u;
        p.push(l * px, y - 0.05 * t + (u ? 0 : 0.018), z + dz * comprida * t + dx * largo * u);
        asa.push(l * Math.max(0.001, px - 0.2));
        cor.lerpColors(SOMBRA, CLARO, claro * (u ? 0.75 : 1) * misturar(0.75, 1, t)).toArray(c, c.length);
      }
      if (j === 4) continue;
      const b = inicio + j * 3;
      for (const k of [0, 1]) indices.push(b + k, b + k + 1, b + k + 3, b + k + 1, b + k + 4, b + k + 3);
    }
  };
  // Primárias compridas na ponta, secundárias no meio, cobertura por cima.
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    pena(0.25 + 2.5 * t, 0, 0.12 - 0.2 * t * t, misturar(0.95, 1.55, t), 0.05 + 1.05 * t ** 2.2, 0.13, 0.62 + 0.25 * s.valor());
  }
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    pena(0.22 + 2.45 * t, 0.035, 0.2 - 0.16 * t * t, misturar(0.6, 0.72, t), 0.05 + 0.9 * t ** 2.2, 0.12, 0.75 + 0.2 * s.valor());
  }
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    pena(0.2 + 2.4 * t, 0.075, 0.27 - 0.12 * t * t, 0.36, 0.05 + 0.7 * t ** 2, 0.12, 0.85 + 0.15 * s.valor());
  }
  const g = montar(p, c, indices, asa);
  const ombro = tubo([[l * 0.1, 0, 0.2, 0.1, 0.09], [l * 0.9, 0.05, 0.24, 0.08, 0.1], [l * 1.8, 0.05, 0.18, 0.06, 0.07], [l * 2.75, 0.02, 0.02, 0.02, 0.02]], CLARO, CLARO, 8, 3);
  const [onde, quanto] = [ombro.attributes['position']!, ombro.attributes['asa']!];
  for (let i = 0; i < quanto.count; i++) quanto.setX(i, l * Math.max(0.001, Math.abs(onde.getX(i)) - 0.2));
  const juntas = mergeGeometries([g, ombro]);
  // Presa na cernelha.
  return juntas.translate(l * 0.12, 0.34, 0.42);
}

function modelar(): BufferGeometry {
  const pata = (x: number, y: number, z: number, joelho: readonly [number, number], pe: readonly [number, number]) => [
    tubo([[x, y, z, 0.15, 0.2], [x * 1.05, misturar(y, joelho[0], 0.5), misturar(z, joelho[1], 0.5), 0.11, 0.13], [x * 1.05, joelho[0], joelho[1], 0.065, 0.07], [x * 1.05, misturar(joelho[0], pe[0], 0.55), misturar(joelho[1], pe[1], 0.55), 0.045, 0.05], [x * 1.05, pe[0], pe[1], 0.06, 0.06]], CLARO, SOMBRA, 9, 4),
    tubo([[x * 1.05, pe[0], pe[1], 0.058, 0.058], [x * 1.05, pe[0] - 0.09, pe[1] + 0.01, 0.075, 0.08], [x * 1.05, pe[0] - 0.095, pe[1] + 0.01, 0.001, 0.001]], CASCO, CASCO, 9, 2),
  ];
  const fio = new Sorteio(12);
  const mechas = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10;
    const [y, z] = [misturar(0.42, 1.24, t), misturar(0.72, 1.42, t ** 0.9)];
    const lado = (i % 2 ? 1 : -1) * 0.05;
    return tubo([[0, y, z, 0.03, 0.07], [lado * 2, y - 0.04, z - 0.2, 0.03, 0.08], [lado * fio.entre(2, 4), y - fio.entre(0.1, 0.24), z - 0.42, 0.006, 0.02]], CRINA, SOMBRA, 6, 3);
  });
  const cauda = Array.from({ length: 5 }, (_, i) => {
    const x = (i - 2) * 0.05;
    return tubo([[x * 0.3, 0.2, -0.92, 0.04, 0.05], [x, 0.24, -1.2, 0.05, 0.07], [x * 2, 0.04 - i * 0.02, -1.55, 0.05, 0.07], [x * 3, -0.3 + fio.entre(-0.1, 0.1), -1.85, 0.008, 0.02]], CRINA, SOMBRA, 6, 4);
  });
  const orelha = (l: number) => tubo([[l * 0.07, 1.27, 1.46, 0.035, 0.03], [l * 0.085, 1.36, 1.46, 0.028, 0.02], [l * 0.09, 1.45, 1.48, 0.002, 0.002]], CLARO, SOMBRA, 6, 3);
  return mergeGeometries([
    // Garupa, barriga, peito.
    tubo([[0, 0.02, -0.98, 0.04, 0.05], [0, 0.02, -0.86, 0.24, 0.27], [0, 0, -0.55, 0.32, 0.36], [0, -0.05, -0.05, 0.31, 0.33], [0, -0.03, 0.4, 0.3, 0.37], [0, 0.05, 0.74, 0.23, 0.32], [0, 0.08, 0.93, 0.05, 0.08]], CLARO),
    // Pescoço arqueado.
    tubo([[0, 0.05, 0.5, 0.2, 0.3], [0, 0.38, 0.86, 0.15, 0.27], [0, 0.8, 1.14, 0.11, 0.2], [0, 1.12, 1.36, 0.1, 0.15], [0, 1.2, 1.5, 0.06, 0.08]], CLARO),
    // Cabeça, da nuca ao focinho.
    tubo([[0, 1.24, 1.38, 0.04, 0.05], [0, 1.18, 1.46, 0.11, 0.14], [0, 1.05, 1.62, 0.1, 0.14], [0, 0.88, 1.82, 0.07, 0.085], [0, 0.78, 1.94, 0.065, 0.07], [0, 0.74, 1.99, 0.01, 0.01]], CLARO, SOMBRA),
    ...[-1, 1].flatMap(l => [orelha(l), tubo([[l * 0.095, 1.1, 1.58, 0.016, 0.016], [l * 0.112, 1.1, 1.585, 0.018, 0.018], [l * 0.118, 1.1, 1.59, 0.001, 0.001]], CASCO, CASCO, 6, 2)]),
    // Galope no ar.
    ...pata(0.17, -0.1, 0.6, [-0.42, 0.98], [-0.72, 0.7]),
    ...pata(-0.17, -0.1, 0.6, [-0.5, 0.86], [-0.92, 0.9]),
    ...pata(0.18, -0.08, -0.62, [-0.52, -0.62], [-0.86, -1.08]),
    ...pata(-0.18, -0.08, -0.62, [-0.5, -0.78], [-0.78, -1.3]),
    ...mechas,
    ...cauda,
    penas(1),
    penas(-1),
  ]);
}

/** Cavalo branco de asas, com 3 m do focinho à cauda e 6,5 m de asa a asa. Focinho em +Z, lombo na origem. As asas batem com `tempo`. */
export function criarCavalo(tempo: IUniform<number>): Mesh {
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, emissive: '#1b2140' });
  material.onBeforeCompile = p => {
    p.uniforms['tempo'] = tempo;
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute float asa;\nuniform float tempo;').replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      // A ponta vem atrasada em relação ao ombro.
      float longe = abs(asa);
      float bate = mix(sin(tempo * 5.2), sin(tempo * 5.2 - 0.9), smoothstep(0.6, 2.6, longe));
      float giro = longe > 0.0 ? (0.25 + 0.75 * bate) * 0.85 : 0.0;
      transformed.x -= sign(asa) * longe * (1.0 - cos(giro));
      transformed.y += longe * sin(giro);`,
    );
  };
  return new Mesh(modelar(), material);
}
