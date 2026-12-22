import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { Sorteio } from '../../motor/sorteio';

const QUANTOS = 340;

/**
 * Pó, lascas de cristal e faíscas soltos no ar do poço. Ficam parados no mundo, numa caixa que se repete
 * em volta da câmera: quem cai passa por eles, e o risco cresce com a rapidez.
 */
export class Fluxo extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor() {
    const s = new Sorteio(77);
    const g = new InstancedBufferGeometry();
    const plano = new PlaneGeometry(1, 1);
    g.setIndex(plano.index);
    g.setAttribute('position', plano.attributes['position']!);
    g.setAttribute('lugar', new InstancedBufferAttribute(new Float32Array(Array.from({ length: QUANTOS }, () => [s.valor(), s.valor(), s.valor(), s.valor()]).flat()), 4));
    g.instanceCount = QUANTOS;
    super(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { olho: { value: new Vector3() }, risco: { value: 0.1 }, sobe: { value: 0 }, cor: { value: new Color() }, forca: { value: 1 }, grosso: { value: 0.02 } },
        vertexShader: /* glsl */ `
          attribute vec4 lugar;
          uniform vec3 olho;
          uniform float risco, sobe, grosso, forca;
          varying vec2 vP;
          varying float vA;
          const vec3 CAIXA = vec3(17.0, 52.0, 17.0);
          void main() {
            vec3 p = lugar.xyz * CAIXA;
            p.y += sobe * (0.6 + lugar.w * 0.8);
            p = olho + mod(p - olho, CAIXA) - CAIXA * 0.5;
            p.y -= 18.0;
            // De pé no mundo, virado para a câmera.
            vec4 baixo = viewMatrix * vec4(p, 1.0);
            vec4 alto = viewMatrix * vec4(p + vec3(0.0, risco * (0.5 + lugar.w), 0.0), 1.0);
            float largo = grosso * (0.4 + lugar.w * lugar.w * 1.6);
            vec2 eixo = alto.xy / max(0.2, -alto.z) - baixo.xy / max(0.2, -baixo.z);
            eixo = length(eixo) > 1e-5 ? normalize(eixo) : vec2(0.0, 1.0);
            vec4 q = mix(baixo, alto, position.y + 0.5);
            q.xy += vec2(-eixo.y, eixo.x) * position.x * largo + eixo * position.y * largo;
            vP = position.xy * 2.0;
            float longe = -q.z;
            vA = smoothstep(1.4, 3.0, -alto.z) * smoothstep(1.4, 3.0, -baixo.z) * smoothstep(44.0, 16.0, longe) * forca * (0.35 + 0.65 * lugar.w);
            gl_Position = projectionMatrix * q;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 cor;
          varying vec2 vP;
          varying float vA;
          void main() {
            float k = max(0.0, 1.0 - abs(vP.x)) * smoothstep(1.0, 0.5, abs(vP.y));
            gl_FragColor = vec4(cor * k * vA, 1.0);
          }`,
      }),
    );
    this.frustumCulled = false;
  }
}
