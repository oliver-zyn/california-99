import {
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  type Texture,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio, ruido } from '../../motor/sorteio';
import { Molde, costurar } from './arvores';
import type { Mapa } from './mapa';
import { type Texturas, material, semTela } from './materiais';
import { caixa } from './mina';

const LARGURA = 8.4;
const FUNDO = 6;
const PAREDE = 2.9;
const CUMEEIRA = 1.9;
const RAIO = 0.145;
const RETO = new Quaternion();

/** Cabana de toras com telhado de zinco, chaminé, parabólica, placas e alambrado. */
export function criarCabana(mapa: Mapa, t: Texturas): Group {
  const grupo = new Group();
  grupo.name = 'cabana';
  const { cabana } = mapa;
  const chao = mapa.altura(cabana.x, cabana.z);
  const casa = new Group();
  casa.position.set(cabana.x, chao, cabana.z);
  casa.rotation.y = cabana.giro;

  const tora = material({ map: t.casca, color: '#ff5a2c', normalMap: t.tabua_relevo, vertexColors: true, preenche: 0.1, shininess: 22, specular: '#3a1a10' });
  const madeira = material({ map: t.tabua, normalMap: t.tabua_relevo, color: '#c8b89a', vertexColors: true, preenche: 0.08 });
  const pedra = material({ map: t.pedra, normalMap: t.pedra_relevo, color: '#a8b8d4', vertexColors: true, triplanar: 1.1, preenche: 0.12 });
  const zinco = material({ map: criarZinco(), color: '#8794aa', vertexColors: true, shininess: 40, specular: '#565c68', side: DoubleSide });

  const toras: BufferGeometry[] = [];
  const s = new Sorteio(mapa.semente + 40);
  const passo = RAIO * 1.86;
  const n = Math.round(PAREDE / passo);
  const deitada = (de: Vector3, ate: Vector3) => toras.push(criarTora(de, ate, RAIO * s.entre(0.94, 1.05), s));
  const [X, Z] = [LARGURA / 2, FUNDO / 2];
  /** Vãos na frente (z = +Z), do centro: x0, x1, y0, y1. */
  const vaos: [number, number, number, number][] = [[-3.1, -1.3, 1, 2.25], [0.9, 2, 0, 2.2], [2.55, 3.6, 1.1, 2.2]];
  for (let i = 0; i < n; i++) {
    const y = 0.2 + i * passo;
    const cortes = vaos.filter(v => y > v[2] - 0.05 && y < v[3] + 0.05);
    let x = -X - 0.28;
    for (const v of cortes) {
      deitada(new Vector3(x, y, Z), new Vector3(v[0], y, Z));
      x = v[1];
    }
    deitada(new Vector3(x, y, Z), new Vector3(X + 0.28, y, Z));
    deitada(new Vector3(-X - 0.28, y, -Z), new Vector3(X + 0.28, y, -Z));
    for (const l of [-X, X]) deitada(new Vector3(l, y + passo / 2, -Z - 0.28), new Vector3(l, y + passo / 2, Z + 0.28));
  }
  // Empena: toras cada vez mais curtas até a cumeeira. A cumeeira corre em X.
  const topo = 0.2 + n * passo;
  for (let y = topo; y < topo + CUMEEIRA - 0.1; y += passo) {
    const meio = Z * (1 - (y - topo) / CUMEEIRA);
    for (const l of [-X, X]) deitada(new Vector3(l, y, -meio), new Vector3(l, y, meio));
  }
  casa.add(new Mesh(mergeGeometries(toras)!, tora));

  const tabuas = new Molde();
  const v = new Vector3();
  for (const [x0, x1, y0, y1] of vaos) {
    const [cx, cy, l, a] = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
    for (const k of [-1, 1]) {
      caixa(tabuas, v.set(cx + (k * l) / 2, cy, Z + 0.06), RETO, [0.12, a + 0.12, 0.34], [0.7, 0.78, 0.86]);
      caixa(tabuas, v.set(cx, cy + (k * a) / 2, Z + 0.06), RETO, [l + 0.24, 0.12, 0.34], [0.7, 0.78, 0.86]);
    }
    if (y0 > 0.5) caixa(tabuas, v.set(cx, cy, Z + 0.04), RETO, [0.05, a, 0.08], [0.75, 0.82, 0.9]);
    else {
      for (let i = 0; i < 4; i++) caixa(tabuas, v.set(misturar(x0, x1, (i + 0.5) / 4), cy, Z + 0.02), RETO, [l / 4 - 0.015, a, 0.06], [0.5, 0.44, 0.38]);
    }
  }
  // Beirais e varanda de pedra na porta.
  for (const l of [-1, 1]) {
    const inclina = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), l * Math.atan2(CUMEEIRA + 0.1, Z));
    for (const x of [-X - 0.42, X + 0.42]) {
      caixa(tabuas, v.set(x, topo + CUMEEIRA / 2 - 0.1, (l * Z) / 2 + l * 0.12), inclina, [0.07, 0.2, Math.hypot(Z, CUMEEIRA) + 0.5], [0.85, 0.92, 1]);
    }
  }
  casa.add(new Mesh(tabuas.geometria(), madeira));
  casa.add(new Mesh(criarTelhado(topo, X + 0.5, Z), zinco));

  // Chaminé por fora, do lado de quem chega.
  const chamine = new Molde();
  caixa(chamine, v.set(-X + 0.15, 0.85, Z + 0.45), RETO, [1.5, 2.1, 0.95]);
  caixa(chamine, v.set(-X + 0.15, 3.2, Z + 0.4), RETO, [0.95, 6, 0.72]);
  caixa(chamine, v.set(-X + 0.15, 6.2, Z + 0.4), RETO, [1.15, 0.2, 0.92], [0.7, 0.7, 0.7]);
  casa.add(new Mesh(chamine.geometria(), pedra));

  const vidro = new MeshBasicMaterial({ map: criarVidro(), fog: false });
  for (const [x0, x1, y0, y1] of vaos) {
    if (y0 < 0.5) continue;
    casa.add(new Mesh(new PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, Z - 0.02), vidro));
  }
  casa.add(criarParabolica(topo + CUMEEIRA));

  // ---------------------------------------------------------------- placas
  const placas = criarPlacas();
  const fincar = (pai: Group, qual: number, x: number, y: number, z: number, giro: number, largura: number, torta: number) => {
    const { largo, alto, u0, v0, u1, v1 } = placas.recortes[qual]!;
    const g = new PlaneGeometry(largura, (largura * alto) / largo);
    const uv = g.attributes['uv']!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, misturar(u0, u1, uv.getX(i)), misturar(v0, v1, uv.getY(i)));
    g.setAttribute('color', new BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
    const placa = new Mesh(g, placas.material);
    placa.position.set(x, y, z);
    placa.rotation.set(0, giro, torta, 'YXZ');
    pai.add(placa);
  };
  fincar(casa, 0, 0.05, 1.75, Z + 0.17, 0, 1.15, 0.02);
  fincar(casa, 4, 3.05, 0.62, Z + 0.17, 0, 0.8, -0.05);

  // ---------------------------------------------------------------- cerca na beira da trilha
  const telas = new Molde();
  const cerca: Vector3[] = [];
  for (let i = 0; i <= 6; i++) {
    const z = cabana.z - 9.5 + i * 2.6;
    // Aberta na frente da moradora.
    const x = mapa.centro(z) + 5.1;
    cerca.push(new Vector3(x, mapa.altura(x, z), z));
  }
  const postes: BufferGeometry[] = [];
  cerca.forEach((p, i) => {
    postes.push(criarPoste(p, s));
    const q = cerca[i + 1];
    if (!q || i === 1) return;
    const inicio = telas.quantos;
    const comp = p.distanceTo(q);
    telas.ponto(p.x, p.y + 0.02, p.z, 0, 0);
    telas.ponto(q.x, q.y + 0.02, q.z, comp * 5, 0);
    telas.ponto(q.x, q.y + 1.02, q.z, comp * 5, 5);
    telas.ponto(p.x, p.y + 1.02, p.z, 0, 5);
    telas.quadro(inicio, inicio + 1, inicio + 2, inicio + 3);
  });
  const externo = new Group();
  externo.add(new Mesh(mergeGeometries(postes)!, material({ map: t.tabua, normalMap: t.tabua_relevo, vertexColors: true, color: '#b0885a', preenche: 0.08 })));
  externo.add(new Mesh(telas.geometria(), material({ map: criarAlambrado(), alphaTest: 0.35, side: DoubleSide, color: '#8a8f94', vertexColors: true, shininess: 40, specular: '#666666' })));
  const naCerca = (i: number, k: number, y: number, qual: number, largura: number, torta: number) => {
    const [p, q] = [cerca[i]!, cerca[i + 1]!];
    v.lerpVectors(p, q, k);
    // Virada para a trilha, um dedo à frente da tela.
    const giro = Math.atan2(-(q.z - p.z), q.x - p.x);
    fincar(externo, qual, v.x + Math.sin(giro) * 0.09, v.y + y, v.z + Math.cos(giro) * 0.09, giro, largura, torta);
  };
  naCerca(0, 0.5, 0.75, 1, 1.25, 0.05);
  naCerca(2, 0.5, 0.62, 2, 0.95, -0.06);
  naCerca(3, 0.45, 0.72, 3, 1.05, 0.03);
  naCerca(4, 0.5, 0.6, 5, 0.8, -0.04);
  externo.children.forEach(c => (c.castShadow = c.receiveShadow = true));
  casa.children.forEach(c => (c.castShadow = c.receiveShadow = true));
  grupo.add(casa, externo);
  return grupo;
}

/** Tora deitada: cilindro com as pontas claras do corte. */
function criarTora(de: Vector3, ate: Vector3, raio: number, s: Sorteio): BufferGeometry {
  const m = new Molde();
  const VOLTAS = 10;
  const eixo = ate.clone().sub(de);
  const comp = eixo.length();
  const giro = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), eixo.normalize());
  const claro = s.entre(0.75, 1.1);
  const solto = s.valor();
  const v = new Vector3();
  for (const [h, r, corte] of [[0, 0, true], [0, raio, true], [0, raio, false], [comp, raio, false], [comp, raio, true], [comp, 0, true]] as const) {
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      v.set(Math.cos(a) * r, h, -Math.sin(a) * r).applyQuaternion(giro).add(de);
      m.ponto(v.x, v.y, v.z, solto + (i / VOLTAS) * 0.4, solto + h * 0.22, corte ? [1.5, 1.7, 1.5] : [claro, claro, claro]);
    }
  }
  m.grade(0, VOLTAS + 1, 6);
  return m.geometria();
}

function criarPoste(p: Vector3, s: Sorteio): BufferGeometry {
  const m = new Molde();
  const alto = s.entre(1.15, 1.35);
  const [tx, tz] = [s.entre(-0.06, 0.06), s.entre(-0.06, 0.06)];
  const NIVEIS = [[-0.3, 1], [0.1, 1.05], [0.6, 0.97], [0.93, 1], [0.985, 0.8], [1, 0]] as const;
  for (const [h, r] of NIVEIS) {
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * TAU;
      const raio = 0.115 * r * (1 + 0.08 * ruido(Math.cos(a) * 2 + p.z, Math.sin(a) * 2, 3));
      const claro = 0.8 + 0.3 * h;
      m.ponto(p.x + Math.cos(a) * raio + tx * h, p.y + h * alto, p.z - Math.sin(a) * raio + tz * h, (i / 12) * 0.5, h * 0.7, [claro, claro, claro]);
    }
  }
  m.grade(0, 13, NIVEIS.length);
  return costurar(m.geometria());
}

function criarTelhado(topo: number, x: number, z: number): BufferGeometry {
  const m = new Molde();
  const ONDAS = 44;
  for (const lado of [-1, 1]) {
    const inicio = m.quantos;
    for (let j = 0; j <= 2; j++) {
      const k = j / 2;
      for (let i = 0; i <= ONDAS * 4; i++) {
        const u = i / (ONDAS * 4);
        const onda = Math.sin(u * ONDAS * TAU) * 0.032;
        m.ponto(misturar(-x, x, u), topo + CUMEEIRA + 0.13 - k * (CUMEEIRA + 0.42) + onda, lado * k * (z + 0.62), u * 6, k * 1.4 + (lado > 0 ? 0.3 : 0), [1, 1, 1]);
      }
    }
    m.grade(inicio, ONDAS * 4 + 1, 3, lado < 0);
  }
  return m.geometria();
}

function criarParabolica(topo: number): Group {
  const g = new Group();
  const branco = material({ color: '#e8ebef', side: DoubleSide, preenche: 0.2, shininess: 30, specular: '#777777' });
  const preto = material({ color: '#26282c', preenche: 0.1 });
  const prato = new SphereGeometry(1.75, 40, 10, 0, TAU, 0, 0.78);
  prato.translate(0, -1.75, 0).scale(1, -0.9, 1);
  const malha = new Mesh(prato, branco);
  const hastes: BufferGeometry[] = [new CylinderGeometry(0.07, 0.12, 0.34, 12).translate(0, 0.98, 0)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    const haste = new CylinderGeometry(0.016, 0.016, 1.42, 6);
    haste.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-Math.cos(a) * 1.05, 0.62, -Math.sin(a) * 1.05).normalize()));
    hastes.push(haste.translate(Math.cos(a) * 0.6, 0.66, Math.sin(a) * 0.6));
  }
  const antena = new Group();
  antena.add(malha, new Mesh(mergeGeometries(hastes.map(h => h.toNonIndexed()))!, preto));
  antena.position.set(-0.6, topo + 1.15, 0.5);
  // Virada para quem passa na trilha e um pouco para o céu.
  antena.rotation.set(0.95, 0, 0.25);
  const mastro = new Mesh(new CylinderGeometry(0.05, 0.05, 1.5, 10).translate(-0.6, topo + 0.5, 0.2), preto);
  g.add(antena, mastro);
  g.traverse(o => (o.castShadow = o.receiveShadow = true));
  return g;
}

function criarZinco(): Texture {
  return pintarTextura(semTela ? 1 : 256, semTela ? 1 : 256, (u, v) => {
    const sujo = ruido(u * 8, v * 8, 3, 8) * 0.12 + ruido(u * 40, v * 5, 4, 40) * 0.06;
    const ferrugem = limitar(ruido(u * 5, v * 5, 9, 5) * 2.4 - 1.1, 0, 1);
    const claro = 0.72 + sujo;
    return [misturar(claro, 0.5, ferrugem), misturar(claro * 1.02, 0.27, ferrugem), misturar(claro * 1.06, 0.14, ferrugem)];
  });
}

/** Vidro escuro com o reflexo do céu e das árvores e uma cortina atrás. */
function criarVidro(): Texture {
  return pintarTextura(semTela ? 1 : 128, semTela ? 1 : 128, (u, v) => {
    const cortina = Math.abs(u - 0.5) > 0.3 ? 0.18 + 0.05 * Math.sin(u * 90) : 0;
    const ceu = limitar(v * 1.3 - 0.5 + (Math.sin(u * 23) * 0.12 + Math.sin(u * 9 + 2) * 0.14), 0, 1) * 0.42;
    return [0.06 + cortina + ceu * 0.62, 0.08 + cortina * 0.95 + ceu * 0.8, 0.1 + cortina * 0.8 + ceu];
  });
}

function criarAlambrado(): Texture {
  return pintarTextura(64, 64, (u, v) => {
    const d = Math.min(Math.abs(((u + v) % 1) - 0.5), Math.abs(((u - v + 1) % 1) - 0.5));
    const fio = limitar(1.4 - d * 13, 0, 1);
    return [0.8, 0.8, 0.8, fio];
  });
}

interface Recorte {
  largo: number;
  alto: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** As placas da cabana num desenho só: letra gorda, borda e tinta gasta. */
function criarPlacas(): { material: Material; recortes: Recorte[] } {
  const PLACAS: { linhas: string[]; fundo: string; tinta: string; caixa: [number, number, number, number]; desenho?: 'et' }[] = [
    { linhas: ['DANGER', 'HIGH', 'VOLTAGE'], fundo: '#e9e6dc', tinta: '#1b1b1c', caixa: [0, 0, 256, 220] },
    { linhas: ['WELCOME', 'ALIENS'], fundo: '#e4e4de', tinta: '#141518', caixa: [256, 0, 256, 220], desenho: 'et' },
    { linhas: ['BEWARE', 'OF MAN'], fundo: '#a3211b', tinta: '#efe6d8', caixa: [0, 220, 256, 150] },
    { linhas: ['THIS IS', 'ARE', 'LAND'], fundo: '#3f7a58', tinta: '#e9efe6', caixa: [256, 220, 256, 260] },
    { linhas: ['KEEP OUT'], fundo: '#d8c65a', tinta: '#1c1a12', caixa: [0, 370, 256, 80] },
    { linhas: ['NO', 'SIGNAL'], fundo: '#7f93b8', tinta: '#f0f2f6', caixa: [0, 450, 180, 62] },
  ];
  const recortes = PLACAS.map(({ caixa: [x, y, largo, alto] }) => ({
    largo, alto, u0: x / 512, u1: (x + largo) / 512, v0: 1 - (y + alto) / 512, v1: 1 - y / 512,
  }));
  const mapa = semTela ? pintarTextura(1, 1, () => [1, 1, 1]) : new CanvasTexture(desenhar(PLACAS));
  mapa.anisotropy = 8;
  return { material: material({ map: mapa, vertexColors: true, preenche: 0.2, side: DoubleSide, shininess: 10 }), recortes };
}

function desenhar(placas: { linhas: string[]; fundo: string; tinta: string; caixa: [number, number, number, number]; desenho?: 'et' }[]): HTMLCanvasElement {
  const tela = document.createElement('canvas');
  tela.width = tela.height = 512;
  const g = tela.getContext('2d')!;
  const s = new Sorteio(3);
  for (const { linhas, fundo, tinta, caixa: [x, y, l, a], desenho } of placas) {
    g.fillStyle = fundo;
    g.fillRect(x, y, l, a);
    g.strokeStyle = tinta;
    g.lineWidth = 5;
    g.strokeRect(x + 9, y + 9, l - 18, a - 18);
    g.fillStyle = tinta;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const util = desenho ? a * 0.55 : a - 26;
    const altura = util / linhas.length;
    linhas.forEach((texto, i) => {
      g.font = `900 ${altura * 0.98}px "Arial Narrow", Arial, sans-serif`;
      const largura = g.measureText(texto).width;
      g.save();
      g.translate(x + l / 2, y + 13 + altura * (i + 0.54));
      g.scale(Math.min(1.25, (l - 36) / largura), 1);
      g.fillText(texto, 0, 0);
      g.restore();
    });
    if (desenho) {
      const [cx, cy] = [x + l / 2, y + a * 0.78];
      g.beginPath();
      g.ellipse(cx, cy - 6, 28, 33, 0, 0, TAU);
      g.fill();
      g.fillStyle = fundo;
      for (const k of [-1, 1]) {
        g.beginPath();
        g.ellipse(cx + k * 11, cy, 6, 12, k * 0.5, 0, TAU);
        g.fill();
      }
    }
    // Riscos e ferrugem nas bordas.
    for (let i = 0; i < 90; i++) {
      g.fillStyle = s.chance(0.5) ? 'rgba(60,38,20,.35)' : 'rgba(20,18,14,.22)';
      const borda = s.chance(0.6);
      const px = borda ? (s.chance(0.5) ? x + s.entre(0, 14) : x + l - s.entre(0, 14)) : x + s.entre(0, l);
      g.fillRect(px, y + s.entre(0, a), s.entre(1, borda ? 9 : 16), s.entre(1, borda ? 12 : 2.5));
    }
  }
  return tela;
}
