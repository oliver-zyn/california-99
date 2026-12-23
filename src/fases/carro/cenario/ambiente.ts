import {
  BackSide, Color, CylinderGeometry, Fog, Group, type AmbientLight, Mesh, PlaneGeometry, type Scene, ShaderMaterial, type Texture, Vector2, Vector3, DoubleSide,
} from 'three';
import { degrau, limitar, misturar } from '../../../motor/contas';
import { type Ceu, criarCeu } from '../../../motor/efeitos/ceu';
import { Lente } from '../../../motor/efeitos/lente';
import { pintarTextura } from '../../../motor/efeitos/texturas';
import { luzAmbiente, Sol } from '../../../motor/luz';
import { fractal, ruido } from '../../../motor/sorteio';
import type { PerspectiveCamera } from 'three';
import { semTela } from '../modelos';
import { COLINA, LADEIRAS, NIVEL_DO_RIO, PARQUE, RIO, SAIDA, SALTO } from '../percurso';
import { relevoDaAgua } from './tintas';

/** Alto e atrás de quem dirige, um pouco à direita: a traseira do carro fica clara e a rua, na sombra dos prédios. */
export const SOL = new Vector3(-0.44, 0.66, -0.61).normalize();

interface Clima {
  nevoa: Color;
  perto: number;
  longe: number;
  luz: Color;
  forca: number;
  sol: number;
  /** O mínimo de luz do carro do jogador. */
  carro: number;
}
const clima = (nevoa: string, perto: number, longe: number, luz: string, forca: number, sol: number, carro = 0): Clima => ({ carro, nevoa: new Color(nevoa), perto, longe, luz: new Color(luz), forca, sol });

const CLIMAS = {
  ponte: clima('#96a3f0', 60, 1050, '#aeb4ea', 0.4, 0.96),
  cidade: clima('#97a4f1', 40, 620, '#a4abe8', 0.36, 0.98),
  // Entre os prédios a sombra é quase preta, e o fundo da rua estoura de claro.
  ladeiras: clima('#a3a6ee', 45, 520, '#8188cc', 0.2, 1.08, 0.5),
  parque: clima('#97a4f1', 40, 620, '#9aa2e0', 0.3, 0.98, 0.5),
  colina: clima('#6f86dc', 110, 1100, '#8b96d6', 0.36, 0.92, 0.5),
  fundo: clima('#30356e', 3, 105, '#5a66aa', 0.44, 0.12, 0.26),
};

/** Silhuetas de arranha-céus na neblina, em três distâncias. */
function pintarCidadeAoLonge(): Texture {
  const [l, a] = semTela ? [4, 4] : [2048, 256];
  const camadas = [[90, 0.62, 0.3], [64, 0.44, 0.55], [46, 0.3, 0.85]] as const;
  return pintarTextura(l, a, (u, v) => {
    let r = [0.62, 0.68, 0.97, 0];
    for (const [k, [n, alto, forca]] of camadas.entries()) {
      for (const meio of [0, 0.5]) {
        const i = Math.floor(u * n + meio) % n;
        const x = (u * n + meio) % 1;
        const sorte = ruido(i * 3.7 + 0.5, meio * 9 + k * 5 + 0.5, 201) * 0.5 + 0.5;
        const centro = 0.45 + 0.55 * Math.max(0, fractal(u * 5, k, 2, 202 + k, 5) * 2 + 0.3);
        const topo = 0.08 + alto * sorte * centro;
        if (x < 0.12 || x > 0.5 + sorte * 0.42 || v > topo) continue;
        const janela = (x * 40) % 1 > 0.5 && (v * 90) % 1 > 0.45 ? 0.06 : 0;
        const claro = x < 0.3 ? 0.05 : 0;
        const e = misturar(0.98, 0.7, forca) + janela + claro;
        r = [0.6 * e, 0.65 * e, 0.96 * misturar(1, 0.86, forca) + janela * 0.4, 1];
      }
    }
    const pe = degrau(0, 0.2, v);
    return [misturar(0.62, r[0]!, 0.25 + pe * 0.75), misturar(0.68, r[1]!, 0.25 + pe * 0.75), misturar(0.97, r[2]!, 0.25 + pe * 0.75), r[3]!];
  });
}

/** Mar da ponte e lago do parque numa superfície só. O mar é roxo-azulado, com o sol quebrado nas ondas. */
function criarAgua(cidade: Texture, saida: Vector3): Mesh<PlaneGeometry, ShaderMaterial> {
  const ondas = relevoDaAgua();
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ondas: { value: ondas }, cidade: { value: cidade }, saida: { value: saida }, tempo: { value: 0 }, sol: { value: SOL }, longe: { value: new Color() }, alcance: { value: 900 }, lago: { value: 0 }, carro: { value: new Vector3() }, rumo: { value: new Vector2(0, 1) }, queda: { value: new Vector3(0, 0, 99) } },
    vertexShader: /* glsl */ `
      varying vec3 vMundo;
      void main() {
        vec4 m = modelMatrix * vec4(position, 1.0);
        vMundo = m.xyz;
        gl_Position = projectionMatrix * viewMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D ondas, cidade;
      uniform float tempo, alcance, lago;
      uniform vec3 sol, longe, saida, carro, queda;
      uniform vec2 rumo;
      varying vec3 vMundo;
      vec3 onda(vec2 p, float metros, vec2 corrente) { return texture2D(ondas, p / metros + corrente * tempo).xyz * 2.0 - 1.0; }
      /** Quanto do raio que sai da água passa pelo carro, com a borda desfeita. */
      float noCarro(vec3 raio, float borda) {
        vec3 o = vMundo - carro - vec3(0.0, 0.62, 0.0);
        vec3 medida = vec3(0.95, 0.62, 2.35);
        vec3 a = vec3(o.x * rumo.y - o.z * rumo.x, o.y, o.x * rumo.x + o.z * rumo.y) / medida;
        vec3 b = vec3(raio.x * rumo.y - raio.z * rumo.x, raio.y, raio.x * rumo.x + raio.z * rumo.y) / medida;
        float t = max(0.0, -dot(a, b) / dot(b, b));
        return smoothstep(1.0 + borda, 1.0 - borda * 0.6, length(a + b * t));
      }
      /** Lago parado: azul fundo aos pés, lilás do céu ao longe, tudo refletido sem nitidez. */
      vec3 lagoParado(vec3 v, vec2 p, float d) {
        vec3 a = onda(p, 23.0, vec2(0.012, 0.018));
        vec3 b = onda(p.yx, 71.0, vec2(-0.009, 0.006));
        float perto = exp(-d / 70.0);
        vec2 r = a.xy * (0.012 + 0.03 * perto) + b.xy * 0.035;
        vec3 n = normalize(vec3(r.x, 1.0, r.y));
        float rasante = pow(1.0 - max(dot(n, v), 0.0), 4.4);
        vec3 volta = reflect(-v, n);
        volta.y = abs(volta.y) + 0.02;
        // Nuvens borradas, bem largas, e a cidade como uma faixa mais escura perto do horizonte.
        vec2 alto = vMundo.xz + volta.xz / volta.y * 260.0;
        float nuvem = smoothstep(-0.25, 0.55, onda(alto, 2600.0, vec2(0.0004)).x + 0.6 * onda(alto.yx, 1100.0, vec2(0.0006)).y);
        vec3 ceu = mix(vec3(0.4, 0.47, 0.88), vec3(0.68, 0.73, 1.0), nuvem);
        float raso = max(length(volta.xz), 0.001);
        float subida = volta.y / raso;
        float predio = 0.0;
        for (int i = -2; i <= 2; i++) predio += texture2D(cidade, vec2(atan(volta.z, volta.x) * 0.477465 + float(i) * 0.004, clamp(subida * 1.6 + 0.02, 0.0, 1.0))).a / 5.0;
        ceu = mix(ceu, vec3(0.3, 0.34, 0.68), 0.55 * predio * smoothstep(0.5, 0.05, subida));
        vec3 fundo = mix(vec3(0.048, 0.052, 0.22), vec3(0.085, 0.095, 0.32), 0.5 + 0.9 * b.x + 0.5 * a.y);
        vec3 cor = mix(fundo, ceu, clamp(0.03 + 1.1 * rasante, 0.0, 1.0));
        // Riscos finos e deitados, que só aparecem com o olhar rente à água.
        float risco = onda(p, 5.5, vec2(0.05, 0.03)).y + 0.6 * a.x;
        cor += vec3(0.13, 0.14, 0.17) * smoothstep(0.1, 0.9, risco) * smoothstep(0.03, 0.3, rasante) * exp(-d / 260.0);
        cor += vec3(0.1, 0.1, 0.13) * smoothstep(0.35, 0.75, b.x + 0.4 * a.x) * (0.25 + rasante);
        // O carro escurece a água por cima dela: reflexo e sombra.
        cor = mix(cor, vec3(0.035, 0.035, 0.13), 0.72 * noCarro(volta, 0.55));
        cor *= 1.0 - 0.4 * noCarro(sol, 0.4);
        // Espuma de quem caiu na água: um anel que abre e se desfaz. Em queda: lugar e segundos.
        if (queda.z < 6.0) {
          float raio = 0.8 + 3.4 * sqrt(queda.z);
          float longeDaQueda = length(p - queda.xy) + a.x * 0.9 + b.y * 0.7;
          float falha = 0.32 + 0.8 * onda(p, 4.3, vec2(0.02)).x + 0.7 * onda(p.yx, 2.9, vec2(-0.03)).x;
          float anel = smoothstep(1.1 + queda.z * 0.5, 0.0, abs(longeDaQueda - raio)) + 0.5 * smoothstep(raio, raio * 0.3, longeDaQueda) * exp(-queda.z * 0.7);
          cor = mix(cor, vec3(0.78, 0.83, 1.0), clamp(anel * smoothstep(0.1, 0.8, falha + anel * 0.3), 0.0, 1.0) * exp(-queda.z * 0.55) * 0.75);
        }
        return cor;
      }
      void main() {
        vec3 paraOlho = cameraPosition - vMundo;
        float d = length(paraOlho);
        vec3 v = paraOlho / d;
        vec2 p = vMundo.xz;
        vec3 a = onda(p, 13.0, vec2(0.035, 0.05));
        vec3 b = onda(p.yx, 47.0, vec2(-0.018, 0.013));
        vec3 c = onda(p, 230.0, vec2(0.004, 0.0024));
        if (cameraPosition.y < 0.0) {
          // Por baixo: a superfície é o que há de claro. A cidade e o céu atravessam, tremidos pelas ondas.
          vec3 olha = -v;
          float raso = length(olha.xz);
          float treme = a.x * 0.6 + b.y * 0.5;
          float alto = olha.y / max(raso, 0.001);
          vec3 cor = mix(vec3(0.27, 0.3, 0.62), vec3(0.115, 0.125, 0.33), smoothstep(0.0, 1.1, alto));
          vec2 onde = vec2(atan(olha.z, olha.x) * 0.477465 + treme * 0.0025, clamp(alto * 0.95 + (a.y + b.x) * 0.02, 0.0, 1.0));
          float predio = 0.0;
          for (int i = -3; i <= 3; i++) predio += texture2D(cidade, onde + vec2(float(i) * 0.0022, float(i * i) * 0.004 - 0.012)).a / 7.0;
          cor *= 1.0 - 0.34 * predio * smoothstep(0.98, 0.7, onde.y);
          // Riscos deitados, mais finos ao longe.
          float risco = onda(p * vec2(0.55, 1.6), 21.0, vec2(0.03, 0.05)).x + 0.6 * onda(p * vec2(1.7, 0.6), 60.0, vec2(-0.02, 0.012)).y;
          cor += vec3(0.1, 0.11, 0.17) * smoothstep(0.05, 0.75, risco) + vec3(-0.03, -0.03, -0.05) * smoothstep(0.0, -0.7, risco);
          // Onde a rampa sai da água a luz do dia entra.
          cor += vec3(0.42, 0.46, 0.6) * exp(-dot(vMundo.xz - saida.xz, vMundo.xz - saida.xz) / 260.0);
          gl_FragColor = vec4(mix(cor, vec3(0.25, 0.28, 0.58), smoothstep(30.0, 260.0, d) * 0.7), 1.0);
          return;
        }
        if (lago > 0.5) {
          gl_FragColor = vec4(mix(lagoParado(v, p, d), longe, smoothstep(alcance * 0.2, alcance * 1.5, d)), 1.0);
          return;
        }
        float perto = exp(-d / 130.0);
        vec2 r = a.xy * (0.02 + 0.16 * perto) + b.xy * 0.1 + c.xy * 0.06;
        vec3 n = normalize(vec3(r.x, 1.0, r.y));
        float rasante = pow(1.0 - max(dot(n, v), 0.0), 3.4);
        vec3 cor = mix(vec3(0.15, 0.155, 0.41), vec3(0.27, 0.285, 0.62), 0.5 + 1.1 * r.y + 0.6 * r.x);
        cor = mix(cor, vec3(0.46, 0.53, 0.95), clamp(rasante * 0.8, 0.0, 1.0));
        // Manchas claras e compridas, como os riscos de luz do clipe.
        float risco = smoothstep(0.16, 0.6, b.x * 0.6 + a.x * 0.35 + c.y * 0.4);
        cor = mix(cor, vec3(0.66, 0.72, 0.99), risco * 0.5);
        vec3 meio = normalize(v + sol);
        cor += vec3(1.0, 0.97, 0.92) * (pow(max(dot(n, meio), 0.0), 170.0) * 1.3 + pow(max(dot(normalize(vec3(r.x * 0.35, 1.0, r.y * 0.35)), meio), 0.0), 50.0) * 0.14);
        cor = mix(cor, longe, smoothstep(alcance * 0.12, alcance * 1.6, d));
        gl_FragColor = vec4(cor, 1.0);
      }`,
  });
  material.userData['texturas'] = [ondas];
  const agua = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), material);
  agua.position.y = NIVEL_DO_RIO;
  agua.frustumCulled = false;
  return agua;
}

/** Céu, luz, neblina, horizonte e água. Muda de clima conforme o trecho e quando a câmera afunda. */
export class Ambiente extends Group {
  readonly sol = new Sol({ direcao: SOL, sombra: 120, forca: 0.74, cor: '#fff1dc', resolucao: 4096 });
  readonly #luz: AmbientLight = luzAmbiente('#b4baee', 0.56);
  readonly #nevoa = new Fog('#98a6f2', 90, 1500);
  readonly #ceu: Ceu = criarCeu({ topo: '#6f86ea', horizonte: '#a3b0f6', nuvem: '#dfe4ff', sombraDaNuvem: '#9aa6ee', cobertura: 0.36, sol: SOL, repeticao: 2 });
  readonly #cidade: Mesh<CylinderGeometry, ShaderMaterial>;
  readonly #agua: ReturnType<typeof criarAgua>;
  readonly #lente = new Lente(SOL);
  readonly #foco = new Vector3();
  submersa = false;
  claroDoCarro = 0;

  /** `saida`: onde a rampa deixa o rio. */
  constructor(saida: Vector3) {
    super();
    const mapa = pintarCidadeAoLonge();
    this.#agua = criarAgua(mapa, saida);
    // Primeiro a água, depois o resto: de baixo, o que está acima dela aparece através da superfície.
    this.#agua.renderOrder = -800;
    // Um cilindro que anda com a câmera e fica atrás de tudo.
    this.#cidade = new Mesh(
      new CylinderGeometry(100, 100, 24, 64, 1, true),
      new ShaderMaterial({
        side: BackSide, depthTest: false, depthWrite: false,
        uniforms: { mapa: { value: mapa } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D mapa; varying vec2 vUv; void main() { vec4 c = texture2D(mapa, vec2(vUv.x * 3.0, vUv.y)); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb, 1.0); }',
      }),
    );
    this.#cidade.renderOrder = -900;
    this.#cidade.frustumCulled = false;
    this.add(this.sol, this.sol.target, this.#luz, this.#ceu, this.#cidade, this.#agua, this.#lente);
  }

  /** Alguém caiu na água em `onde`. */
  espumar(onde: Vector3): void {
    (this.#agua.material.uniforms['queda']!.value as Vector3).set(onde.x, onde.z, 0);
  }

  ligar(cena: Scene): void {
    cena.fog = this.#nevoa;
    cena.background = this.#nevoa.color;
  }

  #clima(s: number): Clima {
    if (this.submersa) return CLIMAS.fundo;
    if (s < 560) return CLIMAS.ponte;
    if (s < SALTO + 34) return CLIMAS.cidade;
    if (s < PARQUE - 26) return CLIMAS.ladeiras;
    return s < COLINA - 20 ? CLIMAS.parque : CLIMAS.colina;
  }

  atualizar(s: number, carro: Vector3, frente: Vector3, camera: PerspectiveCamera, dt: number): void {
    const afundou = camera.position.y < NIVEL_DO_RIO && s > RIO - 40 && s < SAIDA + 60;
    const corte = afundou !== this.submersa;
    this.submersa = afundou;
    const c = this.#clima(s);
    const k = corte ? 1 : 1 - Math.exp(-1.6 * dt);
    this.#nevoa.color.lerp(c.nevoa, k);
    this.#nevoa.near = misturar(this.#nevoa.near, c.perto, k);
    this.#nevoa.far = misturar(this.#nevoa.far, c.longe, k);
    this.#luz.color.lerp(c.luz, k);
    this.#luz.intensity = misturar(this.#luz.intensity, c.forca * Math.PI, k);
    this.sol.intensity = misturar(this.sol.intensity, c.sol * Math.PI, k);
    this.claroDoCarro = misturar(this.claroDoCarro, c.carro, k);
    this.#ceu.visible = this.#cidade.visible = !afundou;
    this.#agua.material.depthWrite = !afundou;
    // Fora do rio a água só aparece de cima da ponte; o chão da cidade cobre o resto.
    this.#agua.position.x = Math.round(camera.position.x / 50) * 50;
    this.#agua.position.z = Math.round(camera.position.z / 50) * 50;
    const u = this.#agua.material.uniforms;
    u['tempo']!.value += dt;
    (u['queda']!.value as Vector3).z += dt;
    u['lago']!.value = s > LADEIRAS ? 1 : 0;
    (u['carro']!.value as Vector3).copy(carro);
    (u['rumo']!.value as Vector2).set(frente.x, frente.z);
    (u['longe']!.value as Color).copy(this.#nevoa.color);
    u['alcance']!.value = this.#nevoa.far;
    this.#ceu.material.uniforms['deslocar']!.value += dt * 0.0006;
    this.#cidade.position.copy(camera.position);
    this.#cidade.position.y += 9.2 - 0.02 * limitar(camera.position.y, 0, 100);
    this.#cidade.rotation.y = 0.4;
    // A sombra cobre mais à frente do carro do que atrás.
    this.sol.seguir(this.#foco.copy(carro).addScaledVector(frente, s > LADEIRAS - 140 && s < RIO ? 34 : 28));
    this.#lente.atualizar(camera, afundou ? 0 : 0.55, dt);
  }
}
