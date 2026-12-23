import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  type IUniform,
  InstancedMesh,
  Matrix4,
  InstancedBufferAttribute,
  MeshDepthMaterial,
  MeshPhongMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { corDaPetala, pontoDaPetala } from './planta';

export interface Arvore {
  x: number;
  z: number;
  raio: number;
  /** Brota no caminho quando o jogador chega perto, em vez de nascer com a mata. */
  broto?: true;
}
export interface Espinheiro {
  x: number;
  z: number;
  raio: number;
}
export interface Lugar {
  x: number;
  z: number;
  altura: number;
}
export interface Mata {
  arvores: (Arvore & { forma: number; giro: number; escala: number })[];
  espinheiros: Espinheiro[];
  estrelas: Lugar[];
  /** A estrela que acaba a fase. */
  ultima: Lugar;
}

/** Fim do caminho, em metros. Ele cai perto de z = 0. */
export const FIM = 132;
/** Até onde se pode andar. A mata passa disso para todos os lados. */
export const LIMITES = { x: 42, z0: -16, z1: FIM + 9 };
/** Trecho sem perigo, em que a câmera corre de lado. */
export const SOSSEGO = { de: 62, ate: 76 };
const FOLGA_DO_CAMINHO = 2.7;

/** Caminho sempre livre entre os troncos, que serpenteia até a última estrela. */
export function caminho(z: number, semente: number): number {
  return ruido(z / 31, 4.7, semente + 60) * 17 * degrau(14, 50, z);
}

export function sortearMata(semente: number): Mata {
  const s = new Sorteio(semente * 23 + 11);
  // Perigos em fila, um de cada vez: espinheiro ao lado do caminho ou broto que nasce no meio dele.
  const espinheiros: Espinheiro[] = [];
  const brotos: { x: number; z: number }[] = [];
  let vez = s.inteiro(0, 1);
  for (let z = 33; z < FIM - 12; z += s.entre(8.5, 11.5)) {
    if (z > SOSSEGO.de - 4 && z < SOSSEGO.ate + 13) continue;
    const lado = s.chance(0.5) ? 1 : -1;
    if (vez++ % 2) espinheiros.push({ x: caminho(z, semente) + lado * s.entre(1, 2), z, raio: s.entre(0.85, 1.15) });
    else brotos.push({ x: caminho(z, semente) + lado * s.entre(0.5, 1), z });
  }

  // A estrela do meio fica do lado livre do perigo mais próximo: mostra por onde passar.
  const [perto] = [...espinheiros, ...brotos].sort((a, b) => Math.abs(a.z - 97) - Math.abs(b.z - 97));
  const foge = perto && Math.abs(perto.z - 97) < 5 ? -1.6 * Math.sign(perto.x - caminho(perto.z, semente)) : 0;
  const desvio = (s.chance(0.5) ? 1 : -1) * s.entre(4.2, 5.4);
  const estrelas: Lugar[] = [
    // Fora do caminho, numa clareira: quem quer desvia.
    { x: caminho(44, semente) + desvio, z: 44, altura: 1.2 },
    { x: caminho(97, semente) + foge, z: 97, altura: 1.3 },
  ];

  const arvores: Mata['arvores'] = [];
  const celulas = new Map<string, Arvore[]>();
  const casa = (n: number) => Math.floor(n / 5);
  const livre = (x: number, z: number, folga: number) => {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const a of celulas.get(`${casa(x) + i},${casa(z) + j}`) ?? []) if (Math.hypot(a.x - x, a.z - z) < folga) return false;
      }
    }
    return true;
  };
  const plantar = (x: number, z: number, escala: number, broto?: true) => {
    const arvore = { x, z, raio: 0.72 * escala, forma: s.inteiro(0, 2), giro: s.entre(0, TAU), escala, ...(broto && { broto }) };
    arvores.push(arvore);
    const chave = `${casa(x)},${casa(z)}`;
    celulas.set(chave, [...(celulas.get(chave) ?? []), arvore]);
  };
  for (const { x, z } of brotos) plantar(x, z, 0.8, true);
  for (let n = 0; n < 6400 && arvores.length < 760; n++) {
    const z = s.entre(LIMITES.z0 - 34, FIM + 48);
    const x = caminho(z, semente) + s.entre(-1, 1) * 56;
    const doCaminho = Math.abs(x - caminho(z, semente));
    // Onde ele cai e se levanta sobra uma clareira para a câmera.
    if (Math.hypot(x, z) < 4.6 || (z > 0 && z < FIM + 5 && doCaminho < FOLGA_DO_CAMINHO + 0.4)) continue;
    // Perto do caminho a mata fecha; longe dele, basta tapar o fundo.
    if (!livre(x, z, doCaminho < 20 ? 3.8 : 5)) continue;
    if (Math.hypot(x - caminho(FIM, semente), z - FIM) < 4.5 || Math.hypot(x - estrelas[0]!.x, z - estrelas[0]!.z) < 3) continue;
    plantar(x, z, s.entre(0.65, 1.35));
  }
  return { arvores, espinheiros, estrelas, ultima: { x: caminho(FIM, semente), z: FIM, altura: 1.28 } };
}

type Peca = { p: number[]; n: number[]; c: number[]; i: number[] };

function fechar({ p, n, c, i }: Peca): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  g.setIndex(i);
  return g;
}

/** Talo grosso e torto, com quinas arredondadas: a mata é o canteiro visto por uma formiga. */
function talo(inclina: number, rumo: number, altura: number, raio: number, semente: number): { g: BufferGeometry; em: (t: number) => Vector3 } {
  const lados = 11;
  const aneis = 13;
  const em = (t: number) => {
    const fora = inclina * t ** 1.4 + 0.35 * Math.sin(t * 4 + semente);
    return new Vector3(Math.sin(rumo) * fora, altura * t - 0.3, Math.cos(rumo) * fora);
  };
  const peca: Peca = { p: [], n: [], c: [], i: [] };
  for (let j = 0; j <= aneis; j++) {
    const t = j / aneis;
    const meio = em(t);
    const grosso = raio * (0.5 + 0.5 * (1 - t) ** 1.3 + 0.55 * Math.exp(-t * 14)) * (1 + 0.14 * Math.sin(t * 9 + semente * 2));
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * TAU;
      const r = grosso * (1 + 0.12 * Math.cos(a * 5 + t * 3) + 0.05 * ruido(i * 1.3, j * 0.8, semente));
      peca.p.push(meio.x + Math.sin(a) * r, meio.y, meio.z + Math.cos(a) * r);
      const quina = -0.45 * Math.sin(a * 5 + t * 3);
      peca.n.push(Math.sin(a) * 1 + Math.cos(a) * quina * 0.4, 0.12, Math.cos(a) - Math.sin(a) * quina * 0.4);
      const k = (0.6 + 0.4 * Math.cos(a * 5 + t * 3)) * (0.75 + 0.6 * t);
      peca.c.push(0.034 * k, 0.062 * k, 0.026 * k);
      if (j === aneis || i === lados) continue;
      const b = j * (lados + 1) + i;
      peca.i.push(b, b + 1, b + lados + 1, b + 1, b + lados + 2, b + lados + 1);
    }
  }
  return { g: fechar(peca), em };
}

/** Folha larga e pontuda, que sai do talo e pende. Metros. */
function folhona(s: Sorteio, de: Vector3, rumo: number, comprido: number): BufferGeometry {
  const linhas = 9;
  const peca: Peca = { p: [], n: [], c: [], i: [] };
  const [dx, dz] = [Math.sin(rumo), Math.cos(rumo)];
  const sobe = s.entre(0.1, 0.75);
  const cai = s.entre(0.9, 1.6);
  const largo = comprido * s.entre(0.17, 0.25);
  const claro = s.entre(0.6, 1.25);
  const torce = s.entre(-0.8, 0.8);
  for (let j = 0; j <= linhas; j++) {
    const t = j / linhas;
    const fora = comprido * t * (1 - 0.3 * t);
    const y = de.y + comprido * (sobe * t - cai * t * t * 0.75);
    const inclina = (sobe - 1.5 * cai * t) / Math.max(0.35, 1 - 0.6 * t);
    const meia = largo * (Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.1)) ** 0.85 + 0.01);
    for (let i = -2; i <= 2; i++) {
      const u = i / 2;
      const lado = u * meia;
      const giro = torce * t;
      const veia = 0.03 * comprido * Math.cos(t * 26 - Math.abs(u) * 5) * Math.abs(u) * 0.12;
      peca.p.push(de.x + dx * fora + dz * lado * Math.cos(giro), y + Math.abs(u) * meia * 0.35 + lado * Math.sin(giro) + veia, de.z + dz * fora - dx * lado * Math.cos(giro));
      const onda = 0.22 * Math.sin(t * 26 - Math.abs(u) * 5);
      peca.n.push(-dx * (inclina + onda) + dz * -u * 0.4, 1, -dz * (inclina + onda) + dx * u * 0.4);
      const k = claro * (i === 0 ? 1.5 : 0.85 + 0.25 * Math.abs(u)) * (0.75 + 0.35 * t);
      peca.c.push(0.07 * k, 0.33 * k, 0.1 * k);
      if (j === linhas || i === 2) continue;
      const b = j * 5 + i + 2;
      peca.i.push(b, b + 1, b + 5, b + 1, b + 6, b + 5);
    }
  }
  return fechar(peca);
}

/** Papoula gigante na ponta do talo: a mata é o próprio canteiro, visto por uma formiga. */
function florDoAlto(s: Sorteio, em: Vector3): BufferGeometry {
  const peca: Peca = { p: [], n: [], c: [], i: [] };
  const [raio, abre, tomba] = [s.entre(0.6, 0.85), s.entre(0.1, 0.7), s.entre(-0.5, 0.5)];
  const [tom, gira] = [s.valor(), s.entre(0, TAU)];
  const N = 5;
  for (let k = 0; k < 4; k++) {
    const dentro = k % 2 === 1;
    const petala = { raio, alto: raio * 1.8, abre, dentro, meio: gira + (k / 4) * TAU, acaso: gira * 3 + k * 2.1 };
    const inicio = peca.p.length / 3;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const v = j / (N - 1);
        const { p, n } = pontoDaPetala(petala, (i / (N - 1)) * 2 - 1, v);
        peca.p.push(em.x + p[0] + tomba * p[1], em.y + p[1] - 0.1, em.z + p[2]);
        peca.n.push(...n);
        peca.c.push(...corDaPetala(tom, v, dentro));
        const b = inicio + j * N + i;
        if (i < N - 1 && j < N - 1) peca.i.push(b, b + 1, b + N, b + 1, b + N + 1, b + N);
      }
    }
  }
  return fechar(peca);
}

function criarForma(n: number): BufferGeometry {
  const s = new Sorteio(n * 41 + 5);
  const partes: BufferGeometry[] = [];
  // Em geral dois talos saem do mesmo pé, abertos em V.
  const talos = n === 1 ? 1 : 2;
  for (let k = 0; k < talos; k++) {
    const altura = s.entre(11, 15);
    const rumo = k * Math.PI + s.entre(-0.4, 0.4);
    const { g, em } = talo(talos === 1 ? 0.8 : s.entre(1.4, 2.8), rumo, altura, k ? 0.52 : 0.86, n * 7 + k);
    partes.push(g, florDoAlto(s, em(1)));
    const folhas = 9;
    for (let f = 0; f < folhas; f++) {
      const t = 0.22 + 0.76 * ((f + s.valor() * 0.7) / folhas);
      partes.push(folhona(s, em(t), f * 2.4 + s.entre(-0.4, 0.4), misturar(1.7, 4.2, degrau(0.22, 0.8, t))));
    }
  }
  return mergeGeometries(partes);
}

/** Relógio da mata e hora em que cada pé nasce. */
const NUNCA = 1e6;
/** Segundos até o talo chegar em cima e até engrossar de vez. */
const SUBIR = 1.05;
export const ENGROSSAR = 1.6;

const BROTAR = {
  comum: /* glsl */ `attribute float nasce, novo;\nuniform float relogio;\nvarying float vNovo;`,
  // Primeiro sobe fino, depois engrossa e abre as folhas.
  crescer: /* glsl */ `
    float idade = relogio - nasce;
    float sobe = 1.0 - pow(1.0 - clamp(idade / ${SUBIR.toFixed(2)}, 0.0, 1.0), 3.0);
    // O broto do caminho engrossa logo: quem vem correndo precisa vê-lo.
    float grosso = smoothstep(0.15 * (1.0 - novo), mix(${ENGROSSAR.toFixed(2)}, 0.45, novo), idade);
    vNovo = novo;
    sobe *= 1.0 + 0.05 * sin(idade * 7.0) * exp(-idade * 1.6);
    transformed.xz *= mix(0.1, 1.0, grosso);
    transformed.y = idade <= 0.0 ? -2.0 : transformed.y * sobe - 0.4 * (1.0 - sobe);`,
};

/** Some em pontinhos o que fica entre a câmera e o jogador. Com `relogio`, a malha também brota do chão. */
function comSumico(material: MeshPhongMaterial, foco: IUniform<Vector3>, relogio?: IUniform<number>): MeshPhongMaterial {
  material.customProgramCacheKey = () => `flores-sumico-${!!relogio}`;
  material.onBeforeCompile = p => {
    p.uniforms['foco'] = foco;
    if (relogio) {
      p.uniforms['relogio'] = relogio;
      p.vertexShader = p.vertexShader
        .replace('#include <common>', `#include <common>\n${BROTAR.comum}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BROTAR.crescer}`);
    }
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLugar;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLugar = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLugar;\nuniform vec3 foco;')
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        vec3 linha = foco - cameraPosition;
        float ate = clamp(dot(vLugar - cameraPosition, linha) / dot(linha, linha), 0.0, 1.0);
        float fora = distance(vLugar, cameraPosition + linha * ate);
        float some = (1.0 - smoothstep(0.35, 0.95, fora)) * (1.0 - smoothstep(0.7, 0.95, ate));
        float grade = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        if (some > grade) discard;`,
      );
    // No alto a luz atravessa as folhas; embaixo é quase preto.
    if (relogio) p.fragmentShader = p.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * max(smoothstep(3.5, 11.0, vLugar.y) * 0.75, vNovo * 0.4);')
        .replace('#include <common>', '#include <common>\nvarying float vNovo;');
  };
  return material;
}

/** A mata inteira. Nada existe até `nascer`. */
export class Floresta extends Group {
  readonly #relogio = { value: 0 };
  readonly #nasce: InstancedBufferAttribute[] = [];
  /** Hora em que cada pé de `mata.arvores` nasce, na mesma ordem. */
  readonly #horas: Float32Array;
  readonly #lugar: { forma: number; i: number }[] = [];

  constructor(
    private readonly mata: Mata,
    foco: IUniform<Vector3>,
  ) {
    super();
    this.#horas = new Float32Array(mata.arvores.length).fill(NUNCA);
    const material = comSumico(new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, shininess: 26, specular: '#0d1a0c' }), foco, this.#relogio);
    // A sombra cresce junto com o pé.
    const sombra = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
    sombra.customProgramCacheKey = () => 'flores-sombra-que-brota';
    sombra.onBeforeCompile = p => {
      p.uniforms['relogio'] = this.#relogio;
      p.vertexShader = p.vertexShader
        .replace('#include <common>', `#include <common>\n${BROTAR.comum}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BROTAR.crescer}`);
    };
    const m = new Matrix4();
    const q = new Quaternion();
    const cima = new Vector3(0, 1, 0);
    const cor = new Color();
    for (let forma = 0; forma < 3; forma++) {
      const destas = mata.arvores.filter(a => a.forma === forma);
      const malha = new InstancedMesh(criarForma(forma), material, destas.length);
      malha.customDepthMaterial = sombra;
      const nasce = new InstancedBufferAttribute(new Float32Array(destas.length).fill(NUNCA), 1);
      malha.geometry.setAttribute('nasce', nasce);
      malha.geometry.setAttribute('novo', new InstancedBufferAttribute(Float32Array.from(destas, a => (a.broto ? 1 : 0)), 1));
      this.#nasce.push(nasce);
      destas.forEach((a, i) => {
        malha.setMatrixAt(i, m.compose(new Vector3(a.x, 0, a.z), q.setFromAxisAngle(cima, a.giro), new Vector3(a.escala, a.escala, a.escala)));
        // O broto é novo: verde vivo, para se destacar dos troncos quase pretos.
        malha.setColorAt(i, a.broto ? cor.setRGB(2.4, 2.7, 1.2) : cor.setScalar(0.7 + 0.5 * ((i * 0.618) % 1)));
      });
      malha.frustumCulled = false;
      malha.castShadow = malha.receiveShadow = true;
      this.add(malha);
    }
    const contagem = [0, 0, 0];
    for (const { forma } of mata.arvores) this.#lugar.push({ forma, i: contagem[forma]!++ });
    this.add(criarEspinheiros(mata.espinheiros, foco));
    this.visible = false;
  }

  #marcar(k: number, hora: number): void {
    this.#horas[k] = hora;
    const { forma, i } = this.#lugar[k]!;
    this.#nasce[forma]!.setX(i, hora);
    this.#nasce[forma]!.needsUpdate = true;
  }

  /** A mata toda brota em volta do ponto, de longe para perto. Os do caminho esperam. */
  nascer(x: number, z: number): void {
    this.visible = true;
    this.mata.arvores.forEach((a, k) => {
      if (a.broto) return;
      const d = Math.hypot(a.x - x, a.z - z);
      this.#marcar(k, this.#relogio.value + 0.75 * (1 - degrau(5, 26, d)) + ((k * 0.618) % 1) * 0.5);
    });
  }

  /** Um pé só, no caminho. */
  brotar(k: number, espera: number): void {
    this.#marcar(k, this.#relogio.value + espera);
  }

  /** Segundos desde que o pé saiu do chão: negativo se ainda não saiu. */
  idade(k: number): number {
    return this.#relogio.value - this.#horas[k]!;
  }

  andar(dt: number): void {
    this.#relogio.value += dt;
  }
}

/** Ramos secos enrolados, com espinhos claros: contrastam com o verde para dar tempo de desviar. */
function criarEspinheiros(lista: readonly Espinheiro[], foco: IUniform<Vector3>): InstancedMesh {
  const s = new Sorteio(9);
  const partes: BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const peca: Peca = { p: [], n: [], c: [], i: [] };
    const passos = 26;
    const [fase, sobe, raio] = [s.entre(0, TAU), s.entre(0.3, 0.62), s.entre(0.45, 0.95)];
    const em = (t: number) => {
      const a = fase + t * 4.6;
      const r = raio * (1 - 0.45 * t) * (1 + 0.15 * Math.sin(t * 19 + k));
      return new Vector3(Math.sin(a) * r, 0.02 + sobe * Math.sin(t * Math.PI) ** 0.8 + 0.12 * fractal(t * 5, k, 2, 3), Math.cos(a) * r);
    };
    for (let j = 0; j <= passos; j++) {
      const c = em(j / passos);
      const grosso = 0.032 * (1 - 0.6 * (j / passos));
      for (let i = 0; i <= 5; i++) {
        const a = (i / 5) * TAU;
        peca.p.push(c.x + Math.sin(a) * grosso, c.y + Math.cos(a) * grosso, c.z);
        peca.n.push(Math.sin(a), Math.cos(a), 0);
        peca.c.push(0.62, 0.36, 0.27);
        if (j === passos || i === 5) continue;
        const b = j * 6 + i;
        peca.i.push(b, b + 1, b + 6, b + 1, b + 7, b + 6);
      }
      if (j % 2) continue;
      const a = s.entre(0, TAU);
      const ponta = new Vector3(Math.sin(a), s.entre(0.2, 1), Math.cos(a)).normalize();
      const base = peca.p.length / 3;
      const lado = new Vector3(ponta.z, 0, -ponta.x).multiplyScalar(0.018);
      for (const v of [c.clone().add(lado), c.clone().sub(lado), c.clone().addScaledVector(ponta, 0.13)]) {
        peca.p.push(v.x, v.y, v.z);
        peca.n.push(ponta.x, ponta.y, ponta.z);
        peca.c.push(0.95, 0.85, 0.7);
      }
      peca.i.push(base, base + 1, base + 2);
    }
    partes.push(fechar(peca));
  }
  const material = comSumico(new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, shininess: 20, specular: '#332a22', emissive: '#2c1710' }), foco);
  const malha = new InstancedMesh(mergeGeometries(partes), material, Math.max(1, lista.length));
  const m = new Matrix4();
  lista.forEach((e, i) => malha.setMatrixAt(i, m.makeScale(e.raio, limitar(e.raio, 0.8, 1), e.raio).setPosition(e.x, 0, e.z)));
  malha.frustumCulled = false;
  malha.castShadow = true;
  return malha;
}
