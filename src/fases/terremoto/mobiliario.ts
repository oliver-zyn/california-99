import { BoxGeometry, BufferAttribute, type BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Mesh, Path, RepeatWrapping, Shape, SphereGeometry, type Texture, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio } from '../../motor/sorteio';
import { material, semTela } from './materiais';
import { pintada } from './montagem';
import type { Pe } from './corredor';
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

const doMetal = (parado: boolean) => material({ vertexColors: true, reflete: 0.25, shininess: 60, specular: '#7a82a0', balanca: parado, boia: parado, some: parado });

/** Cada peça parada na calçada balança com a própria fase, como os prédios. */
function comFase(g: BufferGeometry, fase: number): BufferGeometry {
  const n = g.attributes['position']!.count;
  return g.setAttribute('mexe', new BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : fase)), 2));
}

const unirMalha = (partes: BufferGeometry[], parado = false): Mesh => {
  const m = new Mesh(mergeGeometries(parado ? partes.map((p, i) => comFase(p, i * 2.4)) : partes), doMetal(parado));
  m.castShadow = m.receiveShadow = true;
  return m;
};

export const criarPoste = () => unirMalha([poste()]);
export const criarSinal = () => unirMalha([sinal(0)]);

const PES = {
  hidrante: { raio: 0.2, alto: 0.75 }, correio: { raio: 0.34, alto: 1.45 }, parquimetro: { raio: 0.1, alto: 1.4 },
  lixeira: { raio: 0.33, alto: 1.05 }, placa: { raio: 0.05, alto: 2.5 }, banca: { raio: 0.27, alto: 1.1 },
};

/** O que fica parado na calçada de uma rua, numa malha só, no espaço do grupo da rua. Anota em `pes` onde cada peça pisa. */
export function criarMobiliario(rua: number, semente: number, perigos: readonly Perigo[], pes: Pe[] = []): Mesh {
  const s = new Sorteio(semente * 13 + rua + 50);
  const t = TRECHOS[rua]!;
  const partes: BufferGeometry[] = [];
  const formas = { hidrante, correio, parquimetro, lixeira, placa, banca };
  const quedas = perigos.filter(p => p.tipo === 'poste' || p.tipo === 'racha' || p.tipo === 'torre' || p.tipo === 'onibus').map(p => ({ d: p.s - t.de, folga: p.tipo === 'poste' ? 2 : p.tipo === 'racha' ? 3.4 : 7 }));
  const livre = (d: number, folga = 0) => quedas.every(q => Math.abs(q.d - d) > q.folga + folga) && t.rua.cruzamentos.every(c => Math.abs(c - d) > PAREDE + 1.5 + folga);
  const fim = t.rua.vira ? t.rua.comprimento : FENDA - t.de;
  for (const lado of [-1, 1] as const) {
    const beira = -lado * (MEIO_FIO + 0.62);
    for (let d = lado > 0 ? 12 : 4; d < fim - 5; d += 17) {
      if (!livre(d)) continue;
      pes.push({ s: t.de + d, u: lado * POSTE.u, raio: 0.27, alto: 9 });
      partes.push(poste().rotateZ(s.entre(-0.09, 0.09)).rotateX(s.entre(-0.1, 0.1)).rotateY(lado > 0 ? 0 : Math.PI).translate(-lado * POSTE.u, CALCADA, d));
    }
    for (let d = 5; d < fim - 4; d += s.entre(2.4, 5.2)) {
      if (!livre(d)) continue;
      const nome = s.escolher(['hidrante', 'correio', 'parquimetro', 'parquimetro', 'parquimetro', 'lixeira', 'lixeira', 'placa', 'placa', 'banca'] as const);
      const paraARua = lado > 0 ? 0 : Math.PI;
      const giro = nome === 'correio' ? paraARua : nome === 'placa' || nome === 'parquimetro' ? Math.PI : paraARua + Math.PI / 2;
      pes.push({ s: t.de + d, u: -beira, ...PES[nome] });
      partes.push(formas[nome]().rotateY(giro + s.entre(-0.08, 0.08)).translate(beira, CALCADA, d));
    }
  }
  const esquinas = [...t.rua.cruzamentos.map(c => [c, false] as const), ...(t.rua.vira ? [[t.rua.comprimento + PAREDE, true] as const] : [])];
  for (const [c, ultima] of esquinas) {
    // De frente para quem vem: antes do cruzamento e do outro lado dele.
    partes.push(semaforo(0).translate(-MEIO_FIO - 1.7, CALCADA, c - PAREDE - 0.4));
    pes.push({ s: t.de + c - PAREDE - 0.4, u: MEIO_FIO + 1.7, raio: 0.24, alto: 6 });
    if (ultima) continue;
    pes.push({ s: t.de + c + PAREDE + 0.4, u: -MEIO_FIO - 1.7, raio: 0.24, alto: 6 });
    partes.push(semaforo(0).rotateY(Math.PI).scale(1, 1, -1).translate(MEIO_FIO + 1.7, CALCADA, c + PAREDE + 0.4));
  }
  // Na rua que segue para trás da esquina, de frente para a câmera que filma a troca de corredor.
  if (rua) partes.push(semaforo(0).rotateY(Math.PI).translate(MEIO_FIO + 1.7, CALCADA, -PAREDE * 2 - 0.4), hidrante().translate(-MEIO_FIO - 0.7, CALCADA, -PAREDE * 2 - 3));
  return unirMalha(partes, true);
}

/** Cobertura, massa e letras da rosquinha, desenroladas: a volta do anel em x e a do tubo em y. */
function pintarRosca(): Texture {
  if (semTela) return pintarTextura(1, 1, () => [0.7, 0.55, 0.1]);
  const [l, a] = [2048, 512];
  const tela = Object.assign(document.createElement('canvas'), { width: l, height: a });
  const g = tela.getContext('2d')!;
  g.fillStyle = '#b08f16';
  g.fillRect(0, 0, l, a);
  // A massa aparece por fora, embaixo da cobertura escorrida. O lado de fora do anel é a emenda em y.
  g.fillStyle = '#7d5320';
  for (const [y, dir] of [[0, 1], [a, -1]] as const) {
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= l; x += 8) {
      const t = (x / l) * TAU;
      g.lineTo(x, y + dir * (26 + 10 * Math.sin(t * 9) + 7 * Math.sin(t * 23 + 1)));
    }
    g.lineTo(l, y);
    g.fill();
  }
  g.fillStyle = '#f3efe2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 200px "Arial Black", Arial, sans-serif';
  for (const [texto, u] of [['SUNNY', 0.25], ['DONUTS', 0.75]] as const) {
    // As duas faces, cada uma de pé para quem olha de frente para ela.
    for (const [y, giro] of [[0.75, Math.PI], [0.25, 0]] as const) {
      g.save();
      g.translate(u * l, y * a);
      g.rotate(giro);
      g.scale(1, 0.78);
      g.fillText(texto, 0, 0, l * 0.42);
      g.restore();
    }
  }
  const t = new CanvasTexture(tela);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A rosquinha gigante do letreiro: cobertura amarela, massa por baixo e as letras em volta do furo. */
export function criarRosca(): Mesh {
  const { raio, tubo } = ROSCA;
  const malha = new Mesh(new TorusGeometry(raio, tubo, 32, 80), material({ map: pintarRosca(), shininess: 22, specular: '#3a3420' }));
  // Suporte quebrado do telhado.
  const suporte = new Mesh(new BoxGeometry(0.5, 0.9, 0.5).rotateZ(0.2).translate(0.25, -raio - tubo - 0.15, 0), material({ color: '#5a2f22' }));
  malha.add(suporte);
  malha.castShadow = malha.receiveShadow = suporte.castShadow = true;
  return malha;
}
