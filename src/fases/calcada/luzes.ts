import {
  AddEquation, AdditiveBlending, Color, type ColorRepresentation, CustomBlending, DstColorFactor, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, MinEquation, OneFactor, type PerspectiveCamera, PlaneGeometry, ReverseSubtractEquation, ShaderMaterial, type ShaderMaterialParameters, Vector3, ZeroFactor,
} from 'three';
import { aproximar, limitar } from '../../motor/contas';

const plano = () => new PlaneGeometry(2, 2);

/** Uma cor só, misturado com a tela inteira pela placa de vídeo, sem passada extra. */
class Lavagem extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(valor: Color, ordem: number, mistura: Pick<ShaderMaterialParameters, 'blendEquation' | 'blendSrc' | 'blendDst'>) {
    super(
      plano(),
      new ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false,
        blending: CustomBlending, blendEquationAlpha: AddEquation, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, ...mistura,
        uniforms: { valor: { value: valor } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform vec3 valor; void main() { gl_FragColor = vec4(valor, 1.0); }',
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = ordem;
  }
}

/**
 * Curva de contraste da imagem inteira: `c × (c + ganho)`, com `c` já sem o véu de `preto`. Fecha a sombra e segura o
 * claro. `teto` corta antes o que passaria do branco: parede no sol e pele não estouram. Fica por cima da cena e por baixo
 * do sol e dos reflexos da lente.
 */
export class Contraste extends Group {
  constructor(preto: number, ganho: number, teto: Color) {
    super();
    this.add(
      new Lavagem(teto, 888, { blendEquation: MinEquation, blendSrc: OneFactor, blendDst: OneFactor }),
      new Lavagem(new Color(preto, preto, preto), 889, { blendEquation: ReverseSubtractEquation, blendSrc: OneFactor, blendDst: OneFactor }),
      new Lavagem(new Color(ganho, ganho, ganho), 890, { blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: DstColorFactor }),
    );
  }
}

/** O clarão do sol, preso ao céu: prédio, palmeira e personagem passam na frente dele. */
export class Clarao extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(direcao: Vector3, cor: ColorRepresentation, volta: ColorRepresentation) {
    super(
      plano(),
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending,
        uniforms: { direcao: { value: direcao.clone().normalize() }, cor: { value: new Color(cor) }, volta: { value: new Color(volta) } },
        vertexShader: /* glsl */ `
          uniform vec3 direcao;
          varying vec2 vUv;
          void main() {
            vUv = position.xy;
            vec4 p = viewMatrix * vec4(direcao, 0.0) * 900.0;
            p.xy += position.xy * 330.0;
            p.w = 1.0;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 cor, volta;
          varying vec2 vUv;
          void main() {
            float r = length(vUv);
            float some = 1.0 - smoothstep(0.55, 1.0, r);
            gl_FragColor = vec4((cor * (smoothstep(0.08, 0.035, r) + 0.6 * exp(-r * r * 120.0)) + volta * exp(-r * 4.2)) * some, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 895;
  }
}

/** Mancha na lente: lugar na linha do sol (1) ao lado oposto (-1), diâmetro em alturas de tela, força e cor. */
const MANCHAS: readonly (readonly [linha: number, tamanho: number, forca: number, cor: ColorRepresentation])[] = [
  [1, 1.5, 0.3, '#ffb888'],
  [0.66, 0.1, 0.1, '#ffd9c0'],
  [0.42, 0.17, 0.075, '#ffc8a0'],
  [-0.22, 0.12, 0.07, '#d8c8ff'],
  [-0.5, 0.26, 0.055, '#c0b0ff'],
];

/** Reflexo de lente fraco e redondo, que aparece por instantes e some quando algo cobre o sol. */
export class Reflexos extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  readonly #sol = new Vector3();
  readonly #antes = new Vector3();
  #forca = 0;
  /** Quanto o sol andou na tela: as manchas só acendem com a câmera em movimento. */
  #agito = 0;

  constructor(private readonly direcao: Vector3) {
    const base = plano();
    const g = new InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes['position']!);
    g.instanceCount = MANCHAS.length;
    g.setAttribute('dados', new InstancedBufferAttribute(new Float32Array(MANCHAS.flatMap(([l, t, f]) => [l, t, f])), 3));
    g.setAttribute('tom', new InstancedBufferAttribute(new Float32Array(MANCHAS.flatMap(m => new Color(m[3]).toArray())), 3));
    super(
      g,
      new ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
        uniforms: { sol: { value: [0, 0] }, aspecto: { value: 1 }, veu: { value: 0 }, manchas: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 dados, tom;
          uniform vec2 sol;
          uniform float aspecto, veu, manchas;
          varying vec2 vUv;
          varying vec3 vTom;
          varying float vVeu;
          void main() {
            vUv = position.xy;
            vVeu = step(0.99, dados.x);
            vTom = tom * dados.z * mix(manchas, veu, vVeu);
            gl_Position = vec4(sol * dados.x + position.xy * dados.y / vec2(aspecto, 1.0), 0.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vTom;
          varying float vVeu;
          void main() {
            float r = length(vUv);
            float a = mix(1.0 - smoothstep(0.35, 1.0, r), pow(max(0.0, 1.0 - r), 2.4), vVeu);
            gl_FragColor = vec4(vTom * a, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 900;
  }

  atualizar(camera: PerspectiveCamera, visivel: number, dt: number): void {
    camera.updateMatrixWorld();
    this.#sol.copy(this.direcao).multiplyScalar(1000).add(camera.position).project(camera);
    const { x, y, z } = this.#sol;
    const borda = z < 1 ? limitar(1.3 - Math.max(Math.abs(x), Math.abs(y)), 0, 0.4) * 2.5 : 0;
    this.#forca = aproximar(this.#forca, visivel * borda, 9, dt);
    const andou = dt > 0 ? Math.min(Math.hypot(x - this.#antes.x, y - this.#antes.y) / dt, 1.5) : 0;
    this.#antes.copy(this.#sol);
    this.#agito = aproximar(this.#agito, limitar(andou * 2 - 0.2, 0, 1), 3, dt);
    const u = this.material.uniforms;
    u['sol']!.value = [x, y];
    u['aspecto']!.value = camera.aspect;
    u['veu']!.value = this.#forca;
    u['manchas']!.value = this.#forca * this.#agito;
  }
}

export interface Neon {
  x: number;
  y: number;
  z: number;
  largura: number;
  altura: number;
  cor: ColorRepresentation;
  forca?: number;
}

/** Halo em volta de cada néon, sempre de frente para a câmera. */
export function criarHalos(neons: readonly Neon[]): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const base = plano();
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes['position']!);
  g.instanceCount = neons.length;
  g.setAttribute('lugar', new InstancedBufferAttribute(new Float32Array(neons.flatMap(n => [n.x, n.y, n.z])), 3));
  g.setAttribute('meia', new InstancedBufferAttribute(new Float32Array(neons.flatMap(n => [n.largura / 2, n.altura / 2])), 2));
  g.setAttribute('tom', new InstancedBufferAttribute(new Float32Array(neons.flatMap(n => new Color(n.cor).multiplyScalar(n.forca ?? 0.5).toArray())), 3));
  const halos = new Mesh(
    g,
    new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 lugar, tom;
        attribute vec2 meia;
        varying vec2 vUv;
        varying vec3 vTom;
        void main() {
          vUv = position.xy;
          vec4 p = viewMatrix * vec4(lugar, 1.0);
          float longe = -p.z;
          vTom = tom * smoothstep(1.0, 5.0, longe) * (1.0 - smoothstep(60.0, 130.0, longe));
          // Meio metro à frente, para a própria placa não cortar o halo.
          p.xyz *= 1.0 - 0.5 / max(longe, 1.0);
          p.xy += position.xy * meia;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vTom;
        void main() {
          float a = max(0.0, 1.0 - length(vUv));
          gl_FragColor = vec4(vTom * a * a, 1.0);
        }`,
    }),
  );
  halos.frustumCulled = false;
  halos.renderOrder = 510;
  return halos;
}
