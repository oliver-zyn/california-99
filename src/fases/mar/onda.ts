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
import { fractal, ruido, Sorteio } from '../../motor/sorteio';
import { pintarGrao, texturaDeOndas } from './agua';

/** De onde vem o sol na onda: da praia, atrás da câmera, com a crista a contraluz de leve. */
export const SOL_DA_ONDA = new Vector3(-0.56, 0.52, 0.62).normalize();

/**
 * A onda corre para a praia (-X) e quebra ao longo de +Z. Vista do ponto onde quebra, a forma dela
 * não muda: `d` é a distância à frente desse ponto, e cada corte em `d` é uma curva de 15 pontos,
 * do mar liso da praia, pela face, até as costas da onda. Quem surfa e quem desenha leem a mesma.
 */
type Corte = readonly (readonly [x: number, y: number])[];

const LISO: Corte = [
  [-900, 0], [-60, 0], [-16, 0], [-10, 0.02], [-6, 0.1], [-3, 0.3], [-0.5, 0.65], [2, 1.05], [4.5, 1.35], [7, 1.45], [10, 1.35], [14, 1], [20, 0.5], [44, 0], [900, 0],
];
const OMBRO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.1], [-10, -0.1], [-6, 0.2], [-2.6, 1.5], [0.2, 3.7], [2.6, 6.2], [4.8, 8.3], [7.2, 9.4], [10.6, 9], [16, 5.8], [25, 2.2], [44, 0], [900, 0],
];
const PAREDE: Corte = [
  [-900, 0], [-60, 0], [-16, -0.3], [-10, -0.7], [-5.6, -0.4], [-1.6, 1], [1.7, 3.7], [3.9, 7.3], [4.9, 10.8], [5.6, 13], [8.8, 12.8], [15, 8.4], [24, 3.4], [44, 0], [900, 0],
];
const LABIO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.3], [-10, -0.7], [-5, -0.6], [-0.4, 0.9], [2.8, 4.1], [3.7, 8.2], [1.6, 11.3], [-2.8, 11.6], [-1, 13.2], [7, 11.9], [19, 5], [44, 0], [900, 0],
];
const TUBO: Corte = [
  [-900, 0], [-60, 0], [-16, -0.2], [-10, -0.5], [-4.6, -0.5], [-0.2, 0.9], [3, 3.9], [2.8, 7.6], [-1.8, 9.2], [-7.6, 0.6], [-6, 7.8], [3.6, 11.9], [17, 5.6], [44, 0], [900, 0],
];
const ESPUMA: Corte = [
  [-900, 0], [-60, 0], [-19, 0.1], [-15, 1.4], [-12, 3.4], [-9.4, 5], [-6.8, 6.2], [-4, 7], [-1.2, 7.5], [2, 7.5], [6, 6.8], [12, 4.6], [20, 2], [44, 0], [900, 0],
];
const RESTO: Corte = ESPUMA.map(([x, y]) => [x, y * 0.35] as const);

const CORTES: readonly (readonly [d: number, corte: Corte])[] = [
  [-120, RESTO], [-24, ESPUMA], [-9, TUBO], [-1.5, LABIO], [7, PAREDE], [40, OMBRO], [150, LISO],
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

/** Altura da água, vista de cima, no corte `d` e em `x`: a câmera fica acima dela. */
export function aguaEm(d: number, x: number): number {
  let y = 0;
  curvaDaOnda(d, 2, a2);
  for (let s = 2.15; s <= CRISTA; s += 0.15) {
    curvaDaOnda(d, s, b2);
    if (a2.x <= x && b2.x > x) y = misturar(a2.y, b2.y, (x - a2.x) / (b2.x - a2.x));
    a2.copy(b2);
  }
  return y;
}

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

/** Até onde a espuma já desceu na altura `f` da face: na crista ela vai bem à frente do pé. */
export const linhaDaEspuma = (f: number): number => 2.2 + 7.4 * limitar(f, 0, 1.15) ** 1.5;

let riscos: ReturnType<typeof pintarTextura> | null = null;
/** Riscos compridos da face. Vermelho e verde são o relevo; azul, a altura; X atravessa e Y acompanha a onda. */
const texturaDeRiscos = () =>
  (riscos ??= compartilhar(
    pintarGrao(
      512,
      (u, v) => {
        const t = ruido(u * 3, v * 3, 61, 3) * 0.5;
        const largo = fractal(u * 7 + t, v * 3 + t, 4, 62, 1);
        const fino = 1 - Math.abs(ruido(u * 34 + t * 3, v * 5 + t * 2, 63, 1)) * 2.2;
        return limitar(largo * 0.9 + fino * 0.35 - 0.1, -1, 1);
      },
      2.2,
    ),
  ));

let nuvens: ReturnType<typeof pintarTextura> | null = null;
/** Nuvens de verão, gordas e brancas, para o céu do motor. Repetem-se sem emenda também na altura. */
export const nuvensDaOnda = () => {
  if (nuvens) return nuvens;
  const t = 512;
  const densa = new Float32Array(t * t);
  for (let j = 0; j < t; j++) {
    for (let i = 0; i < t; i++) {
      const [u, v] = [(i / t) * 8, (j / t) * 8];
      const torce = fractal(u, v, 3, 5, 8) * 0.45;
      const bolhas = 1 - Math.abs(fractal(u * 2 + torce, v * 2 + torce, 5, 21, 16)) * 2.4;
      const forma = fractal(u * 0.5 + torce * 0.4, v * 0.5, 3, 47, 4) * 1.9;
      densa[j * t + i] = limitar(0.34 + forma * 0.75 + bolhas * 0.24, 0, 1);
    }
  }
  const em = (i: number, j: number) => densa[((j + t) % t) * t + (i % t)]!;
  return (nuvens = compartilhar(
    pintarTextura(t * 2, t, (u, v) => {
      const i = Math.round(u * t * 2);
      const j = Math.round(v * t);
      let acima = 0;
      for (let k = 1; k <= 6; k++) acima += em(i + k * 2, j + k * 4);
      const luz = limitar(1.1 - (acima / 6) * 0.62 + (em(i, j) - em(i + 3, j + 5)) * 1.9, 0, 1);
      return [em(i, j), luz, 0];
    }),
  ));
};

let bruma: ReturnType<typeof pintarTextura> | null = null;
/** Tufo de espuma: borrão redondo, ralo na beira e desigual no meio. Vermelho é a luz, transparência é a forma. */
const texturaDeTufo = () =>
  (bruma ??= compartilhar(
    pintarTextura(128, 128, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const n = fractal(u * 5, v * 5, 5, 91) * 0.9 + Math.abs(fractal(u * 9, v * 9, 3, 93)) * 0.5;
      const a = degrau(1, 0.05, r + n * 0.16) * limitar(0.78 + n * 0.5, 0, 1);
      const luz = limitar(0.72 + (v - 0.5) * 0.35 + n * 0.55, 0, 1);
      return [luz, luz, luz, a];
    }),
  ));

/** Barbatanas com espuma ao mesmo tempo. */
export const CORTES_NA_AGUA = 4;

const uniformes = {
  tempo: { value: 0 },
  /** Z do mundo onde a onda está quebrando. */
  quebra: { value: 0 },
  sol: { value: SOL_DA_ONDA },
  ceuAlto: { value: new Color('#3d5fd0') },
  ceuBaixo: { value: new Color('#a9b8f8') },
  /** `d`, posição na curva, força e inclinação da esteira de quem surfa. */
  esteira: { value: [0, 0, 0, 0] },
  /** Meio do tubarão e para onde ele aponta: os tufos de espuma se desfazem antes de tocar nele. */
  tubarao: { value: new Vector3() },
  eixoDoTubarao: { value: new Vector3(0, 0, 1) },
  /** O mesmo lugar das barbatanas que cortam a face: posição na curva, `d` e força da espuma em volta. */
  cortes: { value: Array.from({ length: CORTES_NA_AGUA }, () => new Vector3()) },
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
        dados[k * 4 + 2] = degrau(5, 12, p.y) * degrau(-6, 3, d) * degrau(5.6, 8.4, ss[i]!) * degrau(11.4, 9, ss[i]!);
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
        uniforms: { ...uniformes, ondas: { value: texturaDeOndas() }, riscos: { value: texturaDeRiscos() } },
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
          uniform sampler2D ondas, riscos;
          uniform float tempo;
          uniform vec3 sol, ceuAlto, ceuBaixo;
          uniform vec4 esteira;
          uniform vec3 cortes[${CORTES_NA_AGUA}];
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
            // Os riscos sobem a face em diagonal, abrindo para a frente.
            vec2 qr = vec2(sobe + vMundo.z * 0.16, vMundo.z);
            float perto = 1.0 - smoothstep(20.0, 120.0, longe);
            vec3 r1 = texture2D(riscos, qr / vec2(13.0, 41.0)).rgb;
            vec3 r2 = texture2D(riscos, qr / vec2(4.3, 17.0) + vec2(tempo * 0.012, 0.4)).rgb;
            vec3 r3 = texture2D(ondas, q / vec2(1.6, 4.6) + vec2(0.2, tempo * 0.05)).rgb;
            vec3 g1 = texture2D(ondas, q / vec2(17.0, 29.0)).rgb;
            vec3 acima = normalize(cross(vec3(0.0, 0.0, 1.0), n));
            vec2 inclina = (g1.rg - 0.5) * 0.9 + (r1.rg - 0.5) * 0.7 + (r2.rg - 0.5) * 0.75 * perto + (r3.rg - 0.5) * 0.45 * perto;
            vec3 nr = normalize(n + acima * inclina.x + vec3(0.0, 0.0, 1.0) * inclina.y * 0.8);

            float deFrente = max(dot(-d, nr), 0.0);
            float fresnel = 0.05 + 0.95 * pow(1.0 - deFrente, 4.0);
            vec3 r = reflect(d, nr);
            vec3 ceu = mix(ceuBaixo, ceuAlto, smoothstep(0.0, 0.7, abs(r.y)));
            float altura = clamp(vMundo.y / 12.0, 0.0, 1.0);
            float risco = smoothstep(0.34, 0.74, r1.b * 0.5 + r2.b * 0.35 + g1.b * 0.2);
            vec3 funda = mix(vec3(0.07, 0.17, 0.42), vec3(0.10, 0.29, 0.55), altura);
            vec3 clara = mix(vec3(0.27, 0.46, 0.76), vec3(0.42, 0.71, 0.90), altura);
            vec3 agua = mix(funda, clara, risco);
            // Luz que atravessa a parede fina perto da crista.
            agua = mix(agua, vec3(0.55, 0.88, 0.95), vDados.z * (0.25 + 0.5 * r2.b));
            // Debaixo do lábio a parede fecha em sombra: é o escuro que faz a espuma saltar.
            agua *= 1.0 - 0.5 * smoothstep(0.35, 0.8, altura) * smoothstep(0.35, -0.25, n.y) * smoothstep(4.0, 9.0, vD);
            float luz = 0.55 + 0.6 * max(dot(nr, sol), 0.0);
            // Fios miúdos, só perto: dão nitidez à água que passa rente à câmera.
            float miudo = texture2D(riscos, qr / vec2(1.5, 7.0) + vec2(tempo * 0.02, 0.1)).b * 0.6 + texture2D(riscos, qr / vec2(0.45, 2.6)).b * 0.4 - 0.5;
            agua *= 1.0 + miudo * 0.8 * (1.0 - smoothstep(4.0, 26.0, longe));
            vec3 cor = mix(agua * luz, ceu, min(0.6, fresnel * 0.7));
            cor += vec3(0.95, 0.98, 1.0) * pow(max(dot(r, sol), 0.0), 60.0) * 0.45 * perto;

            // Espuma: a cortina que desce a face, rendas que correm na frente dela e o mar batido atrás.
            // Ela fica para trás enquanto a onda anda, e rola face abaixo.
            vec2 qe = vec2(a + tempo * 1.6, vMundo.z - tempo * 3.0);
            float bolo = texture2D(ondas, qe / 7.0).b * 0.55 + texture2D(ondas, qe / 2.7 + 0.3).b * 0.3 + texture2D(ondas, qe / 0.9).b * 0.15;
            // Faixa larga: a beira da espuma é um véu que some na água, nunca um recorte.
            float espuma = smoothstep(0.24, 0.96, vDados.y * 1.14 + (bolo - 0.5) * 1.25 * smoothstep(0.0, 0.25, vDados.y));
            float atras = esteira.x - vD;
            float entra = smoothstep(-0.4, 2.2, atras);
            float largo = 0.30 + max(atras, 0.0) * 0.10;
            float fora = abs(a - esteira.y - atras * esteira.w) / largo;
            float fiapo = 0.35 * r2.b + 0.65 * bolo;
            float rastro = esteira.z * entra * exp(-max(atras, 0.0) * 0.16) * (smoothstep(1.5, 0.8, fora) * smoothstep(0.2, 1.0, fora) * 0.7 + 0.8 * smoothstep(1.1, 0.0, fora) * exp(-max(atras, 0.0) * 0.4));
            // Água mexida rente ao casco do tubarão.
            vec2 noCasco = vec2((a - esteira.y) / 0.60, (vD - esteira.x - 1.5) / 2.0);
            float beira = length(noCasco) - 1.0;
            float casco = esteira.z * smoothstep(-0.35, 0.0, beira) * smoothstep(0.55, 0.0, beira);
            float bolinha = texture2D(ondas, vec2(a, vMundo.z - tempo * 7.0) / vec2(0.8, 1.5)).b;
            // Cada barbatana abre um V de espuma atrás de si.
            for (int i = 0; i < ${CORTES_NA_AGUA}; i++) {
              float rabo = cortes[i].y - vD;
              float meio = abs(a - cortes[i].x);
              float braco = 0.10 + max(rabo, 0.0) * 0.07;
              float v = smoothstep(braco + 0.12, 0.0, abs(meio - 0.03 - max(rabo, 0.0) * 0.27)) * exp(-max(rabo, 0.0) * 0.34) * smoothstep(-0.35, 0.05, rabo);
              espuma = max(espuma, 0.8 * cortes[i].z * smoothstep(0.12, 0.80, v * (0.40 + fiapo * 1.1)));
            }
            espuma = max(espuma, 0.75 * smoothstep(0.16, 0.86, rastro * (0.30 + fiapo * 1.25)));
            espuma = max(espuma, 0.75 * casco * smoothstep(0.36, 0.84, bolinha + casco * 0.08));
            float volume = texture2D(ondas, qe / 2.7 + 0.3 + sol.xz * 0.02).b - texture2D(ondas, qe / 2.7 + 0.3).b;
            vec3 branca = mix(vec3(0.36, 0.61, 0.80), vec3(0.79, 0.85, 0.87), clamp(0.10 + 0.5 * max(dot(n, sol), 0.0) + (bolo - 0.5) * 1.3 - volume * 1.6 + altura * 0.25, 0.0, 1.0));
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
  // A cortina: tudo o que está atrás da linha que desce da crista ao pé, e a crista que já dobrou.
  const f = (s - PE) / (CRISTA - PE);
  const linha = linhaDaEspuma(f);
  const some = degrau(12.8, 10.8, s) * degrau(2.2, 3.6, s);
  const cortina = degrau(linha + 0.6, linha - 1.4, d) * some * (1 - degrau(-60, -170, d) * 0.7);
  const rendas = degrau(linha + 4.5, linha, d) * degrau(3.6, 5, s) * degrau(9.6, 8.6, s) * 0.36;
  const velha = degrau(-20, -60, d) * 0.4 * degrau(1.2, 3, s) * degrau(13.4, 11, s);
  return limitar(Math.max(cortina, rendas, velha), 0, 1);
}

/** Tufos de espuma que explodem onde o lábio bate, e a névoa que o vento tira da crista. */
export class Explosao extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(quantos = 1000) {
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
      const frente = !crista && i % 5 < 4;
      // A maior parte nasce na beira da cortina, da crista ao pé; o resto, no monte de espuma atrás.
      const f = crista ? 1 : s.valor() ** 0.8;
      const d = crista ? linhaDaEspuma(1) + s.entre(-7, 2.4) : linhaDaEspuma(f) - (frente ? s.entre(-0.5, 5) : 4 + 34 * s.valor() ** 1.3);
      curvaDaOnda(d, crista ? s.entre(8.6, 9.6) : PE + (CRISTA + 0.6 - PE) * f, p);
      const [x, y] = [p.x + s.entre(-0.7, 0.2), p.y + s.entre(-0.2, 0.5)];
      berco.set([x, y, d, s.valor()], i * 4);
      // Na crista, uma fileira de borrões grandes e ralos: é ela que tira o corte seco do lábio.
      if (crista) salto.set([s.entre(0.4, 2.2), s.entre(0.4, 1.8), s.entre(2.4, 4.6), s.entre(0.3, 0.5)], i * 4);
      else salto.set([s.entre(-3.4, -0.4), s.entre(0.6, 3.6), s.entre(1.8, 4.4) * (frente ? 0.9 : 1.3), s.entre(0.5, 0.8)], i * 4);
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
          varying vec3 vMundo;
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
            vAlto = clamp(p.y / 12.0 + position.y * 0.4, 0.0, 1.0);
            // A folha do tufo é paralela à tela: o ponto dela no mundo sai da mesma conta ao contrário.
            vMundo = cameraPosition + visao.xyz * mat3(viewMatrix);
            gl_Position = projectionMatrix * visao;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tufo;
          uniform vec3 tubarao, eixoDoTubarao;
          varying vec2 vUv;
          varying float vAlfa;
          varying float vAlto;
          varying vec3 vMundo;
          void main() {
            vec4 t = texture2D(tufo, vUv);
            // Folha chapada que atravessa o corpo do tubarão desenharia nele um anel de beira dura.
            vec3 dele = vMundo - tubarao;
            dele -= eixoDoTubarao * clamp(dot(dele, eixoDoTubarao), -2.6, 2.4);
            float a = t.a * vAlfa * smoothstep(0.75, 1.7, length(dele));
            if (a < 0.01) discard;
            vec3 cor = mix(vec3(0.38, 0.63, 0.82), vec3(0.81, 0.87, 0.89), clamp(t.r * 1.5 - 0.65 + vAlto * 0.45, 0.0, 1.0));
            gl_FragColor = vec4(cor, a);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 5;
  }
}

/** Respingo para o material de `Discos`: borrão redondo que some na beira, sem contorno nenhum. */
export const FRAGMENTO_DE_RESPINGO = /* glsl */ `
  uniform vec3 cor;
  varying float vAlfa;
  void main() {
    vec2 q = (gl_PointCoord - 0.5) * 2.0;
    float perto = max(0.0, 1.0 - dot(q, q));
    float forma = perto * perto * vAlfa;
    if (forma < 0.004) discard;
    gl_FragColor = vec4(mix(cor * vec3(0.72, 0.88, 0.97), cor, smoothstep(0.6, -0.6, q.y)), forma);
  }`;
