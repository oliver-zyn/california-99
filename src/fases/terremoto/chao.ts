import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  type IUniform,
  Mesh,
  MeshLambertMaterial,
  type Texture,
  Vector4,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { misturar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import type { Buraco } from './corredor';
import { plantaDa, type Quadra } from './quadras';
import { ONDA, onda } from './onda';
import { SOMBRA } from './materiais';
import { pintada } from './montagem';
import { CALCADA, DENTE, dente, MEIO_FIO, PAREDE, TRECHOS } from './trajeto';

export const RACHAS_POR_RUA = 4;
/** Fundura das rachas pequenas, em metros. */
export const FUNDO_DA_RACHA = 13;

/** Uma racha de uma rua: meio, meia largura, fase do serrilhado e fundura. */
export interface Racha extends Buraco {
  fundo: number;
}

const ASFALTO = /* glsl */ `
  uniform sampler2D grao;
  uniform vec4 rachas[${RACHAS_POR_RUA}];
  varying vec3 vLugar;
  varying vec2 vVia;
  varying vec2 vMundo;
  uniform float tempo;
  uniform vec4 fendidas[3];
  ${SOMBRA}
  ${DENTE}
  /** Metros até a beira da racha mais perto: negativo é o vazio. */
  float ateARacha(vec2 p) {
    float perto = 99.0;
    for (int i = 0; i < ${RACHAS_POR_RUA}; i++) {
      if (rachas[i].y <= 0.01) continue;
      perto = min(perto, abs(p.y - rachas[i].x - dente(p.x, rachas[i].z)) - rachas[i].y);
    }
    return perto;
  }`;

const VERTICE = /* glsl */ `
  uniform float tempo, forca;
  ${ONDA}
  varying vec3 vLugar;
  varying vec2 vMundo;
  varying vec2 vVia;`;

/** Metros entre os cortes do piso: mais que isso e a onda sai em quinas. */
const PASSO_DA_ONDA = 1.5;

interface Uniformes {
  [nome: string]: IUniform;
  grao: { value: Texture };
  rachas: { value: Vector4[] };
  /** Rachaduras pintadas com degrau: onde, serrilhado e inclinação. */
  fendidas: { value: Vector4[] };
}

/** `-u` no x, `d` no z: o espaço do grupo da rua. */
class Folhas {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly via: number[] = [];
  readonly i: number[] = [];

  ponto(d: number, y: number, u: number, n: readonly [number, number, number], via: readonly [number, number] = [0, 0]): number {
    this.p.push(-u, y, d);
    this.n.push(...n);
    this.via.push(...via);
    return this.p.length / 3 - 1;
  }

  geometria(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('via', new BufferAttribute(new Float32Array(this.via), 2));
    g.setIndex(this.i);
    return g;
  }
}

/** A normal vale como foi dada, mesmo com a face virada: as faces daqui não têm lado de dentro. */
const NORMAL_DADA = 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;';

function comRachas(uniformes: Uniformes, pintar: string): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide });
  m.userData['texturas'] = [uniformes.grao.value];
  m.customProgramCacheKey = () => pintar;
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, uniformes, onda);
    p.vertexShader = p.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 via;\n${VERTICE}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLugar = position;\nvVia = via;\nvMundo = (modelMatrix * vec4(position, 1.0)).xz;\ntransformed.y += ondaEm(vMundo, tempo, forca);');
    p.fragmentShader = p.fragmentShader.replace('#include <normal_fragment_begin>', NORMAL_DADA).replace('#include <common>', `#include <common>\n${ASFALTO}`).replace(
      '#include <color_fragment>',
      `vec2 aqui = vec2(-vLugar.x, vLugar.z);
      float beira = ateARacha(aqui);
      if (beira < 0.0) discard;
      vec4 fino = texture2D(grao, aqui * 0.19);
      vec4 largo = texture2D(grao, aqui * 0.027 + 0.3);
      ${pintar}
      // Perto da racha o piso está quebrado.
      float quebra = smoothstep(1.5, 0.0, beira);
      // Rachadura velha com degrau: risco preto e, de um lado só, a sombra do piso que subiu.
      for (int i = 0; i < 3; i++) {
        float longe = aqui.y - fendidas[i].x - dente(aqui.x, fendidas[i].y) * 1.7 - aqui.x * fendidas[i].z - (texture2D(grao, aqui * vec2(0.11, 0.03)).g - 0.5) * 0.5;
        float risco = smoothstep(0.022, 0.006, abs(longe) - 0.03 * largo.g * fino.g);
        float degrau = smoothstep(0.0, 0.03, longe) * smoothstep(0.16, 0.02, longe);
        float quina = smoothstep(0.0, -0.02, longe) * smoothstep(-0.05, -0.02, longe);
        diffuseColor.rgb *= (1.0 - 0.8 * risco) * (1.0 - 0.34 * degrau) * (1.0 + 0.22 * quina);
      }
      diffuseColor.rgb *= 1.0 - 0.36 * naSombra(vMundo);
      diffuseColor.rgb *= 1.0 - quebra * 0.5 * smoothstep(0.35, 0.75, fino.g + quebra * 0.25) - 0.4 * smoothstep(0.09, 0.0, beira);`,
    );
  };
  return m;
}

const NO_ASFALTO = /* glsl */ `
  // O grão some de perto: de longe ele dá corpo, colado na lente vira carpete.
  float longeDaLente = smoothstep(3.0, 14.0, length(vViewPosition));
  diffuseColor.rgb = vec3(0.315, 0.318, 0.335) * (0.95 + (fino.r - 0.5) * mix(0.05, 0.2, longeDaLente)) * (0.84 + largo.g * 0.26);
  float x = vVia.x + (fino.g - 0.5) * 0.12;
  // Marcas de roda e óleo no meio da faixa.
  diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(1.0, 0.0, abs(abs(x) - 2.4)) * largo.g;
  float gasta = 0.55 + 0.45 * smoothstep(0.2, 0.6, largo.g);
  float dupla = smoothstep(0.05, 0.032, abs(abs(x) - 0.13)) * step(vVia.y, 50.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.46, 0.27), dupla * gasta * 0.75);
  float parada = smoothstep(0.2, 0.17, abs(vVia.y - 1.4)) * step(abs(x), 6.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.57, 0.6), parada * gasta * 0.6);`;

const NA_CALCADA = /* glsl */ `
  vec2 laje = vec2(vVia.x, vVia.y) / vec2(1.55, 1.53);
  vec2 junta = abs(fract(laje) - 0.5);
  float risco = smoothstep(0.488, 0.497, max(junta.x, junta.y));
  float tom = texture2D(grao, floor(laje) * 0.137 + 0.07).g;
  diffuseColor.rgb = vec3(0.5, 0.505, 0.55) * (0.95 + fino.r * 0.08) * (0.74 + largo.g * 0.28 + tom * 0.2);
  diffuseColor.rgb *= 1.0 - risco * 0.32;
  // O meio-fio é mais claro e gasto na quina.
  float guia = step(vVia.y, 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.605, 0.64) * (0.9 + fino.r * 0.12), guia);
  if (vLugar.y < ${(CALCADA - 0.01).toFixed(3)}) diffuseColor.rgb *= 0.72 + vLugar.y * 1.2;`;

/** Calçada em volta de uma quadra: uma fita que faz a curva nas quinas redondas. */
function calcada(f: Folhas, q: Quadra): void {
  const largo = PAREDE - MEIO_FIO;
  // Pontos da parede e a direção para a rua, na ordem em que se anda pela calçada.
  const linha: { d: number; u: number; nd: number; nu: number; a: number }[] = [];
  const emU = q.frente[0] === 'u';
  const sinal = q.frente[1] === '+' ? 1 : -1;
  const parede = emU ? (sinal > 0 ? q.u1 : q.u0) : sinal > 0 ? q.d1 : q.d0;
  const [ini, fim] = emU ? [q.d0, q.d1] : [q.u0, q.u1];
  const fundo = emU ? q.u1 - q.u0 : q.d1 - q.d0;
  let andado = 0;
  const por = (ao: number, para: number, na: number, np: number) => {
    const p = emU ? { d: ao, u: para, nd: na, nu: np } : { d: para, u: ao, nd: np, nu: na };
    const ultimo = linha.at(-1);
    if (ultimo) andado += Math.hypot(p.d + p.nd * largo - ultimo.d - ultimo.nd * largo, p.u + p.nu * largo - ultimo.u - ultimo.nu * largo);
    linha.push({ ...p, a: andado });
  };
  const volta = (ao: number, para: -1 | 1, primeiro: boolean) => {
    const passos = Array.from({ length: 9 }, (_, k) => k / 8);
    // Da lateral para a frente no começo; da frente para a lateral no fim.
    for (const k of primeiro ? passos : passos.slice(1)) {
      const g = ((primeiro ? 1 - k : k) * Math.PI) / 2;
      por(ao, parede, Math.sin(g) * para, Math.cos(g) * sinal);
    }
  };
  if (q.quinas[0]) {
    por(ini, parede - sinal * fundo, -1, 0);
    volta(ini, -1, true);
  } else por(ini, parede, 0, sinal);
  const cortes = Math.max(1, Math.round((fim - ini) / PASSO_DA_ONDA));
  for (let k = 1; k <= cortes; k++) por(misturar(ini, fim, k / cortes), parede, 0, sinal);
  if (q.quinas[1]) {
    volta(fim, 1, false);
    por(fim, parede - sinal * fundo, 1, 0);
  }
  let antes: number[] | null = null;
  for (const p of linha) {
    const [bd, bu] = [p.d + p.nd * largo, p.u + p.nu * largo];
    const n = [-p.nu, 0, p.nd] as const;
    const agora = [
      f.ponto(p.d, CALCADA, p.u, [0, 1, 0], [p.a, largo]),
      f.ponto(bd, CALCADA, bu, [0, 1, 0], [p.a, 0]),
      f.ponto(bd, CALCADA, bu, n, [p.a, 0]),
      f.ponto(bd, -0.02, bu, n, [p.a, 0]),
    ];
    if (antes) {
      for (const [a, b] of [[0, 1], [2, 3]] as const) f.i.push(antes[a]!, antes[b]!, agora[b]!, antes[a]!, agora[b]!, agora[a]!);
    }
    antes = agora;
  }
}

/** Paredes de terra em camadas e a lava no fundo. A largura abre na placa de vídeo. */
function paredes(uniforme: { value: Vector4 }, alcance: number, pedra: Texture, relevo: Texture): Mesh {
  const [colunas, linhas] = [Math.round(alcance * 5.5), 10];
  const p: number[] = [];
  const n: number[] = [];
  const uv: number[] = [];
  const beira: number[] = [];
  const indices: number[] = [];
  const s = new Sorteio(77);
  for (const lado of [-1, 1]) {
    const base = p.length / 3;
    for (let j = 0; j <= linhas; j++) {
      for (let i = 0; i <= colunas; i++) {
        const u = misturar(-alcance, alcance, i / colunas);
        p.push(-u, 0, 0);
        n.push(0, 0, -lado);
        // A primeira fila é uma aba embaixo do piso: tapa o vão nas pontas dos dentes.
        const t = Math.max(0, j - 1) / (linhas - 1);
        uv.push(u, t);
        // Saliência de cada camada: degraus que não alcançam o meio.
        beira.push(lado, t, j === 0 ? 9 : j < 3 ? 0 : s.entre(-0.5, 0.35) * (0.5 + 0.5 * Math.sin(j * 2.1 + u * 0.35)));
      }
    }
    for (let j = 0; j < linhas; j++) {
      for (let i = 0; i < colunas; i++) {
        const a = base + j * (colunas + 1) + i;
        indices.push(a, a + 1, a + colunas + 1, a + 1, a + colunas + 2, a + colunas + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('beira', new BufferAttribute(new Float32Array(beira), 3));
  g.setIndex(indices);
  const m = new MeshLambertMaterial({ map: pedra, side: DoubleSide });
  m.userData['texturas'] = [relevo];
  m.onBeforeCompile = c => {
    c.uniforms['racha'] = uniforme;
    Object.assign(c.uniforms, onda);
    c.uniforms['relevo'] = { value: relevo };
    c.vertexShader = c.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 beira;\nuniform vec4 racha;\nuniform float tempo, forca;\nvarying vec3 vRocha;\nvarying float vLado;\nvarying float vDobra;\n${ONDA}\n${DENTE}`)
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        float desce = beira.y * racha.w;
        float aperta = smoothstep(0.0, 1.0, beira.y);
        transformed.y = -desce - (beira.z > 5.0 ? 0.02 : 0.03);
        transformed.z = racha.x + dente(-position.x, racha.z) + beira.x * max(0.0, racha.y * (1.0 - aperta * 0.45) + (beira.z > 5.0 ? 0.45 : beira.z * min(1.0, racha.y * 0.4) + 0.05));
        transformed.y += ondaEm((modelMatrix * vec4(transformed.x, 0.0, transformed.z, 1.0)).xz, tempo, forca) * (1.0 - beira.y);
        vRocha = vec3(-position.x, desce, beira.y);
        vLado = beira.x;
        // Inclinação da dobra: um lado de cada dente pega luz e o outro fica na sombra.
        vDobra = (dente(-position.x + 0.25, racha.z) - dente(-position.x - 0.25, racha.z)) * 2.0 * beira.x;`,
      )
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(-position.x * 0.11 + beira.x * 0.3, beira.y * racha.w * 0.12);');
    c.fragmentShader = c.fragmentShader
      .replace('#include <normal_fragment_begin>', NORMAL_DADA)
      .replace('#include <common>', '#include <common>\nuniform sampler2D relevo;\nvarying vec3 vRocha;\nvarying float vLado;\nvarying float vDobra;\nuniform vec4 racha;')
      .replace(
        '#include <color_fragment>',
        `vec3 alto = texture2D(relevo, vMapUv).xyz * 2.0 - 1.0;
        float luzDeCima = 0.55 + 0.75 * alto.y + 0.35 * alto.x;
        float grande = step(20.0, racha.w);
        diffuseColor.rgb *= mix(vec3(0.4, 0.36, 0.33), vec3(0.95, 0.8, 0.56), grande) * luzDeCima;
        diffuseColor.rgb *= clamp(1.0 + vDobra * mix(0.5, 0.75, grande), 0.28, 1.75);
        // Por cima: a camada preta do asfalto e a base de concreto.
        float tremido = (alto.x + alto.y) * 0.03;
        if (vRocha.y < 0.62 + tremido) diffuseColor.rgb = vec3(0.24, 0.235, 0.24) * (0.7 + 0.4 * alto.y + 0.2);
        if (vRocha.y < 0.22 + tremido) diffuseColor.rgb = vec3(0.11, 0.112, 0.125);
        float funda = smoothstep(0.1, 0.85, vRocha.z);
        diffuseColor.rgb *= 1.0 - 0.86 * funda;`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight += vec3(1.0, 0.34, 0.05) * pow(vRocha.z, racha.w > 20.0 ? 9.0 : 7.0) * 0.5;\n#include <opaque_fragment>');
  };
  const malha = new Mesh(g, m);
  malha.frustumCulled = false;
  return malha;
}

/** Canos partidos, conduítes e ferros da laje que sobram na parede de um lado da racha. */
function canos(lado: -1 | 1, { fase, fundo }: Racha, alcance: number): BufferGeometry {
  const s = new Sorteio(Math.round(Math.abs(fase) * 100) + lado + 5);
  const partes: BufferGeometry[] = [];
  const tubo = (u: number, y: number, raio: number, sai: number, torce: number, cor: string) => {
    // Metade fica enterrada; a ponta solta cede um pouco para baixo.
    const g = new CylinderGeometry(raio, raio, sai * 2, raio > 0.05 ? 12 : 5, 1, raio > 0.05).rotateX(Math.PI / 2 + lado * -0.16).rotateY(torce);
    partes.push(pintada(g.translate(-u, y, dente(u, fase) + lado * 0.12), cor));
  };
  const grande = fundo > 20 ? 1.7 : 1;
  for (let u = -alcance; u < alcance; u += s.entre(1.6, 3.4)) tubo(u, -s.entre(0.7, 2.6) * grande, s.entre(0.07, 0.19) * grande, s.entre(0.35, 0.8) * grande, s.entre(-0.35, 0.35), s.escolher(['#4b4f5c', '#5d3a2a', '#33363f', '#6b6f7c']));
  for (let u = -alcance; u < alcance; u += s.entre(0.35, 0.9)) tubo(u, -s.entre(0.1, 0.2), 0.014 * grande, s.entre(0.14, 0.42), s.entre(-0.7, 0.7), '#2a1d19');
  return mergeGeometries(partes);
}

/** O chão de uma rua: asfalto, calçadas e rachas que abrem. Fica no espaço do grupo da rua. */
export class Chao extends Group {
  readonly rachas: Racha[] = [];
  readonly #uniformes: Uniformes;
  readonly #abertas: { malha: Mesh; lava: Mesh; canos: Mesh[]; uniforme: { value: Vector4 } }[] = [];

  constructor(rua: number, texturas: { grao: Texture; pedra: Texture; relevo: Texture; lava: (fundo: number) => Mesh['material'] }, rachas: readonly Racha[]) {
    super();
    const comprida = TRECHOS[rua]!.rua.comprimento;
    this.#uniformes = {
      grao: { value: texturas.grao },
      rachas: { value: Array.from({ length: RACHAS_POR_RUA }, () => new Vector4()) },
      fendidas: { value: [0.17, 0.5, 0.82].map((k, i) => new Vector4(comprida * k + rua * 5, 1.3 + rua * 2.7 + i * 1.9, (i - 1) * 0.34, 0)) },
    };
    const { quadras, asfaltos } = plantaDa(rua);
    const f = new Folhas();
    for (const a of asfaltos) {
      const cruza = a.ao === null;
      const via = (d: number, u: number): [number, number] =>
        cruza ? [u + 40, 99] : a.ao === 'd' ? [u, Math.min(d - a.d0, a.d1 - d)] : [d - (a.d0 + a.d1) / 2, Math.min(u - a.u0, a.u1 - u)];
      // Cortado nos dois sentidos: a onda vem ora ao longo da rua, ora de lado.
      const cortes = (largo: number) => Math.max(1, Math.round(largo / PASSO_DA_ONDA));
      const [nd, nu] = [cortes(a.d1 - a.d0), cortes((a.u1 - a.u0) / 1.5)];
      const nos = Array.from({ length: (nd + 1) * (nu + 1) }, (_, k) => {
        const [d, u] = [misturar(a.d0, a.d1, Math.floor(k / (nu + 1)) / nd), misturar(a.u0, a.u1, (k % (nu + 1)) / nu)];
        return f.ponto(d, 0, u, [0, 1, 0], via(d, u));
      });
      for (let i = 0; i < nd; i++) {
        for (let j = 0; j < nu; j++) {
          const p = i * (nu + 1) + j;
          f.i.push(nos[p]!, nos[p + nu + 1]!, nos[p + nu + 2]!, nos[p]!, nos[p + nu + 2]!, nos[p + 1]!);
        }
      }
    }
    const asfalto = new Mesh(f.geometria(), comRachas(this.#uniformes, NO_ASFALTO));
    const c = new Folhas();
    for (const q of quadras) {
      if (!q.fecho) calcada(c, q);
      // Embaixo dos prédios: entre duas torres redondas não se vê o céu por baixo.
      const [p0, p1, p2, p3] = ([[q.d0, q.u0], [q.d1, q.u0], [q.d1, q.u1], [q.d0, q.u1]] as const).map(([d, u]) => c.ponto(d, CALCADA - 0.01, u, [0, 1, 0], [d, 2])) as [number, number, number, number];
      c.i.push(p0, p1, p2, p0, p2, p3);
    }
    const passeio = new Mesh(c.geometria(), comRachas(this.#uniformes, NA_CALCADA));
    asfalto.receiveShadow = passeio.receiveShadow = true;
    this.add(asfalto, passeio);

    for (const r of rachas) {
      this.rachas.push(r);
      const uniforme = { value: new Vector4() };
      // A fenda passa por baixo dos prédios: de cima não se vê o fim dela.
      const alcance = r.fundo > 20 ? 80 : PAREDE + 5;
      const malha = paredes(uniforme, alcance, texturas.pedra, texturas.relevo);
      const lava = new Mesh(new PlanoDeitado(alcance * 2, 1), texturas.lava(r.fundo));
      const ferro = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
      const pontas = ([-1, 1] as const).map(lado => new Mesh(canos(lado, r, Math.min(alcance, 16)), ferro));
      this.#abertas.push({ malha, lava, canos: pontas, uniforme });
      this.add(malha, lava, ...pontas);
    }
    this.atualizar();
  }

  /** Leva as rachas para a placa de vídeo. */
  atualizar(): void {
    this.rachas.forEach((r, i) => {
      const { malha, lava, canos, uniforme } = this.#abertas[i]!;
      uniforme.value.set(r.s, r.meia, r.fase, r.fundo);
      this.#uniformes.rachas.value[i]!.copy(uniforme.value);
      malha.visible = lava.visible = r.meia > 0.01;
      canos.forEach((c, j) => {
        c.position.z = r.s + (j ? 1 : -1) * r.meia;
        // Com a racha ainda estreita, os canos de um lado furariam o outro.
        c.visible = r.meia > 0.75;
      });
      lava.position.set(0, -r.fundo + 0.4, r.s);
      lava.scale.z = r.meia * 2 + 3;
    });
  }
}

class PlanoDeitado extends BufferGeometry {
  constructor(largo: number, fundo: number) {
    super();
    const [x, z] = [largo / 2, fundo / 2];
    this.setAttribute('position', new BufferAttribute(new Float32Array([-x, 0, -z, -x, 0, z, x, 0, z, x, 0, -z]), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), 2));
    this.setIndex([0, 1, 2, 0, 2, 3]);
  }
}
