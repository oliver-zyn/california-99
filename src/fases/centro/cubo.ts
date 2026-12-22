import { BoxGeometry, DirectionalLight, Mesh, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { descartar } from '../../motor/descarte';
import { criarCeu } from '../../motor/efeitos/ceu';
import { luzAmbiente } from '../../motor/luz';
import { darInstrumento } from '../../motor/painel/cubo';
import type { Personagem } from '../../motor/personagem';
import { PERSONAGENS } from '../../motor/tipos';

/** Quem aparece, de onde a câmera olha e para onde. */
const PLANOS: readonly { quem: 0 | 1; camera: [number, number, number]; alvo: [number, number, number]; campo: number }[] = [
  { quem: 0, camera: [-0.9, 1.65, 1.35], alvo: [0, 1.4, 0], campo: 44 },
  { quem: 1, camera: [0.9, 1.4, 1.7], alvo: [0, 1.25, 0], campo: 42 },
  { quem: 0, camera: [1.1, 1.75, 1.0], alvo: [0, 1.5, 0.1], campo: 40 },
  { quem: 1, camera: [-0.5, 1.6, 1.3], alvo: [0, 1.45, 0], campo: 40 },
];

/** O cubo do painel, solto no mundo: as faces mostram a banda tocando contra o céu. */
export class CuboNoMundo extends Mesh<BoxGeometry, ShaderMaterial> {
  readonly #palco = new Scene();
  readonly #olho = new PerspectiveCamera(42, 1, 0.05, 50);
  readonly #alvo = new WebGLRenderTarget(384, 384, { samples: 4 });
  #tempo = 0;
  #quadro = 0;
  /** De 0 a 1: as faces viram luz pura. */
  acende = 0;

  constructor(private readonly banda: readonly [Personagem, Personagem], lado = 0.86) {
    const uniforms = { mapa: { value: null as unknown }, acende: { value: 0 } };
    super(
      new BoxGeometry(lado, lado, lado),
      new ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vOlho;
          void main() {
            vUv = uv;
            vec4 visao = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vOlho = normalize(-visao.xyz);
            gl_Position = projectionMatrix * visao;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D mapa;
          uniform float acende;
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vOlho;
          float borda(vec2 p, float raio) {
            vec2 q = abs(p) - (0.5 - raio);
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - raio;
          }
          void main() {
            vec2 p = vUv - 0.5;
            float d = borda(p, 0.13);
            float rasante = pow(1.0 - abs(dot(vN, vOlho)), 2.0);
            // Moldura cromada: reflete a lava embaixo e o breu em cima.
            vec3 metal = mix(vec3(0.95, 0.42, 0.12), vec3(0.75, 0.84, 1.0), smoothstep(0.1, 0.95, vUv.y * 0.75 + vUv.x * 0.25));
            metal *= 0.35 + 0.65 * abs(sin(vUv.x * 5.0 + vUv.y * 3.0));
            vec3 cor = mix(texture2D(mapa, vUv).rgb * 1.12, metal, smoothstep(-0.055, -0.045, d));
            cor += vec3(0.5, 0.6, 0.9) * rasante * 0.4;
            gl_FragColor = vec4(mix(cor, vec3(1.0, 0.97, 1.0), acende), 1.0);
          }`,
      }),
    );
    uniforms.mapa.value = this.#alvo.texture;
    const sol = new DirectionalLight('#fff2dc', 3.9);
    sol.position.set(-2, 3, 2.4);
    this.#palco.add(luzAmbiente('#8c96c8', 0.5), sol, criarCeu({ topo: '#1b2a94', horizonte: '#6f86e4', nuvem: '#ffffff', sombraDaNuvem: '#8f9be0', cobertura: 0.62 }));
    for (const p of banda) {
      darInstrumento(p);
      p.tocar(PERSONAGENS[p.id].toca, { transicao: 0 });
      this.#palco.add(p.raiz);
    }
    this.onBeforeRender = renderer => this.#filmar(renderer);
  }

  atualizar(dt: number): void {
    this.#tempo += dt;
    this.material.uniforms['acende']!.value = this.acende;
    for (const p of this.banda) p.atualizar(dt);
  }

  #filmar(renderer: WebGLRenderer): void {
    if (this.#quadro++ % 2) return;
    const plano = PLANOS[Math.floor(this.#tempo / 2.2) % PLANOS.length]!;
    this.banda.forEach((p, i) => (p.raiz.visible = i === plano.quem));
    this.#olho.fov = plano.campo;
    this.#olho.position.set(...plano.camera);
    this.#olho.lookAt(...plano.alvo);
    this.#olho.updateProjectionMatrix();
    const [antes, sombras] = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate];
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.#alvo);
    renderer.clear();
    renderer.render(this.#palco, this.#olho);
    renderer.setRenderTarget(antes);
    renderer.shadowMap.autoUpdate = sombras;
  }

  /** O palco não está na cena do jogo: ninguém mais solta o que é dele. */
  soltar(): void {
    this.#alvo.dispose();
    descartar(this.#palco);
  }
}
