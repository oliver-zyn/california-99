import {
  type BufferGeometry,
  CylinderGeometry,
  type DataTexture,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhongMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU, degrau, limitar, misturar, Mola } from '../../motor/contas';
import { pintarRelevo, pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { sombrear } from './elenco';
import { comReflexo, SOL } from './fachadas';

/** Origem no lombo, onde o piloto senta; a cabeça fica em +Z. Metros. */
const TORAX = 1.12;
const CABECA = 2.2;
const RABO = -4.35;
/** Ombro da asa da frente e da de trás. */
const OMBROS = [1.36, 0.92] as const;
const ENVERGADURA = [3.95, 3.7] as const;
const CORDA = [0.92, 1.12] as const;

type Sdf = (p: Vector3) => number;

const p = new Vector3();
const d = new Vector3();

const elipse = (q: Vector3, x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
  const [a, b, c] = [(q.x - x) / rx, (q.y - y) / ry, (q.z - z) / rz];
  const k0 = Math.hypot(a, b, c);
  const k1 = Math.hypot(a / rx, b / ry, c / rz);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const juntar = (a: number, b: number, k: number) => {
  const h = limitar(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return misturar(b, a, h) - k * h * (1 - h);
};

/** Molda uma esfera até a superfície da forma, vista do centro dado. */
function moldar(forma: Sdf, centro: Vector3, lados = 56, aneis = 40): BufferGeometry {
  const g = new SphereGeometry(1, lados, aneis);
  // Polo no eixo do comprimento, para a emenda da textura ficar embaixo.
  g.rotateX(Math.PI / 2);
  const pos = g.attributes['position']!;
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    let r = 2.4;
    for (let k = 0; k < 60; k++) {
      const longe = forma(p.copy(centro).addScaledVector(d, r));
      r -= longe * 0.85;
      if (Math.abs(longe) < 5e-4) break;
    }
    p.copy(centro).addScaledVector(d, r);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  suavizar(g);
  return g;
}

/** Normais contínuas também na emenda da textura. */
function suavizar(g: BufferGeometry): void {
  g.computeVertexNormals();
  const solta = g.clone();
  solta.deleteAttribute('uv');
  solta.deleteAttribute('normal');
  const junta = mergeVertices(solta, 1e-4);
  junta.computeVertexNormals();
  const chave = (x: number, y: number, z: number) => `${Math.round(x * 5e3)},${Math.round(y * 5e3)},${Math.round(z * 5e3)}`;
  const mapa = new Map<string, number>();
  const jp = junta.attributes['position']!;
  const jn = junta.attributes['normal']!;
  for (let i = 0; i < jp.count; i++) mapa.set(chave(jp.getX(i), jp.getY(i), jp.getZ(i)), i);
  const pos = g.attributes['position']!;
  const n = g.attributes['normal']!;
  for (let i = 0; i < pos.count; i++) {
    const k = mapa.get(chave(pos.getX(i), pos.getY(i), pos.getZ(i)));
    if (k !== undefined) n.setXYZ(i, jn.getX(k), jn.getY(k), jn.getZ(k));
  }
  solta.dispose();
  junta.dispose();
}

const OCRE = [0.80, 0.68, 0.16] as const;
const PRETO = [0.022, 0.024, 0.02] as const;

function pintarTorax(): DataTexture {
  return pintarTextura(512, 512, (u, v) => {
    // Listras tortas que descem pelos lados, mais largas no ombro.
    const lado = Math.abs(((u + 0.25) % 1) - 0.5) * 2;
    const torce = fractal(u * 4, v * 4, 4, 31, 4) * 0.42;
    const onda = Math.sin((v * 3.4 + lado * 0.9 + torce) * TAU);
    const rasgo = degrau(-0.12, 0.2, fractal(u * 7 + 0.3, v * 5, 4, 53, 7));
    const faixa = degrau(0.5, 0.68, onda) * degrau(0.1, 0.24, lado) * rasgo * 0.95;
    const manchado = 0.8 + fractal(u * 14, v * 14, 3, 7, 14) * 0.5;
    const verde = [0.07, 0.07, 0.035] as const;
    return [0, 1, 2].map(i => misturar(misturar(PRETO[i]!, verde[i]!, 0.6 + torce), OCRE[i]! * manchado, faixa)) as [number, number, number];
  });
}

function pintarAbdome(): DataTexture {
  return pintarTextura(256, 1024, (u, v) => {
    // `v` corre da ponta do rabo (0) ao tórax (1), em nove anéis.
    const lado = Math.abs(((u + 0.25) % 1) - 0.5) * 2;
    const [anel, a] = [Math.floor(v * 9), (v * 9) % 1];
    const borda = ruido(u * 12, anel, 8, 12) * 0.03;
    const junta = degrau(0.022, 0.008, Math.abs(a - 0.06 + borda * 0.5));
    const mancha = degrau(0.12, 0.05, Math.abs(a - 0.42 + (lado - 0.5) * 0.5 + borda)) * degrau(0.34, 0.42, lado) * degrau(0.72, 0.62, lado) * (anel > 1 ? 0.85 : 0);
    const claro = Math.max(junta * 0.8, mancha);
    const grao = 0.85 + fractal(u * 10, v * 40, 3, 12, 10) * 0.3;
    return [0, 1, 2].map(i => misturar(PRETO[i]! * 1.1, OCRE[i]! * 0.95 * grao, claro)) as [number, number, number];
  });
}

/** Asa de nervuras: vermelho é a nervura, verde o relevo de cada célula, transparência o recorte. */
function pintarAsa(semente: number): DataTexture {
  const s = new Sorteio(semente);
  const [nx, ny] = [92, 21];
  const sementes = Array.from({ length: (nx + 1) * (ny + 1) }, () => [s.entre(0.14, 0.86), s.entre(0.14, 0.86), s.valor()] as const);
  return pintarTextura(1024, 256, (u, w) => {
    const [cheio, borda] = recorteDaAsa(u, w);
    let nervura = degrau(0.045, 0.015, borda) * 0.9;
    // Nervuras compridas: saem juntas do ombro e se abrem.
    const abre = 0.35 + 0.65 * degrau(0, 0.32, u);
    const q = (w - 0.12) / abre + 0.12;
    const varas = [0.05, 0.13, 0.2, 0.34, 0.5, 0.68];
    varas.forEach((x, i) => {
      const onde = x + Math.sin(u * 5 + i) * 0.012 * i + (i > 2 ? degrau(0.35, 1, u) * (i - 2) * 0.05 : 0);
      nervura = Math.max(nervura, degrau(i < 3 ? 0.017 : 0.012, 0.005, Math.abs(q - onde)) * (i < 3 ? 1 : 0.85));
    });
    // Malha de células: escadinha perto da frente, favo atrás.
    const [x, y] = [u * nx, w * ny];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let [d1, d2, qual] = [9, 9, 0];
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const c = sementes[limitar(j + b, 0, ny) * (nx + 1) + limitar(i + a, 0, nx)]!;
        const longe = Math.hypot(a + c[0] - (x - i), b + c[1] - (y - j));
        if (longe < d1) [d2, d1, qual] = [d1, longe, c[2]];
        else if (longe < d2) d2 = longe;
      }
    }
    nervura = Math.max(nervura, degrau(0.12, 0.04, d2 - d1) * 0.5);
    // Mancha escura perto da ponta, como nas libélulas de verdade.
    const pinta = degrau(0.02, 0.01, Math.abs(q - 0.09) - 0.03) * degrau(0.012, 0.004, Math.abs(u - 0.86) - 0.035);
    nervura = Math.max(nervura, pinta * 0.95);
    return [nervura, 0.3 + qual * 0.7, d2 - d1, cheio];
  });
}

/** Recorte da asa em `u` (ombro à ponta) e `w` (frente a trás): dentro ou fora e distância da borda. */
function recorteDaAsa(u: number, w: number): [number, number] {
  // A ponta fecha em meia elipse, como lâmina de remo.
  const cheia = Math.sqrt(1 - limitar((u - 0.8) / 0.195, 0, 1) ** 2);
  const frente = misturar(0.4, 0.06 + 0.05 * (1 - degrau(0, 0.2, u)), cheia);
  const tras = misturar(0.4, 0.2 + 0.76 * degrau(-0.02, 0.4, u) - 0.1 * degrau(0.5, 0.95, u), cheia);
  const borda = Math.min(w - frente, tras - w);
  return [degrau(0, 0.012, borda), Math.max(0, borda)];
}

function geometriaDaAsa(comprida: number, corda: number, lado: number): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 26, 6);
  const pos = g.attributes['position']!;
  const uv = g.attributes['uv']!;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const w = 0.5 - pos.getY(i);
    // A frente da asa olha para +Z; dobra leve em V no comprimento, para a luz não ser chapada.
    const pregas = Math.sin(w * Math.PI * 3) * 0.018 * (1 - u * 0.5);
    pos.setXYZ(i, lado * u * comprida, pregas + 0.05 * Math.sin(u * Math.PI) - 0.04 * w, (0.3 - w) * corda);
    uv.setXY(i, u, w);
  }
  g.computeVertexNormals();
  return g;
}

function materialDaAsa(mapa: DataTexture, panorama: DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { mapa: { value: mapa }, panorama: { value: panorama }, sol: { value: SOL }, luz: { value: 1 }, dobra: { value: 0 }, forca: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float dobra;
      varying vec2 vUv;
      varying vec3 vMundo, vN;
      void main() {
        vUv = uv;
        vec3 q = position;
        // A ponta atrasa em relação ao ombro.
        float longe = uv.x * uv.x;
        q.y += dobra * longe * 0.75;
        vec3 n = normalize(normal + vec3(-sign(position.x) * dobra * uv.x * 0.4, 0.0, 0.0));
        vec4 m = modelMatrix * vec4(q, 1.0);
        vMundo = m.xyz;
        vN = mat3(modelMatrix) * n;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D mapa, panorama;
      uniform vec3 sol;
      uniform float luz, forca;
      varying vec2 vUv;
      varying vec3 vMundo, vN;
      void main() {
        vec4 t = texture2D(mapa, vUv);
        if (t.a < 0.02) discard;
        vec3 olhar = normalize(vMundo - cameraPosition);
        vec3 n = normalize(vN);
        n *= -sign(dot(n, olhar) + 1e-5);
        // Cada célula da membrana está um pouco torta: brilha em mosaico.
        vec3 torta = normalize(n + (vec3(fract(t.g * 7.3), fract(t.g * 13.1), fract(t.g * 29.7)) - 0.5) * 0.22);
        vec3 r = reflect(olhar, torta);
        float brilho = pow(max(dot(r, sol), 0.0), 9.0) * luz;
        float contraluz = pow(max(dot(olhar, sol), 0.0), 3.0) * luz;
        float batida = abs(dot(n, sol));
        vec3 ceu = textureLod(panorama, vec2(atan(r.x, r.z) / 6.2831853, 0.5 + asin(clamp(r.y, -1.0, 1.0)) / 3.14159265), 3.0).rgb;
        float rasante = pow(1.0 - abs(dot(olhar, n)), 3.0);
        vec3 membrana = vec3(0.96, 0.96, 0.74) * (0.74 + luz * (0.16 + 0.32 * batida)) * (0.86 + 0.24 * t.g);
        membrana = mix(membrana, ceu, 0.08 + 0.24 * rasante);
        vec3 nervura = vec3(0.17, 0.17, 0.07) * (0.7 + 0.5 * luz);
        vec3 cor = mix(membrana, nervura, t.r);
        float a = mix(0.44 + 0.16 * t.g + 0.2 * rasante, 0.9, t.r);
        // Contra o sol ou no reflexo dele a asa inteira acende de branco.
        float clarao = clamp(brilho * 1.5 + contraluz * 0.35, 0.0, 1.0);
        cor = mix(cor, vec3(1.0, 1.0, 0.95), clarao * (1.0 - 0.45 * t.r));
        a = mix(a, 0.97, clarao);
        gl_FragColor = vec4(cor, a * t.a * forca);
      }`,
  });
}

interface Asa {
  raiz: Group;
  malha: Mesh<BufferGeometry, ShaderMaterial>;
  lado: 1 | -1;
  par: 0 | 1;
  /** Rastro da batida: a mesma asa um instante antes, quase apagada. */
  rastro: Mesh<BufferGeometry, ShaderMaterial>;
}

interface Pata {
  quadril: Group;
  joelho: Group;
  abre: number;
  desce: number;
  fase: number;
}

export interface EstadoDoVoo {
  /** Velocidade para a esquerda e para cima, em m/s. */
  vu: number;
  vv: number;
  acelerando: number;
  /** 1 é voo normal; menos, asas cansadas depois de uma batida. */
  forca: number;
  /** Quanto de sol chega nela. */
  luz: number;
  /** Quanto o rabo pende, de 0 a 1: visto de trás e reto, ele taparia a tela. */
  pende: number;
}

const BATIDA = 7.2 * TAU;
const meio = new Vector3();

export class Libelula extends Group {
  readonly #asas: Asa[] = [];
  readonly #patas: Pata[] = [];
  readonly #curva = { value: new Vector2() };
  readonly #rabo = [new Mola(38, 5.5), new Mola(38, 5.5)] as const;
  readonly #solta = [new Mola(52, 5), new Mola(52, 5)] as const;
  #tempo = 0;
  /** 1 normal, 0 silhueta. */
  readonly claro = { value: 1 };
  readonly #cabeca = new Group();

  constructor(panorama: DataTexture) {
    super();
    const rugas = pintarRelevo(512, (u, v) => {
      const torce = fractal(u * 7, v * 5, 4, 77, 7);
      return Math.sin((v * 21 + torce * 4.4) * TAU) * 0.5 + fractal(u * 40, v * 40, 2, 5, 40) * 0.3;
    }, 1.05);
    // O reflexo rasante anda com a força: a casca fosca não acende na beira como plástico.
    const casca = (chave: string, opcoes: ConstructorParameters<typeof MeshPhongMaterial>[0], espelho: string, forca: number, curva = false) =>
      comReflexo(new MeshPhongMaterial(opcoes), panorama, chave, q => {
        q.fragmentShader = q.fragmentShader.replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          vec3 olhar = normalize(vMundo - cameraPosition);
          vec3 nM = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float rasante = pow(1.0 - clamp(-dot(olhar, nM), 0.0, 1.0), 3.0);
          vec3 espelho = refletir(reflect(olhar, nM), 2.6);
          outgoingLight += espelho * ${espelho} * (${forca.toFixed(2)} + ${Math.min(0.55, forca * 3).toFixed(2)} * rasante);
          #include <opaque_fragment>`,
        );
        sombrear(q, this.claro);
        if (!curva) return;
        q.uniforms['curva'] = this.#curva;
        q.vertexShader = q.vertexShader
          .replace('#include <common>', '#include <common>\nuniform vec2 curva;')
          .replace(
            '#include <begin_vertex>',
            `vec3 transformed = position;
            float atras = max(0.0, -position.z - 0.9);
            transformed.xy += curva * atras * atras * 0.075;`,
          );
      });

    const quitina = casca('quitina', { map: pintarTorax(), normalMap: rugas, normalScale: new Vector2(0.22, 0.22), shininess: 26, specular: '#4a4838' }, 'vec3(0.55, 0.6, 0.5)', 0.08);
    const anelada = casca('abdome', { map: pintarAbdome(), shininess: 28, specular: '#504e42' }, 'vec3(0.6, 0.64, 0.62)', 0.08, true);
    const metal = casca('cabeca', { color: '#0c4030', normalMap: rugas, normalScale: new Vector2(0.6, 0.6), shininess: 60, specular: '#8fd8b0' }, 'vec3(0.34, 0.64, 0.5)', 0.24);
    const borda = casca('borda', { color: '#3b2a14', shininess: 60, specular: '#c9a878' }, 'vec3(0.6, 0.5, 0.38)', 0.12);
    const escuro = casca('escuro', { color: '#17170f', shininess: 60, specular: '#8a8a70' }, 'vec3(0.5, 0.52, 0.45)', 0.16);
    const creme = casca('creme', { color: '#96835a', shininess: 46, specular: '#d8cca8' }, 'vec3(0.6, 0.56, 0.42)', 0.14);
    const pele = casca('pata', { color: '#4d4a1c', shininess: 60, specular: '#d9d29a' }, 'vec3(0.6, 0.6, 0.4)', 0.14);

    const peca = (g: BufferGeometry, m: MeshPhongMaterial, onde: Group = this) => {
      const malha = new Mesh(g, m);
      malha.castShadow = malha.receiveShadow = true;
      onde.add(malha);
      return malha;
    };

    // Tórax: três calombos fundidos, com a sela rebaixada onde o piloto apoia as mãos.
    peca(
      moldar(q => {
        let f = elipse(q, 0, -0.2, TORAX, 0.5, 0.56, 0.86);
        f = juntar(f, elipse(q, 0, 0.12, TORAX + 0.3, 0.38, 0.3, 0.42), 0.18);
        f = juntar(f, elipse(q, 0, -0.18, TORAX - 0.78, 0.27, 0.28, 0.5), 0.2);
        for (const l of [-1, 1]) f = juntar(f, elipse(q, l * 0.26, 0.1, TORAX + 0.1, 0.17, 0.2, 0.44), 0.12);
        return f;
      }, new Vector3(0, -0.15, TORAX)),
      quitina,
    );

    // Abdome em anéis: cintura fina, corpo parelho e ponta em clava.
    const perfil: Vector2[] = [];
    const grossura = (z: number) => {
      const k = (z - RABO) / (0.5 - RABO);
      const anel = Math.abs(((k * 9) % 1) - 0.5) * 2;
      const corpo = 0.15 + 0.055 * degrau(0.72, 0.98, k) + 0.04 * degrau(0.3, 0.04, k);
      const ponta = Math.sqrt(limitar(k / 0.05, 0, 1));
      return corpo * (1 - 0.1 * anel ** 6) * ponta;
    };
    for (let i = 0; i <= 108; i++) {
      const z = RABO + ((0.5 - RABO) * i) / 108;
      perfil.push(new Vector2(Math.max(0.0005, grossura(z)), z));
    }
    const abdome = new LatheGeometry(perfil, 24);
    abdome.rotateX(Math.PI / 2).translate(0, -0.2, 0);
    peca(abdome, anelada);

    // Cabeça: dois olhos enormes que se encostam no meio, com o focinho creme na frente.
    this.#cabeca.position.set(0, -0.02, CABECA);
    this.add(this.#cabeca);
    peca(
      moldar(q => {
        const olho = juntar(elipse(q, 0.27, 0.05, 0, 0.37, 0.42, 0.43), elipse(q, -0.27, 0.05, 0, 0.37, 0.42, 0.43), 0.05);
        return juntar(olho, elipse(q, 0, -0.12, 0.06, 0.36, 0.34, 0.4), 0.1);
      }, new Vector3(0, -0.02, 0), 72, 52),
      metal,
      this.#cabeca,
    );
    const bloco = (rx: number, ry: number, rz: number, quina: number, y: number, z: number) => {
      const g = new SphereGeometry(1, 36, 24);
      const pos = g.attributes['position']!;
      const forma = (a: number, r: number) => Math.sign(a) * Math.abs(a) ** quina * r;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, forma(pos.getX(i), rx), forma(pos.getY(i), ry) + y, forma(pos.getZ(i), rz) + z);
      suavizar(g);
      return g;
    };
    peca(bloco(0.27, 0.26, 0.17, 0.62, -0.1, 0.37), borda, this.#cabeca);
    peca(bloco(0.215, 0.13, 0.15, 0.6, -0.15, 0.435), creme, this.#cabeca);
    peca(bloco(0.205, 0.07, 0.15, 0.6, 0.045, 0.42), creme, this.#cabeca);
    peca(bloco(0.24, 0.11, 0.2, 0.7, -0.36, 0.24), escuro, this.#cabeca);
    for (const l of [-1, 1]) {
      const antena = new CylinderGeometry(0.004, 0.012, 0.3, 6).rotateX(0.9).rotateZ(-l * 0.5).translate(l * 0.13, 0.12, 0.52);
      peca(antena, escuro, this.#cabeca);
    }
    peca(new SphereGeometry(0.2, 20, 14).scale(1, 1, 1.3).translate(0, -0.12, CABECA - 0.42), escuro);

    // Patas soltas: saem do peito, abrem para o lado e pendem.
    const osso = (longo: number, r0: number, r1: number) => {
      const g = new CylinderGeometry(r1, r0, longo, 10, 6).translate(0, longo / 2, 0);
      const pos = g.attributes['position']!;
      for (let i = 0; i < pos.count; i++) {
        const k = pos.getY(i) / longo;
        const incha = 1 + 0.5 * Math.sin(k * Math.PI) ** 2 * (1 - k);
        pos.setX(i, pos.getX(i) * incha);
        pos.setZ(i, pos.getZ(i) * incha);
      }
      g.computeVertexNormals();
      return g.rotateX(Math.PI);
    };
    for (const l of [-1, 1] as const) {
      for (let i = 0; i < 3; i++) {
        const quadril = new Group();
        const joelho = new Group();
        const pe = new Group();
        const [femur, tibia] = [0.86 + i * 0.1, 0.98 + i * 0.14];
        quadril.position.set(l * 0.22, -0.52, 1.7 - i * 0.32);
        quadril.rotation.order = 'YXZ';
        joelho.position.y = -femur;
        pe.position.y = -tibia;
        peca(osso(femur, 0.055, 0.034), pele, quadril);
        peca(new SphereGeometry(0.042, 10, 8), escuro, joelho);
        peca(osso(tibia, 0.034, 0.016), pele, joelho);
        peca(osso(0.24, 0.016, 0.006), escuro, pe);
        pe.rotation.z = -l * 0.55;
        joelho.add(pe);
        quadril.add(joelho);
        this.add(quadril);
        // A da frente aponta para a frente, a de trás para trás.
        quadril.rotation.y = -l * (0.62 - i * 0.55);
        this.#patas.push({ quadril, joelho, abre: l * (1.42 - i * 0.14), desce: -l * (1.02 - i * 0.02), fase: i * 1.3 + l });
      }
    }

    const mapas = [pintarAsa(3), pintarAsa(8)];
    for (const par of [0, 1] as const) {
      for (const lado of [1, -1] as const) {
        const raiz = new Group();
        raiz.position.set(lado * 0.24, 0.2, OMBROS[par]);
        const material = materialDaAsa(mapas[par]!, panorama);
        const geometria = geometriaDaAsa(ENVERGADURA[par], CORDA[par], lado);
        const malha = new Mesh(geometria, material);
        const apagado = materialDaAsa(mapas[par]!, panorama);
        apagado.uniforms['forca']!.value = 0.24;
        const rastro = new Mesh(geometria, apagado);
        for (const m of [malha, rastro]) {
          m.rotation.order = 'YZX';
          m.rotation.y = lado * (par ? 0.13 : -0.1);
          m.frustumCulled = false;
          raiz.add(m);
        }
        // O nó que liga a asa ao tórax.
        peca(new SphereGeometry(0.09, 12, 10).scale(1.3, 0.8, 1.6), escuro, raiz);
        this.add(raiz);
        this.#asas.push({ raiz, malha, lado, par, rastro });
      }
    }
  }

  /** Uma vez por desenho, depois de pôr a libélula no lugar. */
  atualizar(dt: number, { vu, vv, acelerando, forca, luz, pende }: EstadoDoVoo): void {
    this.#tempo += dt * (1 + acelerando * 0.45);
    const t = this.#tempo * BATIDA;
    const passos = Math.max(1, Math.ceil(dt / 0.02));
    for (let i = 0; i < passos; i++) {
      this.#rabo[0].passo(limitar(-vu * 0.05, -1, 1), dt / passos);
      this.#rabo[1].passo(limitar(-vv * 0.05, -0.8, 0.8) + 0.15, dt / passos);
      this.#solta[0].passo(limitar(-vu * 0.035, -0.6, 0.6), dt / passos);
      this.#solta[1].passo(limitar(-vv * 0.04, -0.6, 0.6), dt / passos);
    }
    this.#curva.value.set(this.#rabo[0].valor, this.#rabo[1].valor - pende * 0.95 + Math.sin(t) * 0.03);
    this.#cabeca.rotation.set(limitar(-vv * 0.014, -0.2, 0.2), limitar(vu * 0.014, -0.25, 0.25), limitar(vu * 0.008, -0.12, 0.12));

    for (const { malha, rastro, lado, par } of this.#asas) {
      // As de trás batem quase no contratempo das da frente.
      const fase = par ? 2.2 : 0;
      const abrir = (f: number) => (0.12 + 0.62 * Math.sin(f) * forca) * lado;
      const por = (m: typeof malha, f: number) => {
        m.rotation.z = abrir(f);
        m.rotation.x = Math.cos(f) * 0.3 - 0.08;
        m.material.uniforms['dobra']!.value = -Math.cos(f) * 0.5 * forca;
        m.material.uniforms['luz']!.value = luz;
      };
      por(malha, t + fase);
      por(rastro, t + fase - 0.55);
    }
    for (const { quadril, joelho, abre, desce, fase } of this.#patas) {
      const treme = Math.sin(this.#tempo * 9 + fase) * 0.035;
      quadril.rotation.z = abre + this.#solta[0].valor * 0.7 + treme;
      quadril.rotation.x = -0.12 + this.#solta[1].valor * 0.4;
      joelho.rotation.z = desce + this.#solta[0].valor * 0.9 - treme * 2;
      joelho.rotation.x = 0.16 + this.#solta[1].valor * 0.5;
    }
  }

  /** Asas transparentes não se ordenam sozinhas (todas nascem no mesmo ponto): a mais longe da câmera sai antes. */
  ordenarAsas(camera: PerspectiveCamera): void {
    const lista = this.#asas.flatMap(({ malha, rastro, lado, par }) =>
      [malha, rastro].map(m => {
        m.updateWorldMatrix(true, false);
        meio.set(lado * ENVERGADURA[par] * 0.55, 0, 0).applyMatrix4(m.matrixWorld);
        return { m, longe: meio.distanceToSquared(camera.position) };
      }),
    );
    lista.sort((a, b) => b.longe - a.longe);
    lista.forEach(({ m }, i) => (m.renderOrder = 100 + i));
  }

  /** Para o teste da ordem de desenho. */
  get asas(): readonly Mesh[] {
    return this.#asas.flatMap(a => [a.malha, a.rastro]);
  }
}
