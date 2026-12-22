import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  ShaderMaterial,
  type Vector3,
} from 'three';
import { Sorteio } from '../sorteio';

const VERTICE_COMUM = /* glsl */ `
  uniform float alturaDaTela;
  float pixels(float metros, vec4 visao) {
    return metros * projectionMatrix[1][1] * alturaDaTela * 0.5 / max(0.05, -visao.z);
  }`;

/** Disco claro de borda macia, como neve e poeira fora de foco. */
const FRAGMENTO = /* glsl */ `
  uniform vec3 cor;
  varying float vAlfa;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.55, 1.0, r)) * vAlfa;
    if (a < 0.004) discard;
    gl_FragColor = vec4(cor, a);
  }`;

const alturaDaTela = { value: 1080 };
/** O motor avisa a altura da tela em pixels, para o disco ter o tamanho certo em metros. */
export const definirAlturaDaTela = (pixels: number) => {
  alturaDaTela.value = pixels;
};

export interface Emissao {
  posicao: Vector3;
  velocidade: Vector3;
  /** Quanto a velocidade varia para cada lado, em metros por segundo. */
  espalhar?: number;
  /** Segundos. */
  vida?: number;
  /** Diâmetro em metros. */
  tamanho?: number;
  alfa?: number;
}

/** Nuvem de discos com vida curta: neve da prancha, poeira, faísca. Reaproveita os mais velhos. */
export class Discos extends Points<BufferGeometry, ShaderMaterial> {
  gravidade = -6;
  /** Freio do ar, por segundo. */
  arrasto = 1.2;

  readonly #capacidade: number;
  readonly #posicoes: Float32Array;
  readonly #dados: Float32Array;
  readonly #velocidades: Float32Array;
  readonly #vidas: Float32Array;
  readonly #sorteio = new Sorteio(7);
  #proximo = 0;
  #vivos = 0;

  constructor(capacidade: number, cor: ColorRepresentation = '#ffffff', somar = false) {
    const geometria = new BufferGeometry();
    const posicoes = new Float32Array(capacidade * 3);
    const dados = new Float32Array(capacidade * 2);
    geometria.setAttribute('position', new BufferAttribute(posicoes, 3).setUsage(DynamicDrawUsage));
    geometria.setAttribute('dados', new BufferAttribute(dados, 2).setUsage(DynamicDrawUsage));
    super(
      geometria,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: somar ? AdditiveBlending : NormalBlending,
        uniforms: { cor: { value: new Color(cor) }, alturaDaTela },
        vertexShader: /* glsl */ `
          attribute vec2 dados;
          varying float vAlfa;
          ${VERTICE_COMUM}
          void main() {
            vec4 visao = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * visao;
            float p = pixels(dados.x, visao);
            vAlfa = dados.y * smoothstep(0.3, 1.0, -visao.z) * min(1.0, p);
            gl_PointSize = dados.y <= 0.0 ? 0.0 : clamp(p, 1.0, 220.0);
          }`,
        fragmentShader: FRAGMENTO,
      }),
    );
    this.#capacidade = capacidade;
    this.#posicoes = posicoes;
    this.#dados = dados;
    this.#velocidades = new Float32Array(capacidade * 3);
    // vida que resta, vida total, tamanho, transparência
    this.#vidas = new Float32Array(capacidade * 4);
    this.frustumCulled = false;
  }

  emitir({ posicao, velocidade, espalhar = 1, vida = 0.8, tamanho = 0.1, alfa = 0.9 }: Emissao): void {
    const i = this.#proximo;
    this.#proximo = (i + 1) % this.#capacidade;
    const s = this.#sorteio;
    const solto = () => (s.valor() + s.valor() - 1) * espalhar;
    this.#posicoes.set([posicao.x, posicao.y, posicao.z], i * 3);
    this.#velocidades.set([velocidade.x + solto(), velocidade.y + solto(), velocidade.z + solto()], i * 3);
    const v = vida * s.entre(0.6, 1.3);
    this.#vidas.set([v, v, tamanho * s.entre(0.5, 1.5), alfa], i * 4);
    this.#vivos = Math.max(this.#vivos, v);
  }

  atualizar(dt: number): void {
    if (this.#vivos <= 0) {
      this.visible = false;
      return;
    }
    this.visible = true;
    this.#vivos -= dt;
    // Conta exata do freio com a gravidade: somando quadro a quadro, a altura mudaria com a taxa do monitor.
    const { arrasto } = this;
    const freio = Math.exp(-arrasto * dt);
    const anda = arrasto > 1e-6 ? (1 - freio) / arrasto : dt;
    const cai = arrasto > 1e-6 ? (this.gravidade * (dt - anda)) / arrasto : (this.gravidade * dt * dt) / 2;
    const p = this.#posicoes;
    const v = this.#velocidades;
    for (let i = 0; i < this.#capacidade; i++) {
      const resta = (this.#vidas[i * 4]! -= dt);
      if (resta <= 0) {
        this.#dados[i * 2 + 1] = 0;
        continue;
      }
      const k = i * 3;
      p[k] = p[k]! + v[k]! * anda;
      p[k + 1] = p[k + 1]! + v[k + 1]! * anda + cai;
      p[k + 2] = p[k + 2]! + v[k + 2]! * anda;
      v[k] = v[k]! * freio;
      v[k + 1] = v[k + 1]! * freio + this.gravidade * anda;
      v[k + 2] = v[k + 2]! * freio;
      const t = resta / this.#vidas[i * 4 + 1]!;
      this.#dados[i * 2] = this.#vidas[i * 4 + 2]! * (1.5 - 0.5 * t);
      this.#dados[i * 2 + 1] = this.#vidas[i * 4 + 3]! * Math.min(1, t * 1.8);
    }
    this.geometry.attributes['position']!.needsUpdate = true;
    this.geometry.attributes['dados']!.needsUpdate = true;
  }
}

/** Neve ou poeira parada no ar em volta da câmera, sem fim. Tudo na placa de vídeo. */
export class Flocos extends Points<BufferGeometry, ShaderMaterial> {
  constructor(quantos = 1400, lado = 36, tamanho = 0.045, cor: ColorRepresentation = '#ffffff') {
    const s = new Sorteio(99);
    const posicoes = new Float32Array(quantos * 3);
    const sorte = new Float32Array(quantos);
    for (let i = 0; i < quantos; i++) {
      for (let k = 0; k < 3; k++) posicoes[i * 3 + k] = s.valor() * lado;
      sorte[i] = s.valor();
    }
    const geometria = new BufferGeometry();
    geometria.setAttribute('position', new BufferAttribute(posicoes, 3));
    geometria.setAttribute('sorte', new BufferAttribute(sorte, 1));
    super(
      geometria,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          cor: { value: new Color(cor) },
          alturaDaTela,
          tempo: { value: 0 },
          lado: { value: lado },
          tamanho: { value: tamanho },
        },
        vertexShader: /* glsl */ `
          attribute float sorte;
          uniform float tempo, lado, tamanho;
          varying float vAlfa;
          ${VERTICE_COMUM}
          void main() {
            vec3 queda = vec3(sin(tempo * 0.6 + sorte * 40.0) * 0.8, -tempo * (0.9 + sorte), tempo * 0.5);
            vec3 p = mod(position + queda - cameraPosition, lado) - lado * 0.5 + cameraPosition;
            vec4 visao = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * visao;
            float metros = tamanho * (0.5 + sorte * sorte * 1.6);
            float px = pixels(metros, visao);
            float longe = 1.0 - smoothstep(lado * 0.36, lado * 0.5, length(p - cameraPosition));
            vAlfa = longe * smoothstep(0.4, 1.2, -visao.z) * min(1.0, px * 0.7) * 0.9;
            gl_PointSize = clamp(px, 1.0, 60.0);
          }`,
        fragmentShader: FRAGMENTO,
      }),
    );
    this.frustumCulled = false;
  }

  atualizar(dt: number): void {
    this.material.uniforms['tempo']!.value += dt;
  }
}
