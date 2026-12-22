import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../motor/sorteio';

export type Tipo = 'dirigivel' | 'aviao' | 'passaros' | 'cavalo';

export interface Perigo {
  tipo: Tipo;
  /** Altitude em que o jogador passa por ele. */
  y: number;
  x: number;
  z: number;
  /** Rumo em radianos: 0 é +Z. */
  rumo: number;
}
export interface Ceu {
  perigos: Perigo[];
  estrelas: { x: number; y: number; z: number }[];
  nuvens: { x: number; y: number; z: number; tamanho: number }[];
}

/** Altura em que o jogador assume o comando. */
export const TOPO = 765;
/** Raio do poço de ar em que o jogador se move. */
export const RAIO_DO_POCO = 34;
/** Meias-medidas do dirigível: comprimento e grossura. */
export const DIRIGIVEL = { meio: 31, raio: 8.2 };
export const ALCANCE_DO_BANDO = 4.4;
/** Quanto do cavalo alado machuca, em volta do lombo. */
export const ALCANCE_DO_CAVALO = 4.2;

/** Altura em que o chão sai da névoa. Acima dela só se vê céu. */
export const NEVOA = 325;
/** Trechos sem perigo, em altura, em que a câmera muda de lugar. */
export const PLANOS = {
  rosto: { de: 566, ate: 512 },
  costas: { de: NEVOA + 48, ate: NEVOA },
};

/** Caminho livre pelo céu, que o piloto segue: ninguém nasce em cima dele. */
export function livre(y: number, semente: number, alvo: Vector2): Vector2 {
  const a = y / 76 + semente * 1.7;
  const r = 13 + 6 * Math.sin(y / 171 + semente);
  return alvo.set(Math.sin(a) * r, Math.cos(a * 0.83) * r);
}

export function sortearCeu(semente: number): Ceu {
  const s = new Sorteio(semente * 19 + 3);
  const perigos: Perigo[] = [];
  const p = new Vector2();
  const antes = new Vector2();
  // Poucos, um de cada vez, e um dirigível só. Entre os grupos sobra céu para trocar de câmera.
  const alto: Tipo[] = s.chance(0.5) ? ['aviao', 'passaros', 'cavalo'] : ['cavalo', 'aviao', 'passaros'];
  const baixo: Tipo[] = s.chance(0.5) ? ['passaros', 'aviao', 'cavalo'] : ['aviao', 'passaros', 'aviao'];
  const fila: [number, Tipo][] = [
    ...alto.map((tipo, i): [number, Tipo] => [692 - i * 41, tipo]),
    [452, 'dirigivel'],
    [408, s.escolher(['aviao', 'cavalo'] as const)],
    ...baixo.map((tipo, i): [number, Tipo] => [258 - i * 38, tipo]),
  ];
  for (const [altura, tipo] of fila) {
    const y = altura + s.entre(-4, 4);
    livre(y, semente, p);
    // Por onde o caminho livre passava um segundo antes: quem fica parado bate.
    livre(y + 41, semente, antes);
    const para = Math.atan2(antes.x - p.x, antes.y - p.y) + s.entre(-0.25, 0.25);
    const longe = tipo === 'dirigivel' ? 15 : tipo === 'aviao' ? s.entre(12.5, 15) : s.entre(9.5, 13);
    const [x, z] = [p.x + Math.sin(para) * longe, p.y + Math.cos(para) * longe];
    const rumo = tipo === 'dirigivel' ? para + Math.PI / 2 + s.entre(-0.25, 0.25) : para + (s.chance(0.5) ? 1 : -1) * Math.PI * 0.5 + s.entre(-0.3, 0.3);
    perigos.push({ tipo, x, y, z, rumo });
  }
  const estrelas = [610, 430, 220].map(y => {
    livre(y, semente, p);
    return { x: p.x + s.entre(-2, 2), y, z: p.y + s.entre(-2, 2) };
  });
  const nuvens: Ceu['nuvens'] = [];
  // Fiapos soltos dão a velocidade; os últimos são a névoa que ele fura antes de ver o chão.
  for (let i = 0; i < 16; i++) {
    const a = s.entre(0, TAU);
    const naNevoa = i > 10;
    const r = naNevoa ? s.entre(4, 24) : s.entre(9, 46);
    nuvens.push({ x: Math.sin(a) * r, y: naNevoa ? NEVOA + s.entre(-6, 14) : s.entre(NEVOA + 40, TOPO - 60), z: Math.cos(a) * r, tamanho: s.entre(7, 15) });
  }
  return { perigos, estrelas, nuvens };
}

export function pintada(g: BufferGeometry, cor: string): BufferGeometry {
  const solta = g.index ? g.toNonIndexed() : g;
  solta.deleteAttribute('uv');
  const c = new Color(cor);
  const cores = new Float32Array(solta.attributes['position']!.count * 3);
  for (let i = 0; i < cores.length; i += 3) c.toArray(cores, i);
  solta.setAttribute('color', new BufferAttribute(cores, 3));
  return solta;
}

/** Dirigível de gomos com painel verde-água, estrela e listras. Bico em +Z. */
export function criarDirigivel(): Group {
  const { meio, raio } = DIRIGIVEL;
  const g = new Group();
  const perfil: Vector2[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    perfil.push(new Vector2(raio * Math.sin(Math.PI * t ** 0.86) ** 0.62 * (1 - 0.18 * t) + 0.001, (0.5 - t) * -2 * meio));
  }
  const gomos = pintarTextura(256, 256, (u, v) => {
    const gomo = Math.abs(((u * 24) % 1) - 0.5) * 2;
    const costura = gomo > 0.93 ? 0.16 : 0;
    const anel = (v * 14) % 1 < 0.05 ? 0.07 : 0;
    const k = 0.6 + 0.12 * (1 - gomo * gomo) + 0.05 * fractal(u * 8, v * 8, 3, 5, 8) - costura - anel;
    return [k * 0.84, k * 0.9, k * 1.12];
  });
  const casco = new Mesh(new LatheGeometry(perfil, 48).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: gomos, emissive: '#39468a' }));
  g.add(casco);
  // O painel acompanha a barriga e os lados: quem cai vê de cima, quem olha de baixo também.
  const cartaz = pintarTextura(1024, 256, (u, v) => {
    const [x, y] = [(u - 0.17) * 4, v - 0.5];
    const quina = Math.abs((((Math.atan2(x, y) + TAU) / TAU) * 5) % 1 - 0.5) * 2;
    const estrela = degrau(0.012, -0.012, Math.hypot(x, y) - 0.16 - 0.24 * quina ** 1.6);
    // Três listras, cada uma mais curta que a de cima.
    const linha = (v - 0.14) * 4.2;
    const listra = v > 0.14 && v < 0.86 ? degrau(0.27, 0.21, Math.abs((linha % 1) - 0.5)) * degrau(0.355, 0.362, u) * degrau(0.957, 0.95, u + Math.floor(linha) * 0.11) : 0;
    const borda = 1 - degrau(0, 0.05, Math.min(u * 4, (1 - u) * 4, v, 1 - v) - 0.02);
    const pinta = (fundo: number, traco: number, claro: number) => misturar(misturar(misturar(fundo, traco, listra), claro, estrela), claro, borda * 0.8);
    return [pinta(0.2, 0.1, 0.62), pinta(0.5, 0.33, 0.76), pinta(0.68, 0.52, 0.95)];
  });
  const material = new MeshLambertMaterial({ map: cartaz, side: 2 });
  for (const lado of [-1, 1]) {
    const faixa = new CylinderGeometry(raio * 1.005, raio * 1.005, meio * 0.95, 20, 1, true, -0.42, 0.84);
    faixa.rotateX(Math.PI / 2).rotateZ(lado > 0 ? 0.55 : Math.PI - 0.55);
    // u da textura corre ao longo do casco.
    const uv = faixa.attributes['uv']!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, lado > 0 ? uv.getY(i) : 1 - uv.getY(i), uv.getX(i));
    const painel = new Mesh(faixa, material);
    painel.position.z = 3;
    g.add(painel);
  }
  const partes: BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const asa = new Shape();
    asa.moveTo(0, 0);
    asa.lineTo(0, 9.5);
    asa.lineTo(6.2, 7.8);
    asa.lineTo(6.6, 1.5);
    const placa = new ExtrudeGeometry(asa, { depth: 0.35, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1 });
    // Do plano XY para o comprimento do casco, presa na popa.
    placa.translate(0, 0, -0.17).rotateY(-Math.PI / 2).translate(0, 2.6, -meio + 1.5).rotateZ((k * Math.PI) / 2 + Math.PI / 4);
    partes.push(pintada(placa, '#8f97b4'));
  }
  partes.push(pintada(new CapsuleGeometry(1.25, 7, 6, 14).rotateX(Math.PI / 2).translate(0, -raio * 1.02, 6), '#5d6480'));
  partes.push(pintada(new BoxGeometry(2.55, 0.8, 6.4).translate(0, -raio * 1.0, 6), '#11141f'));
  for (const lado of [-1, 1]) partes.push(pintada(new CylinderGeometry(0.8, 0.6, 2.6, 14).rotateX(Math.PI / 2).translate(lado * 3.4, -raio * 0.86, -3), '#5d6480'));
  g.add(new Mesh(mergeGeometries(partes), new MeshPhongMaterial({ vertexColors: true, shininess: 30, specular: '#555a70' })));
  return g;
}

/** Monomotor de asa alta. Nariz em +Z. */
export function criarAviao(): Group {
  const g = new Group();
  const lado = new Shape();
  ([[-4.6, 0.35], [-3.8, 0.1], [0.2, -0.75], [2.4, -0.7], [3.2, -0.35], [3.25, 0.3], [2.3, 0.48], [1.45, 1.12], [-0.4, 1.2], [-1.4, 0.75], [-4.4, 0.62]] as const).forEach(([z, y], i) =>
    i ? lado.lineTo(z, y) : lado.moveTo(z, y),
  );
  const fuselagem = new ExtrudeGeometry(lado, { depth: 0.75, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.2, bevelSegments: 3 }).translate(0, 0, -0.375).rotateY(-Math.PI / 2);
  // Afina para a cauda.
  const p = fuselagem.attributes['position']!;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.72 * degrau(-0.2, -4.6, p.getZ(i))));
  fuselagem.computeVertexNormals();
  const asa = (l: number, corda: number, x: number, y: number, z: number, cor: string) =>
    pintada(new CapsuleGeometry(0.5, l - 1, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.16, corda).translate(x, y, z), cor);
  const leme = new Shape();
  leme.moveTo(-4.75, 0.5);
  leme.lineTo(-3.4, 0.6);
  leme.lineTo(-4.4, 2.1);
  leme.lineTo(-5, 2.1);
  const partes = [
    pintada(fuselagem, '#e4e7f0'),
    asa(11.4, 1.6, 0, 1.3, 0.7, '#eceef6'),
    pintada(new BoxGeometry(0.9, 0.2, 1.62).translate(-4.6, 1.3, 0.7), '#b3261c'),
    pintada(new BoxGeometry(0.9, 0.2, 1.62).translate(4.6, 1.3, 0.7), '#b3261c'),
    asa(3.9, 0.9, 0, 0.5, -4.3, '#dfe3ee'),
    pintada(new ExtrudeGeometry(leme, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06).rotateY(-Math.PI / 2), '#b3261c'),
    pintada(new BoxGeometry(1.12, 0.12, 6.4).translate(0, 0.02, -0.2), '#27408f'),
    pintada(new BoxGeometry(1.16, 0.5, 1.9).translate(0, 0.82, 0.55), '#141826'),
    pintada(new CylinderGeometry(0.02, 0.24, 0.5, 12).rotateX(Math.PI / 2).translate(0, -0.02, 3.6), '#2a2c36'),
    ...[-1, 1].flatMap(l => [
      pintada(new CylinderGeometry(0.045, 0.045, 2.6, 6).rotateZ(l * 1.02).translate(l * 1.55, 0.5, 0.75), '#9aa0b4'),
      pintada(new CylinderGeometry(0.05, 0.05, 1.2, 6).rotateZ(l * 0.7).translate(l * 0.85, -0.95, 0.5), '#9aa0b4'),
      pintada(new CylinderGeometry(0.27, 0.27, 0.18, 14).rotateZ(Math.PI / 2).translate(l * 1.25, -1.35, 0.5), '#15161b'),
    ]),
    pintada(new CylinderGeometry(0.24, 0.24, 0.16, 14).rotateZ(Math.PI / 2).translate(0, -1.3, 2.6), '#15161b'),
  ];
  g.add(new Mesh(mergeGeometries(partes), new MeshPhongMaterial({ vertexColors: true, shininess: 50, specular: '#777d95' })));
  const helice = new Mesh(new RingGeometry(0.1, 1.05, 24), new MeshBasicMaterial({ color: '#30333f', transparent: true, opacity: 0.25, side: 2, depthWrite: false }));
  helice.position.set(0, -0.02, 3.72);
  g.add(helice);
  return g;
}

const POR_BANDO = 6;

/** Pássaros brancos soltos, cada um no seu rumo. As asas batem na placa de vídeo. */
export class Passaros extends InstancedMesh<BufferGeometry, MeshLambertMaterial> {
  readonly #tempo = { value: 0 };
  readonly #m = new Matrix4();
  /** x, y e z no bando, e quanto cada um foge do rumo dos outros. */
  readonly #lugares: { x: number; y: number; z: number; foge: number }[] = [];

  constructor(readonly quantosBandos: number) {
    const g = new BufferGeometry();
    // corpo achatado, cauda e duas asas de dois panos; `asa` é a distância do ombro
    const p: number[] = [];
    const c: number[] = [];
    const asa: number[] = [];
    const tri = (cor: readonly [number, number, number], ...v: [number, number, number][]) => {
      for (const [x, y, z] of v) {
        p.push(x, y, z);
        c.push(...cor);
        asa.push(Math.max(0, Math.abs(x) - 0.08));
      }
    };
    const branco = [0.95, 0.96, 1] as const;
    const cinza = [0.74, 0.77, 0.88] as const;
    for (const l of [-1, 1]) {
      tri(branco, [0, 0.1, 0.42], [l * 0.09, 0, 0.1], [0, 0.12, -0.25]);
      tri(cinza, [0, -0.08, 0.1], [0, 0.1, 0.42], [l * 0.09, 0, 0.1]);
      tri(cinza, [0, -0.08, 0.1], [l * 0.09, 0, 0.1], [0, 0.02, -0.4]);
      tri(branco, [0, 0.12, -0.25], [l * 0.09, 0, 0.1], [l * 0.13, 0.02, -0.55]);
      tri(branco, [l * 0.06, 0.04, 0.2], [l * 0.55, 0.06, 0.26], [l * 0.06, 0.04, -0.12]);
      tri(branco, [l * 0.55, 0.06, 0.26], [l * 0.55, 0.06, -0.06], [l * 0.06, 0.04, -0.12]);
      tri([0.4, 0.42, 0.5], [l * 0.55, 0.06, 0.26], [l * 1.15, 0.04, -0.12], [l * 0.55, 0.06, -0.06]);
    }
    tri([0.95, 0.6, 0.1], [0, 0.08, 0.52], [0.03, 0.06, 0.4], [-0.03, 0.06, 0.4]);
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    g.setAttribute('asa', new BufferAttribute(new Float32Array(asa), 1));
    g.computeVertexNormals();
    const total = quantosBandos * POR_BANDO;
    const s = new Sorteio(23);
    g.setAttribute('fase', new InstancedBufferAttribute(Float32Array.from({ length: total }, () => s.entre(0, TAU)), 1));
    super(g, new MeshLambertMaterial({ vertexColors: true, side: 2 }), total);
    this.material.onBeforeCompile = programa => {
      programa.uniforms['tempo'] = this.#tempo;
      programa.vertexShader = programa.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float asa, fase;\nuniform float tempo;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float bate = sin(tempo * 9.0 + fase);
          transformed.y += asa * bate * 0.75 + max(0.0, asa - 0.47) * sin(tempo * 9.0 + fase - 0.9) * 0.6;
          transformed.x *= 1.0 - 0.18 * abs(bate) * step(0.01, asa);`,
        );
    };
    for (let i = 0; i < POR_BANDO; i++) {
      const a = i * 2.4 + s.entre(-0.3, 0.3);
      const r = 0.7 + 3.1 * Math.sqrt(i / POR_BANDO);
      this.#lugares.push({ x: Math.sin(a) * r, y: s.entre(-1.3, 1.3), z: Math.cos(a) * r, foge: s.entre(-0.5, 0.5) });
    }
    this.frustumCulled = false;
  }

  por(bando: number, x: number, y: number, z: number, rumo: number): void {
    const [c, s] = [Math.cos(rumo), Math.sin(rumo)];
    this.#lugares.forEach((l, i) => {
      this.#m.makeRotationY(rumo + l.foge).scale(ESCALA).setPosition(x + l.x * c + l.z * s, y + l.y, z - l.x * s + l.z * c);
      this.setMatrixAt(bando * POR_BANDO + i, this.#m);
    });
    this.instanceMatrix.needsUpdate = true;
  }

  atualizar(dt: number): void {
    this.#tempo.value += dt;
  }
}
const ESCALA = new Vector3(1.75, 1.75, 1.75);

/** Fiapos de nuvem quase da cor do céu, sempre de frente para a câmera. */
export class Nuvens extends InstancedMesh<PlaneGeometry, ShaderMaterial> {
  constructor(nuvens: Ceu['nuvens']) {
    const tufos = 13;
    const s = new Sorteio(71);
    const tufo = pintarTextura(128, 128, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const f = fractal(u * 5 + 3, v * 5, 5, 81);
      const a = limitar((1 - r + f * 0.6) * 1.5, 0, 1) * limitar((1 - r) * 4, 0, 1);
      return [0.5 + f * 0.8 + (0.5 - v) * -0.5, 0, 0, a * a * (3 - 2 * a)];
    });
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { mapa: { value: tufo }, claro: { value: new Color('#b9caff') }, escuro: { value: new Color('#7f9af8') }, ceu: { value: new Color('#7495f9') } },
      vertexShader: /* glsl */ `
        attribute vec2 jeito;
        varying vec2 vUv;
        varying float vAlfa, vLonge, vLuz;
        void main() {
          vec4 meio = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float t = length(instanceMatrix[0].xyz);
          float c = cos(jeito.x), s = sin(jeito.x);
          meio.xy += mat2(c, s, -s, c) * position.xy * t;
          vUv = uv;
          vLuz = jeito.y;
          float d = length(meio.xyz);
          vAlfa = smoothstep(1.5, t * 0.55, -meio.z);
          vLonge = smoothstep(60.0, 320.0, d);
          gl_Position = projectionMatrix * meio;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D mapa;
        uniform vec3 claro, escuro, ceu;
        varying vec2 vUv;
        varying float vAlfa, vLonge, vLuz;
        void main() {
          vec4 t = texture2D(mapa, vUv);
          vec3 cor = mix(escuro, claro, clamp(t.r * 0.7 + vLuz * 0.55, 0.0, 1.0));
          gl_FragColor = vec4(mix(cor, ceu, vLonge), t.a * vAlfa * 0.3 * (1.0 - vLonge));
        }`,
    });
    super(new PlaneGeometry(1, 1), material, nuvens.length * tufos);
    const m = new Matrix4();
    const jeito = new Float32Array(nuvens.length * tufos * 2);
    nuvens.forEach((n, i) => {
      for (let k = 0; k < tufos; k++) {
        const a = s.entre(0, TAU);
        const r = Math.sqrt(s.valor()) * n.tamanho;
        const alto = s.entre(-0.22, 0.32) * n.tamanho * (1 - r / n.tamanho / 1.4);
        const t = n.tamanho * s.entre(0.7, 1.25);
        m.makeScale(t, t, t).setPosition(n.x + Math.sin(a) * r, n.y + alto, n.z + Math.cos(a) * r * 0.7);
        this.setMatrixAt(i * tufos + k, m);
        jeito.set([s.entre(-0.5, 0.5), 0.5 + (alto / n.tamanho) * 1.6], (i * tufos + k) * 2);
      }
    });
    this.geometry.setAttribute('jeito', new InstancedBufferAttribute(jeito, 2));
    this.frustumCulled = false;
    this.renderOrder = 5;
  }
}

/** Riscos de ar parados no céu: cair por entre eles é o que dá a velocidade. */
export class Riscos extends LineSegments<BufferGeometry, ShaderMaterial> {
  constructor(quantos = 420) {
    const s = new Sorteio(37);
    const p = new Float32Array(quantos * 6);
    const ponta = new Float32Array(quantos * 2);
    for (let i = 0; i < quantos; i++) {
      const onde = [s.valor() * CAIXA, s.valor() * CAIXA, s.valor() * CAIXA];
      p.set([...onde, ...onde], i * 6);
      ponta[i * 2 + 1] = 1;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('ponta', new BufferAttribute(ponta, 1));
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { forca: { value: 0 }, comprido: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute float ponta;
          uniform float comprido;
          varying float vAlfa;
          void main() {
            vec3 p = mod(position - cameraPosition, ${CAIXA.toFixed(1)}) - ${(CAIXA / 2).toFixed(1)} + cameraPosition;
            float perto = distance(p, cameraPosition);
            p.y += ponta * comprido;
            vAlfa = (1.0 - ponta) * smoothstep(1.5, 6.0, perto) * (1.0 - smoothstep(16.0, ${(CAIXA / 2).toFixed(1)}, perto));
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float forca;
          varying float vAlfa;
          void main() { gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), vAlfa * forca); }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 6;
  }
}
const CAIXA = 46;
