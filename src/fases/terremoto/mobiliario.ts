import { BoxGeometry, type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Mesh, Path, Shape, SphereGeometry, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { material, semTela } from './materiais';
import { pintada } from './montagem';
import { type Perigo, POSTE, ROSCA } from './roteiro';
import { CALCADA, FENDA, MEIO_FIO, PAREDE, TRECHOS } from './trajeto';

const ACO = '#8f97ab';
const cano = (r0: number, r1: number, alto: number, lados = 12) => new CylinderGeometry(r1, r0, alto, lados).translate(0, alto / 2, 0);

/** Poste de luz com braço curvo. A origem é o pé; o braço vai para +X. */
export function poste(): BufferGeometry {
  const { altura } = POSTE;
  const partes = [
    pintada(cano(0.17, 0.09, altura - 0.6), ACO),
    pintada(cano(0.27, 0.22, 0.5), '#6d7488'),
    pintada(new TorusGeometry(0.19, 0.03, 6, 14).rotateX(Math.PI / 2).translate(0, 0.52, 0), '#6d7488'),
  ];
  // O braço sobe em arco e estica por cima da rua.
  let [x, y] = [0, altura - 0.62];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 - (i / 7) * 1.42;
    const passo = i < 5 ? 0.22 : 0.62;
    const [nx, ny] = [x + Math.cos(a) * passo, y + Math.sin(a) * passo];
    partes.push(pintada(new CylinderGeometry(0.055, 0.06, passo + 0.05, 8).rotateZ(a - Math.PI / 2).translate((x + nx) / 2, (y + ny) / 2, 0), ACO));
    [x, y] = [nx, ny];
  }
  partes.push(pintada(new SphereGeometry(0.2, 14, 10).scale(1.9, 0.5, 0.8).translate(x + 0.3, y, 0), '#a4abbd'));
  partes.push(pintada(new SphereGeometry(0.17, 14, 8).scale(1.6, 0.45, 0.75).translate(x + 0.34, y - 0.05, 0), '#eef2ff'));
  return mergeGeometries(partes);
}

/** Um sinal de três luzes, com a frente em +Z. */
function sinal(aceso: 0 | 1 | 2, amarelo = true): BufferGeometry {
  const casca = amarelo ? '#e2bc12' : '#1b1d26';
  const luzes = ['#ff2a1c', '#ffc21c', '#2be06a'];
  const apagadas = ['#4a1512', '#4a3a12', '#123c22'];
  return mergeGeometries([
    pintada(new BoxGeometry(0.36, 1.06, 0.26), casca),
    ...[0, 1, 2].flatMap(i => [
      pintada(new CylinderGeometry(0.135, 0.135, 0.02, 14).rotateX(Math.PI / 2).translate(0, 0.33 - i * 0.33, 0.135), i === aceso ? luzes[i]! : apagadas[i]!),
      pintada(new CylinderGeometry(0.16, 0.16, 0.2, 14, 1, true, -1.7, 3.4).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.33 - i * 0.33, 0.21), casca),
    ]),
  ]);
}

/** Poste de esquina: braço comprido por cima da rua, com dois sinais e a placa azul. */
function semaforo(aceso: 0 | 1 | 2): BufferGeometry {
  const s = (x: number, y: number) => sinal(aceso).rotateY(Math.PI).translate(x, y, -0.16);
  return mergeGeometries([
    pintada(cano(0.16, 0.12, 6.2), ACO),
    pintada(cano(0.24, 0.2, 0.4), '#6d7488'),
    pintada(new CylinderGeometry(0.06, 0.09, 6.2, 10).rotateZ(Math.PI / 2 - 0.05).translate(3, 5.9, 0), ACO),
    s(5.6, 5.95), s(0.32, 3.1),
    pintada(new BoxGeometry(1.25, 0.3, 0.04).translate(2.1, 6.25, -0.05), '#2350b4'),
    pintada(new BoxGeometry(1.0, 0.09, 0.05).translate(2.1, 6.25, -0.055), '#e9eefc'),
  ]);
}

const hidrante = () => mergeGeometries([
  pintada(cano(0.17, 0.16, 0.08), '#a07e10'),
  pintada(cano(0.12, 0.12, 0.56), '#dcae12'),
  pintada(new SphereGeometry(0.135, 12, 8, 0, TAU, 0, Math.PI / 2).translate(0, 0.56, 0), '#dcae12'),
  pintada(cano(0.035, 0.035, 0.1, 6).translate(0, 0.67, 0), '#a07e10'),
  pintada(new CylinderGeometry(0.06, 0.06, 0.42, 10).rotateZ(Math.PI / 2).translate(0, 0.42, 0), '#c49a10'),
  pintada(new CylinderGeometry(0.08, 0.08, 0.2, 10).rotateX(Math.PI / 2).translate(0, 0.38, 0.12), '#c49a10'),
]);

/** Caixa de correio azul de tampa redonda. A frente é +X. */
function correio(): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.27, 0.42);
  s.lineTo(0.27, 0.42);
  s.lineTo(0.27, 1.12);
  s.absarc(0, 1.12, 0.27, 0, Math.PI, false);
  s.closePath();
  const corpo = new ExtrudeGeometry(s, { depth: 0.52, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, -0.26);
  return mergeGeometries([
    pintada(corpo, '#2f7fd6'),
    pintada(new BoxGeometry(0.03, 0.16, 0.44).translate(0.29, 1.08, 0), '#1c5aa4'),
    ...[-1, 1].flatMap(x => [-1, 1].map(z => pintada(cano(0.03, 0.03, 0.44, 6).translate(x * 0.21, 0, z * 0.2), '#1c4e8c'))),
  ]);
}

const parquimetro = () => mergeGeometries([
  pintada(cano(0.035, 0.035, 1.12, 8), '#6d7488'),
  pintada(new SphereGeometry(0.115, 14, 10).scale(1, 1.25, 0.7).translate(0, 1.26, 0), '#8a92a6'),
  pintada(new SphereGeometry(0.09, 12, 8).scale(1, 1, 0.55).translate(0, 1.3, 0.05), '#20242f'),
  pintada(new BoxGeometry(0.17, 0.2, 0.05).translate(0, 1.0, 0.03), '#e8ebf5'),
]);

const lixeira = () => mergeGeometries([
  pintada(cano(0.25, 0.3, 0.84, 16), '#3a3f4d'),
  ...Array.from({ length: 14 }, (_, i) => pintada(new BoxGeometry(0.05, 0.72, 0.03).translate(0, 0.44, 0.292).rotateY((i / 14) * TAU), '#535a6b')),
  pintada(new TorusGeometry(0.31, 0.035, 8, 20).rotateX(Math.PI / 2).translate(0, 0.85, 0), '#262a35'),
  pintada(new SphereGeometry(0.31, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.87, 0), '#2c313d'),
]);

/** Placa de estacionar: um P branco em azul, sem nenhuma marca. A frente é +Z. */
function placa(): BufferGeometry {
  const p = new Shape();
  p.moveTo(-0.08, -0.14);
  p.lineTo(-0.03, -0.14);
  p.lineTo(-0.03, -0.02);
  p.lineTo(0.02, -0.02);
  p.absarc(0.02, 0.06, 0.08, -Math.PI / 2, Math.PI / 2, false);
  p.lineTo(-0.08, 0.14);
  p.closePath();
  const furo = new Path();
  furo.moveTo(-0.03, 0.02);
  furo.lineTo(-0.03, 0.1);
  furo.lineTo(0.02, 0.1);
  furo.absarc(0.02, 0.06, 0.04, Math.PI / 2, -Math.PI / 2, true);
  furo.closePath();
  p.holes.push(furo);
  return mergeGeometries([
    pintada(cano(0.03, 0.03, 2.5, 6), '#7b8296'),
    pintada(new BoxGeometry(0.44, 0.62, 0.025).translate(0, 2.2, 0.03), '#eef1fa'),
    pintada(new BoxGeometry(0.34, 0.36, 0.01).translate(0, 2.13, 0.048), '#1d4fc0'),
    pintada(new ExtrudeGeometry(p, { depth: 0.012, bevelEnabled: false }).translate(0, 2.13, 0.05), '#ffffff'),
    pintada(new BoxGeometry(0.32, 0.07, 0.01).translate(0, 2.42, 0.048), '#2f8f4c'),
  ]);
}

/** Banca de jornal de rua, amarela. */
const banca = () => mergeGeometries([
  pintada(new BoxGeometry(0.42, 0.72, 0.42).translate(0, 0.66, 0), '#d9a417'),
  pintada(new BoxGeometry(0.34, 0.4, 0.02).translate(0, 0.76, 0.215), '#20242f'),
  pintada(new BoxGeometry(0.1, 0.3, 0.1).translate(0, 0.15, 0), '#6d7488'),
  pintada(new BoxGeometry(0.44, 0.05, 0.44).translate(0, 1.04, 0), '#a97d0c'),
]);

const doMetal = () => material({ vertexColors: true, reflete: 0.25, shininess: 60, specular: '#7a82a0' });

const unirMalha = (partes: BufferGeometry[]): Mesh => {
  const m = new Mesh(mergeGeometries(partes), doMetal());
  m.castShadow = m.receiveShadow = true;
  return m;
};

export const criarPoste = () => unirMalha([poste()]);
export const criarSinal = () => unirMalha([sinal(0)]);

/** O que fica parado na calçada de uma rua, numa malha só, no espaço do grupo da rua. */
export function criarMobiliario(rua: number, semente: number, perigos: readonly Perigo[]): Mesh {
  const s = new Sorteio(semente * 13 + rua + 50);
  const t = TRECHOS[rua]!;
  const partes: BufferGeometry[] = [];
  const formas = { hidrante, correio, parquimetro, lixeira, placa, banca };
  const quedas = perigos.filter(p => p.tipo === 'poste' || p.tipo === 'racha' || p.tipo === 'passarela' || p.tipo === 'onibus').map(p => ({ d: p.s - t.de, folga: p.tipo === 'poste' ? 2 : p.tipo === 'racha' ? 3.4 : 7 }));
  const livre = (d: number, folga = 0) => quedas.every(q => Math.abs(q.d - d) > q.folga + folga) && t.rua.cruzamentos.every(c => Math.abs(c - d) > PAREDE + 1.5 + folga);
  const fim = t.rua.vira ? t.rua.comprimento : FENDA - t.de;
  for (const lado of [-1, 1] as const) {
    const beira = -lado * (MEIO_FIO + 0.62);
    for (let d = lado > 0 ? 12 : 4; d < fim - 5; d += 23) {
      if (livre(d)) partes.push(poste().rotateY(lado > 0 ? 0 : Math.PI).translate(-lado * POSTE.u, CALCADA, d));
    }
    for (let d = 5; d < fim - 4; d += s.entre(3.4, 7.5)) {
      if (!livre(d)) continue;
      const nome = s.escolher(['hidrante', 'correio', 'parquimetro', 'parquimetro', 'parquimetro', 'lixeira', 'lixeira', 'placa', 'placa', 'banca'] as const);
      const paraARua = lado > 0 ? 0 : Math.PI;
      const giro = nome === 'correio' ? paraARua : nome === 'placa' || nome === 'parquimetro' ? Math.PI : paraARua + Math.PI / 2;
      partes.push(formas[nome]().rotateY(giro + s.entre(-0.08, 0.08)).translate(beira, CALCADA, d));
    }
  }
  const esquinas = [...t.rua.cruzamentos.map(c => [c, false] as const), ...(t.rua.vira ? [[t.rua.comprimento + PAREDE, true] as const] : [])];
  for (const [c, ultima] of esquinas) {
    // De frente para quem vem: antes do cruzamento e do outro lado dele.
    partes.push(semaforo(0).translate(-MEIO_FIO - 1.7, CALCADA, c - PAREDE - 0.4));
    if (!ultima) partes.push(semaforo(0).rotateY(Math.PI).scale(1, 1, -1).translate(MEIO_FIO + 1.7, CALCADA, c + PAREDE + 0.4));
  }
  return unirMalha(partes);
}

/** A rosquinha gigante do letreiro: cobertura amarela, massa por baixo e as letras em volta do furo. */
export function criarRosca(): Mesh {
  const { raio, tubo } = ROSCA;
  const partes = [pintada(new TorusGeometry(raio, tubo, 28, 72), '#cf9b18')];
  const g = partes[0]!;
  const [p, c] = [g.attributes['position']!, g.attributes['color']!];
  for (let i = 0; i < p.count; i++) {
    // A massa clara aparece na borda de fora, com a cobertura escorrida.
    const r = Math.hypot(p.getX(i), p.getY(i));
    const a = Math.atan2(p.getY(i), p.getX(i));
    const borda = raio + tubo * (0.72 + 0.09 * Math.sin(a * 9) + 0.05 * Math.sin(a * 23 + 1));
    if (r > borda) c.setXYZ(i, 0.62, 0.38, 0.14);
    else c.setXYZ(i, 0.84, 0.64, 0.08);
  }
  partes.push(...letrasEmVolta('SUNNY', Math.PI / 2, 1), ...letrasEmVolta('DONUTS', -Math.PI / 2, 1));
  // Suporte quebrado do telhado.
  partes.push(pintada(new BoxGeometry(0.5, 0.9, 0.5).rotateZ(0.2).translate(0.25, -raio - tubo - 0.15, 0), '#5a2f22'));
  const malha = new Mesh(mergeGeometries(partes), material({ vertexColors: true, reflete: 0.12, shininess: 80, specular: '#8a7a50' }));
  malha.castShadow = malha.receiveShadow = true;
  return malha;
}

type Traco = readonly (readonly [number, number])[];
/** Letras de traço grosso, numa grade de 1 × 1,4. */
const LETRAS: Record<string, readonly Traco[]> = {
  S: [[[0.95, 1.15], [0.75, 1.38], [0.25, 1.38], [0.05, 1.12], [0.2, 0.8], [0.8, 0.62], [0.95, 0.3], [0.75, 0.02], [0.25, 0.02], [0.05, 0.25]]],
  U: [[[0.05, 1.4], [0.05, 0.3], [0.25, 0.02], [0.75, 0.02], [0.95, 0.3], [0.95, 1.4]]],
  N: [[[0.05, 0], [0.05, 1.4], [0.95, 0], [0.95, 1.4]]],
  Y: [[[0, 1.4], [0.5, 0.7], [1, 1.4]], [[0.5, 0.7], [0.5, 0]]],
  D: [[[0.05, 0], [0.05, 1.38], [0.6, 1.38], [0.95, 1.05], [0.95, 0.35], [0.6, 0.02], [0.05, 0.02]]],
  O: [[[0.25, 0.02], [0.05, 0.3], [0.05, 1.1], [0.25, 1.38], [0.75, 1.38], [0.95, 1.1], [0.95, 0.3], [0.75, 0.02], [0.25, 0.02]]],
  T: [[[0, 1.38], [1, 1.38]], [[0.5, 1.38], [0.5, 0]]],
};

function letrasEmVolta(palavra: string, centro: number, sentido: 1 | -1): BufferGeometry[] {
  if (semTela) return [];
  const { raio, tubo } = ROSCA;
  const passo = 0.44;
  const partes: BufferGeometry[] = [];
  [...palavra].forEach((letra, n) => {
    const a = centro - (n - (palavra.length - 1) / 2) * passo * sentido;
    for (const face of [1, -1]) {
      for (const traco of LETRAS[letra]!) {
        for (let i = 1; i < traco.length; i++) {
          const [p, q] = [traco[i - 1]!, traco[i]!];
          const pedacos = 3;
          for (let k = 0; k < pedacos; k++) {
            const no = (t: number): [number, number, number] => {
              const lx = (p[0] + (q[0] - p[0]) * t - 0.5) * 0.86;
              const ly = (p[1] + (q[1] - p[1]) * t - 0.7) * 0.86;
              // Acompanha a curva do tubo.
              const r = raio + ly;
              const g = a - (lx / raio) * sentido;
              const fora = Math.sqrt(Math.max(0.05, tubo ** 2 - ly ** 2));
              return [Math.cos(g) * r, Math.sin(g) * r, fora + 0.01];
            };
            const [u, v] = [no(k / pedacos), no((k + 1) / pedacos)];
            const [dx, dy, dz] = [v[0] - u[0], v[1] - u[1], v[2] - u[2]];
            const d = Math.hypot(dx, dy, dz);
            const g = new BoxGeometry(d + 0.13, 0.19, 0.1);
            g.rotateY(-Math.asin(dz / d)).rotateZ(Math.atan2(dy, dx));
            g.translate((u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2);
            if (face < 0) g.rotateY(Math.PI);
            partes.push(pintada(g, '#f4f0dc'));
          }
        }
      }
    }
  });
  return partes;
}

