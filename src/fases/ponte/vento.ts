import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { limitar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal, Sorteio } from '../../motor/sorteio';
import { eixo, type Rajada, xDoCabo } from './cabo';

const POR_RAJADA = 16;
/** Metros de cada lado do cabo que a névoa percorre. */
const MEIO = 17;

/** Fiapos de névoa que o vento joga por cima do cabo: mostram de longe onde ele pega e para que lado empurra. */
export class Nevoa extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(rajadas: readonly Rajada[]) {
    const plano = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = plano.index;
    g.setAttribute('position', plano.attributes['position']!);
    g.setAttribute('uv', plano.attributes['uv']!);
    const lugares: number[] = [];
    const jeitos: number[] = [];
    const s = new Sorteio(17);
    for (const { z, lado } of rajadas) {
      for (let i = 0; i < POR_RAJADA; i++) {
        const dz = s.entre(-5, 9);
        lugares.push(xDoCabo(z), eixo(z + dz) + s.entre(-1.6, 2.6), z + dz);
        // Largura, altura, lugar no caminho e velocidade com sinal: 1 empurra para a direita da tela, que é -X.
        jeitos.push(s.entre(7, 13), s.entre(1.6, 3.4), (i + s.valor()) / POR_RAJADA, -lado * s.entre(0.42, 0.62));
      }
    }
    g.setAttribute('lugar', new InstancedBufferAttribute(new Float32Array(lugares), 3));
    g.setAttribute('jeito', new InstancedBufferAttribute(new Float32Array(jeitos), 4));
    g.instanceCount = rajadas.length * POR_RAJADA;
    const fiapo = pintarTextura(256, 128, (u, v) => {
      const borda = Math.sin(Math.PI * u) ** 1.3 * Math.sin(Math.PI * v) ** 1.6;
      const fio = 0.5 + 0.9 * fractal(u * 3.2, v * 5, 5, 91) + 0.25 * fractal(u * 9, v * 22, 3, 92);
      return [1, 1, 1, limitar(borda * fio * 1.25, 0, 1)];
    });
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: 2,
        uniforms: { fiapo: { value: fiapo }, tempo: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 lugar;
          attribute vec4 jeito;
          uniform float tempo;
          varying vec2 vUv;
          varying float vForca;
          void main() {
            vUv = uv;
            float t = fract(jeito.z + tempo * jeito.w);
            vec3 p = lugar + vec3((t - 0.5) * ${(MEIO * 2).toFixed(1)}, sin(t * 6.28 + jeito.z * 40.0) * 0.5, 0.0);
            p.xy += position.xy * jeito.xy;
            vec4 olho = viewMatrix * vec4(p, 1.0);
            // Some nas pontas do caminho, colada na lente e muito longe.
            vForca = smoothstep(0.0, 0.22, t) * smoothstep(1.0, 0.78, t) * smoothstep(2.0, 8.0, -olho.z) * (1.0 - smoothstep(130.0, 220.0, -olho.z));
            gl_Position = projectionMatrix * olho;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D fiapo;
          varying vec2 vUv;
          varying float vForca;
          void main() {
            float a = texture2D(fiapo, vUv).a * vForca * 0.6;
            if (a < 0.004) discard;
            gl_FragColor = vec4(0.84, 0.89, 1.0, a);
          }`,
      }),
    );
    this.material.userData['texturas'] = [fiapo];
    this.frustumCulled = false;
    this.renderOrder = 10;
  }

  atualizar(dt: number): void {
    this.material.uniforms['tempo']!.value += dt;
  }
}
