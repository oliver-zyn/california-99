import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { degrau, limitar, misturar } from '../../motor/contas';
import { compartilhar, pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../motor/sorteio';
import { texturaDeOndas } from './agua';

/** De onde vem o sol na onda: da praia, atrás da câmera, com a crista a contraluz de leve. */
export const SOL_DA_ONDA = new Vector3(-0.52, 0.62, 0.42).normalize();

/**
 * A onda corre para a praia (-X) e quebra ao longo de +Z. Vista do ponto onde quebra, a forma dela
 * não muda: `d` é a distância à frente desse ponto, e cada corte em `d` é uma curva de 15 pontos,
 * do mar liso da praia, pela face, até as costas da onda. Quem surfa e quem desenha leem a mesma.
 */
type Corte = readonly (readonly [x: number, y: number])[];

const LISO: Corte = [
  [-900, 0], [-60, 0], [-16, 0], [-10, 0.02], [-6, 0.1], [-3, 0.3], [-0.5, 0.65], [2, 1.05], [4.5, 1.35], [7, 1.45], [10, 1.35], [14, 1], [20, 0.5], [40, 0], [900, 0],
];
const OMBRO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.1], [-10, -0.1], [-6, 0.15], [-2.8, 1], [-0.4, 2.3], [1.6, 3.7], [3.4, 4.8], [5.4, 5.3], [8.4, 5], [13, 3.4], [20, 1.4], [40, 0], [900, 0],
];
const PAREDE: Corte = [
  [-900, 0], [-60, 0], [-16, -0.3], [-10, -0.6], [-5.6, -0.4], [-2, 0.7], [0.3, 2.5], [1.7, 4.8], [2.5, 7], [3.6, 8.3], [6.6, 8.1], [12, 5.6], [20, 2.4], [40, 0], [900, 0],
];
const LABIO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.3], [-10, -0.6], [-5, -0.6], [-0.8, 0.5], [1.9, 2.7], [2.6, 5.3], [1.2, 7.3], [-1.9, 7.5], [-0.7, 8.5], [6, 7.7], [16, 3.4], [40, 0], [900, 0],
];
const TUBO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.2], [-10, -0.5], [-4.6, -0.5], [-0.6, 0.5], [2, 2.6], [1.8, 5], [-1.6, 6], [-5.9, 0.5], [-4.6, 5.2], [3, 7.7], [14, 3.8], [40, 0], [900, 0],
];
const ESPUMA: Corte = [
  [-900, 0], [-60, 0], [-19, 0.1], [-14.5, 0.9], [-11.5, 2.2], [-9, 3.2], [-6.6, 3.9], [-4, 4.4], [-1.4, 4.7], [1.4, 4.7], [5, 4.3], [10, 3.1], [18, 1.4], [40, 0], [900, 0],
];
const RESTO: Corte = ESPUMA.map(([x, y]) => [x, y * 0.35] as const);

const CORTES: readonly (readonly [d: number, corte: Corte])[] = [
  [-120, RESTO], [-24, ESPUMA], [-9, TUBO], [-1.5, LABIO], [7, PAREDE], [30, OMBRO], [120, LISO],
];
const PONTOS = LISO.length;
/** Trecho da curva por onde se surfa: do pé da onda até perto da crista. */
const PE = 4.35;
const CRISTA = 8.55;

/** Ponto de controle `i` do corte em `d`. */
function controle(d: number, i: number, alvo: Vector2): Vector2 {
  let k = 0;
  while (k + 2 < CORTES.length && CORTES[k + 1]![0] < d) k++;
  const [d0, c0] = CORTES[k]!;
  const [d1, c1] = CORTES[k + 1]!;
  const t = degrau(d0, d1, d);
  const [a, b] = [c0[i]!, c1[i]!];
  return alvo.set(misturar(a[0], b[0], t), misturar(a[1], b[1], t));
}

const p0 = new Vector2();
const p1 = new Vector2();
const p2 = new Vector2();
const p3 = new Vector2();

/** Ponto da curva em `s` (0 a 14), com X para as costas da onda e Y para cima. */
export function curvaDaOnda(d: number, s: number, alvo: Vector2): Vector2 {
  const i = limitar(Math.floor(s), 0, PONTOS - 2);
  const t = limitar(s - i, 0, 1);
  controle(d, Math.max(0, i - 1), p0);
  controle(d, i, p1);
  controle(d, i + 1, p2);
  controle(d, Math.min(PONTOS - 1, i + 2), p3);
  // Catmull-Rom com tensão pela distância: os pontos distantes não fazem laço nos vizinhos.
  const meio = p1.distanceTo(p2);
  const m1 = Math.min(1, (2 * meio) / (p0.distanceTo(p2) || 1));
  const m2 = Math.min(1, (2 * meio) / (p1.distanceTo(p3) || 1));
  const t2 = t * t;
  const t3 = t2 * t;
  const [h1, h2, h3, h4] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
  const eixo = (a: number, b: number, c: number, e: number) => h1 * b + h2 * (c - a) * 0.5 * m1 + h3 * c + h4 * (e - b) * 0.5 * m2;
  return alvo.set(eixo(p0.x, p1.x, p2.x, p3.x), eixo(p0.y, p1.y, p2.y, p3.y));
}

/** Lugar na face: `f` 0 é o pé da onda, 1 a crista. Devolve a normal e o quanto se andou na curva. */
export function naFace(d: number, f: number, lugar: Vector3, normal: Vector3): void {
  const s = PE + (CRISTA - PE) * limitar(f, 0, 1);
  curvaDaOnda(d, s - 0.05, a2);
  curvaDaOnda(d, s + 0.05, b2);
  normal.set(-(b2.y - a2.y), b2.x - a2.x, 0).normalize();
  curvaDaOnda(d, s, a2);
  lugar.set(a2.x, a2.y, d);
}
const a2 = new Vector2();
const b2 = new Vector2();

/** Metros de água do pé da onda até a altura `f`: é a mesma medida que a textura usa. */
export function andadoNaFace(d: number, f: number): number {
  const fim = PE + (CRISTA - PE) * limitar(f, 0, 1);
  let soma = 0;
  curvaDaOnda(d, 4, a2);
  for (let i = 1; i <= 24; i++) {
    curvaDaOnda(d, misturar(4, fim, i / 24), b2);
    soma += a2.distanceTo(b2);
    a2.copy(b2);
  }
  return soma;
}

let bruma: ReturnType<typeof pintarTextura> | null = null;
/** Tufo de espuma: bola macia comida por ruído. Vermelho é a luz, transparência é a forma. */
const texturaDeTufo = () =>
  (bruma ??= compartilhar(
    pintarTextura(128, 128, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = fractal(u * 5, v * 5, 5, 91) * 0.9 + Math.abs(fractal(u * 9, v * 9, 3, 93)) * 0.5;
      const a = limitar((1 - r) * 1.7 + n * 0.75 - 0.25, 0, 1) * degrau(1, 0.75, r);
      const luz = limitar(0.72 + (v - 0.5) * 0.35 + n * 0.55, 0, 1);
      return [luz, luz, luz, a];
    }),
  ));

const uniformes = {
  tempo: { value: 0 },
  /** Z do mundo onde a onda está quebrando. */
  quebra: { value: 0 },
  sol: { value: SOL_DA_ONDA },
  ceuAlto: { value: new Color('#3d5fd0') },
  ceuBaixo: { value: new Color('#a9b8f8') },
  /** `d`, posição na curva, força e inclinação da esteira de quem surfa. */
  esteira: { value: [0, 0, 0, 0] },
};
export const mundoDaOnda = uniformes;

/** O mar inteiro: a onda e a água lisa até o horizonte, numa malha só que segue o ponto de quebra. */
export class Onda extends Mesh<BufferGeometry, ShaderMaterial> {
  constructor() {
    const ds: number[] = [];
    for (let d = -420; d < 900; ) {
      ds.push(d);
      const perto = d < -34 ? -34 - d : d > 44 ? d - 44 : 0;
      d += 0.55 + perto * 0.09;
    }
    const ss: number[] = [];
    // Subdivisões de cada trecho entre pontos de controle: a face e o lábio levam mais.
    [4, 4, 5, 6, 9, 10, 9, 9, 10, 10, 9, 6, 4, 4].forEach((n, i) => {
      for (let k = 0; k < n; k++) ss.push(i + k / n);
    });
    ss.push(PONTOS - 1);
    const [linhas, colunas] = [ds.length, ss.length];
    const posicoes = new Float32Array(linhas * colunas * 3);
    const dados = new Float32Array(linhas * colunas * 4);
    const p = new Vector2();
    const antes = new Vector2();
    for (let j = 0; j < linhas; j++) {
      const d = ds[j]!;
      let andado = 0;
      // O zero do comprimento fica no pé da onda, para a textura não escorregar entre cortes.
      let noPe = 0;
      for (let i = 0; i < colunas; i++) {
        curvaDaOnda(d, ss[i]!, p);
        if (i) andado += p.distanceTo(antes);
        if (ss[i]! <= 4) noPe = andado;
        antes.copy(p);
        const k = j * colunas + i;
        posicoes.set([p.x, p.y, d], k * 3);
        dados[k * 4] = andado;
        dados[k * 4 + 1] = espumaEm(d, ss[i]!);
        dados[k * 4 + 2] = degrau(3, 8, p.y) * degrau(-6, 3, d) * degrau(5.6, 8.4, ss[i]!) * degrau(11.4, 9, ss[i]!);
        dados[k * 4 + 3] = ss[i]!;
      }
      for (let i = 0; i < colunas; i++) dados[(j * colunas + i) * 4]! -= noPe;
    }
    const indices: number[] = [];
    for (let j = 0; j < linhas - 1; j++) {
      for (let i = 0; i < colunas - 1; i++) {
        const k = j * colunas + i;
        indices.push(k, k + colunas, k + 1, k + 1, k + colunas, k + colunas + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(posicoes, 3));
    g.setAttribute('dados', new BufferAttribute(dados, 4));
    g.setIndex(indices);
    g.computeVertexNormals();
    super(
      g,
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: { ...uniformes, ondas: { value: texturaDeOndas() } },
        vertexShader: /* glsl */ `
          attribute vec4 dados;
          uniform float tempo;
          varying vec3 vMundo;
          varying vec3 vN;
          varying vec4 vDados;
          varying float vD;
          void main() {
            vec3 p = position;
            vD = position.z;
            vDados = dados;
            vN = normal;
            vec4 m = modelMatrix * vec4(p, 1.0);
            // A espuma ferve: a malha branca sobe e desce.
            float ferve = dados.y * smoothstep(-3.0, -12.0, vD);
            m.xyz += normal * ferve * (sin(m.z * 1.3 + tempo * 5.0) * sin(m.x * 1.1 - tempo * 4.0) * 0.45 + sin(m.z * 0.45 - tempo * 2.0) * 0.4);
            vMundo = m.xyz;
            gl_Position = projectionMatrix * viewMatrix * m;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D ondas;
          uniform float tempo;
          uniform vec3 sol, ceuAlto, ceuBaixo;
          uniform vec4 esteira;
          varying vec3 vMundo;
          varying vec3 vN;
          varying vec4 vDados;
          varying float vD;
          void main() {
            vec3 daCamera = vMundo - cameraPosition;
            float longe = length(daCamera);
            vec3 d = daCamera / longe;
            vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
            float a = vDados.x;
            // Vista de quem anda com a onda, a água toda corre para ela e sobe pela face.
            float sobe = a - tempo * 4.2;
            vec2 q = vec2(sobe, vMundo.z);
            vec3 r1 = texture2D(ondas, q / vec2(9.0, 34.0)).rgb;
            vec3 r2 = texture2D(ondas, q / vec2(3.1, 13.0) + vec2(tempo * 0.02, 0.4)).rgb;
            vec3 r3 = texture2D(ondas, q / vec2(1.7, 3.2) + vec2(0.2, tempo * 0.05)).rgb;
            float perto = 1.0 - smoothstep(20.0, 120.0, longe);
            vec3 acima = normalize(cross(vec3(0.0, 0.0, 1.0), n));
            vec2 inclina = (r1.rg - 0.5) * 0.8 + (r2.rg - 0.5) * 0.65 * perto + (r3.rg - 0.5) * 0.4 * perto;
            vec3 nr = normalize(n + acima * inclina.x + vec3(0.0, 0.0, 1.0) * inclina.y * 0.8);

            float deFrente = max(dot(-d, nr), 0.0);
            float fresnel = 0.06 + 0.94 * pow(1.0 - deFrente, 4.0);
            vec3 r = reflect(d, nr);
            vec3 ceu = mix(ceuBaixo, ceuAlto, smoothstep(0.0, 0.7, abs(r.y)));
            float altura = clamp(vMundo.y / 8.0, 0.0, 1.0);
            // Riscos compridos, como no clipe: a face é feita deles.
            float risco = smoothstep(0.30, 0.72, r1.b * 0.55 + r2.b * 0.45);
            vec3 funda = mix(vec3(0.075, 0.20, 0.50), vec3(0.11, 0.33, 0.68), altura);
            vec3 clara = mix(vec3(0.20, 0.42, 0.78), vec3(0.36, 0.70, 0.94), altura);
            vec3 agua = mix(funda, clara, risco);
            // Luz que atravessa a parede fina perto da crista.
            agua = mix(agua, vec3(0.50, 0.88, 0.96), vDados.z * (0.35 + 0.45 * r2.b));
            float luz = 0.62 + 0.5 * max(dot(nr, sol), 0.0);
            vec3 cor = mix(agua * luz, ceu, min(0.72, fresnel * 0.8));
            cor += vec3(1.0, 0.98, 0.92) * pow(max(dot(r, sol), 0.0), 90.0) * 0.75 * perto;

            // Espuma: a que cai do lábio, a que sobra em rendas e a esteira.
            float renda = r2.b * 0.5 + r3.b * 0.5;
            float espuma = smoothstep(0.62, 0.30, renda + 0.62 - vDados.y * 1.25);
            espuma *= step(0.01, vDados.y);
            float atras = esteira.x - vD;
            float largo = 0.35 + atras * 0.13;
            float fora = abs(a - esteira.y - atras * esteira.w) / largo;
            float rastro = esteira.z * step(0.0, atras) * exp(-atras * 0.11) * (smoothstep(1.25, 0.8, fora) * smoothstep(0.35, 1.0, fora) + 0.75 * smoothstep(1.0, 0.0, fora) * exp(-atras * 0.25));
            espuma = max(espuma, smoothstep(0.30, 0.62, rastro * (0.45 + renda * 0.9)));
            vec3 branca = mix(vec3(0.56, 0.76, 0.95), vec3(1.0), clamp(0.35 + 0.55 * max(dot(nr, sol), 0.0) + (r3.b - 0.5) * 0.7 + altura * 0.2, 0.0, 1.0));
            cor = mix(cor, branca, clamp(espuma, 0.0, 1.0));

            float nevoa = 1.0 - exp(-pow(longe / 420.0, 1.6));
            cor = mix(cor, ceuBaixo, nevoa * 0.92);
            gl_FragColor = vec4(cor, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
  }
}

/** Quanto de espuma nasce em cada ponto da onda, de 0 a 1. */
function espumaEm(d: number, s: number): number {
  // Lábio e tudo o que já caiu.
  const labio = degrau(3.5, -1.5, d) * degrau(8.1, 9, s) * degrau(11.6, 10.2, s);
  const caida = degrau(-7, -13, d) * degrau(2, 3.2, s) * degrau(12.6, 10.6, s);
  // Rendas que sobem a face logo à frente da quebra e o mar mexido que fica para trás.
  const rendas = degrau(11, 0, d) * degrau(3.6, 5.2, s) * degrau(9.4, 7.8, s) * 0.34;
  const batida = degrau(1, -8, d) * degrau(1.6, 2.6, s) * degrau(6, 4.4, s) * 0.75;
  const velha = degrau(-20, -60, d) * 0.4 * degrau(1.2, 3, s) * degrau(13.4, 11, s);
  return limitar(Math.max(labio, caida * (1 - degrau(-60, -160, d) * 0.6), rendas, batida, velha), 0, 1);
}

/** Tufos de espuma que explodem onde o lábio bate, e a névoa que o vento tira da crista. */
export class Explosao extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(quantos = 520) {
    const s = new Sorteio(61);
    const plano = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plano.index;
    g.setAttribute('position', plano.attributes['position']!);
    g.setAttribute('uv', plano.attributes['uv']!);
    const berco = new Float32Array(quantos * 4);
    const salto = new Float32Array(quantos * 4);
    const p = new Vector2();
    for (let i = 0; i < quantos; i++) {
      const crista = i % 5 === 0;
      const d = crista ? s.entre(-7, 6) : 1 - 34 * s.valor() ** 1.35;
      // Antes de cair, o tufo sai da ponta do lábio; depois, do monte de espuma.
      curvaDaOnda(d, crista ? s.entre(9.4, 10.2) : d > -11 ? s.entre(8.8, 9.6) : s.entre(4.5, 9.5), p);
      const [x, y] = [p.x + s.entre(-0.6, 0.6), p.y + s.entre(-0.3, 0.4)];
      berco.set([x, y, d, s.valor()], i * 4);
      if (crista) salto.set([s.entre(1, 3), s.entre(0.8, 2.4), s.entre(0.7, 1.5), 0.45], i * 4);
      else salto.set([s.entre(-3.6, 0.4), s.entre(1.2, 5.6) * (d > -14 ? 1.15 : 0.7), s.entre(1.5, 3.9), s.entre(0.75, 1)], i * 4);
    }
    g.setAttribute('berco', new InstancedBufferAttribute(berco, 4));
    g.setAttribute('salto', new InstancedBufferAttribute(salto, 4));
    g.instanceCount = quantos;
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...uniformes, tufo: { value: texturaDeTufo() } },
        vertexShader: /* glsl */ `
          attribute vec4 berco, salto;
          uniform float tempo;
          varying vec2 vUv;
          varying float vAlfa;
          varying float vAlto;
          void main() {
            float ritmo = 0.55 + 0.35 * berco.w;
            float ciclo = tempo * ritmo + berco.w * 17.0;
            float vida = fract(ciclo);
            float t = vida / ritmo;
            float giro = berco.w * 40.0 + floor(ciclo) * 2.4 + t * (berco.w - 0.5) * 1.6;
            vec3 p = berco.xyz + vec3(salto.x, salto.y, -2.6) * t;
            p.y -= 3.6 * t * t;
            p.y = max(p.y, 0.3);
            float tam = salto.z * (0.55 + vida * 1.25);
            vec4 visao = viewMatrix * modelMatrix * vec4(p, 1.0);
            vec2 q = mat2(cos(giro), sin(giro), -sin(giro), cos(giro)) * position.xy * tam;
            visao.xy += q;
            // Chega perto da câmera e some, em vez de tampar a tela.
            vAlfa = salto.w * smoothstep(0.0, 0.12, vida) * (1.0 - smoothstep(0.45, 1.0, vida)) * smoothstep(1.5, 5.0, -visao.z);
            vUv = uv;
            vAlto = clamp(p.y / 8.0 + position.y * 0.4, 0.0, 1.0);
            gl_Position = projectionMatrix * visao;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tufo;
          varying vec2 vUv;
          varying float vAlfa;
          varying float vAlto;
          void main() {
            vec4 t = texture2D(tufo, vUv);
            float a = t.a * vAlfa;
            if (a < 0.01) discard;
            vec3 cor = mix(vec3(0.60, 0.80, 0.96), vec3(1.0), clamp(t.r * 0.8 + vAlto * 0.45, 0.0, 1.0));
            gl_FragColor = vec4(cor, a);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 5;
  }
}
