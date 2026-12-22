import {
  AdditiveBlending,
  Color,
  type ColorRepresentation,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  type PerspectiveCamera,
  ShaderMaterial,
  Vector3,
} from 'three';
import { aproximar, limitar } from '../contas';

/** posição na linha do sol (1) ao lado oposto (-1), diâmetro em alturas de tela, forma, força, cor */
type Reflexo = [linha: number, tamanho: number, forma: 0 | 1 | 2, forca: number, cor: ColorRepresentation];

const CLARAO = 0;
const DISCO = 1;
const HEXAGONO = 2;

const REFLEXOS: Reflexo[] = [
  [1, 1.7, CLARAO, 0.55, '#ffe2b8'],
  [1, 0.42, CLARAO, 1.3, '#fffbe8'],
  [0.78, 0.13, DISCO, 0.16, '#cfe0ff'],
  [0.62, 0.2, HEXAGONO, 0.2, '#a9c4ff'],
  [0.5, 0.09, DISCO, 0.3, '#dbe7ff'],
  [0.36, 0.15, HEXAGONO, 0.24, '#b8ccff'],
  [0.2, 0.06, DISCO, 0.34, '#ffffff'],
  [0.06, 0.22, DISCO, 0.13, '#ffd9b0'],
  [-0.12, 0.12, HEXAGONO, 0.26, '#a5c0ff'],
  [-0.3, 0.27, DISCO, 0.15, '#8fb0ff'],
  [-0.48, 0.1, HEXAGONO, 0.28, '#cfe0ff'],
  [-0.75, 0.34, HEXAGONO, 0.12, '#9db6ff'],
];

/** Reflexo de lente contra o sol: clarão e discos numa linha que cruza o centro da tela. */
export class Lente extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  #forca = 0;
  readonly #sol = new Vector3();

  constructor(private readonly direcao: Vector3) {
    const plano = new PlaneGeometry(1, 1);
    const geometria = new InstancedBufferGeometry();
    geometria.index = plano.index;
    geometria.setAttribute('position', plano.attributes['position']!);
    geometria.instanceCount = REFLEXOS.length;
    const dados = new Float32Array(REFLEXOS.length * 4);
    const cores = new Float32Array(REFLEXOS.length * 3);
    REFLEXOS.forEach(([linha, tamanho, forma, forca, cor], i) => {
      dados.set([linha, tamanho, forma, forca], i * 4);
      new Color(cor).toArray(cores, i * 3);
    });
    geometria.setAttribute('dados', new InstancedBufferAttribute(dados, 4));
    geometria.setAttribute('cor', new InstancedBufferAttribute(cores, 3));
    super(
      geometria,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { sol: { value: [0, 0] }, aspecto: { value: 1 }, forca: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec4 dados;
          attribute vec3 cor;
          uniform vec2 sol;
          uniform float aspecto;
          varying vec2 vUv;
          varying vec3 vCor;
          varying float vForma;
          void main() {
            vUv = position.xy * 2.0;
            vCor = cor * dados.w;
            vForma = dados.z;
            gl_Position = vec4(sol * dados.x + position.xy * dados.y * 2.0 / vec2(aspecto, 1.0), 0.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float forca;
          varying vec2 vUv;
          varying vec3 vCor;
          varying float vForma;
          void main() {
            float r = length(vUv);
            float a;
            if (vForma < 0.5) {
              a = pow(max(0.0, 1.0 - r), 2.6);
            } else {
              if (vForma > 1.5) {
                vec2 q = abs(vUv);
                r = max(q.y * 0.866 + q.x * 0.5, q.x);
              }
              a = (1.0 - smoothstep(0.86, 0.95, r)) * (0.55 + 0.45 * r * r);
            }
            gl_FragColor = vec4(vCor * a * forca, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 900;
  }

  /** `visivel` diz quanto do sol a câmera vê, de 0 a 1. Chame depois de mover a câmera. */
  atualizar(camera: PerspectiveCamera, visivel: number, dt: number): void {
    camera.updateMatrixWorld();
    this.#sol.copy(this.direcao).multiplyScalar(1000).add(camera.position).project(camera);
    const { x, y, z } = this.#sol;
    const naFrente = z < 1;
    const borda = limitar(1.5 - Math.max(Math.abs(x), Math.abs(y)), 0, 0.5) * 2;
    this.#forca = aproximar(this.#forca, naFrente ? visivel * borda : 0, 11, dt);
    this.visible = this.#forca > 0.004;
    const u = this.material.uniforms;
    u['sol']!.value = [x, y];
    u['aspecto']!.value = camera.aspect;
    u['forca']!.value = this.#forca;
  }
}
