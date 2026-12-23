import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  type IUniform,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { degrau, TAU } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { Sorteio } from '../../motor/sorteio';
import { cristalino } from './rocha';

const ESPINHOS = 90;
const LASCAS = 130;
const LARGURA_DA_MASCARA = 720;

/** Camada só dos quatro, para a máscara do véu. */
const DOS_CORPOS = 7;
/** Metros do chão à cintura: dali para cima o corpo vira luz. */
const CINTURA = 1.02;

/**
 * Os quatro em branco sobre o vazio, num quadro à parte: vermelho é o corpo, verde é a parte acima da
 * cintura. É de onde o véu tira a forma do brilho.
 */
class Silhuetas {
  readonly alvo = new WebGLRenderTarget(LARGURA_DA_MASCARA, LARGURA_DA_MASCARA * 0.6);
  readonly #tinta = new MeshBasicMaterial({ fog: false, side: 2 });
  readonly #vazio = new MeshBasicMaterial({ fog: false, color: 0 });
  readonly #olho = new PerspectiveCamera();
  readonly #malhas: Mesh[] = [];
  readonly #fundo = new Color();

  constructor(corpos: readonly Object3D[], private readonly naFrente: Mesh) {
    for (const corpo of corpos) corpo.traverse(o => void ((o as Mesh).isMesh && this.#malhas.push(o as Mesh)));
    this.#tinta.customProgramCacheKey = () => 'silhueta';
    this.#tinta.onBeforeCompile = c => {
      c.vertexShader = c.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAltura;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvAltura = (modelMatrix * vec4(transformed, 1.0)).y;');
      c.fragmentShader = c.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAltura;')
        .replace('#include <opaque_fragment>', `outgoingLight = vec3(1.0, smoothstep(${(CINTURA - 0.3).toFixed(2)}, ${(CINTURA + 0.3).toFixed(2)}, vAltura), 0.0);\n#include <opaque_fragment>`)
        // A máscara guarda números, não cor.
        .replace('#include <tonemapping_fragment>', '')
        .replace('#include <colorspace_fragment>', '');
    };
  }

  filmar(renderer: WebGLRenderer, cena: Scene, camera: PerspectiveCamera): void {
    const [antes, sombras] = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate];
    const alfa = renderer.getClearAlpha();
    renderer.getClearColor(this.#fundo);
    this.#olho.copy(camera, false);
    this.#olho.matrixAutoUpdate = this.#olho.matrixWorldAutoUpdate = false;
    this.#olho.matrixWorld.copy(camera.matrixWorld);
    this.#olho.matrixWorldInverse.copy(camera.matrixWorldInverse);
    this.#olho.layers.set(DOS_CORPOS);
    const todas = [...this.#malhas, this.naFrente];
    const guardadas = todas.map(m => [m.layers.mask, m.material] as const);
    for (const m of todas) {
      m.layers.set(DOS_CORPOS);
      m.material = m === this.naFrente ? this.#vazio : this.#tinta;
    }
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.alvo);
    renderer.clear();
    renderer.render(cena, this.#olho);
    renderer.setRenderTarget(antes);
    renderer.setClearColor(this.#fundo, alfa);
    renderer.shadowMap.autoUpdate = sombras;
    todas.forEach((m, i) => ([m.layers.mask, m.material] = guardadas[i]!));
  }

  soltar(): void {
    this.alvo.dispose();
    this.#tinta.dispose();
    this.#vazio.dispose();
  }
}

/** Véu na frente da câmera: borrão branco e roxo que nasce dos corpos e escorre de lado, colunas laranja e o clarão. */
function criarVeu(tempo: IUniform<number>, silhuetas: Silhuetas): Mesh<PlaneGeometry, ShaderMaterial> {
  const m = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: { tempo, corpos: { value: silhuetas.alvo.texture }, centro: { value: new Vector3() }, brilho: { value: 0 }, colunas: { value: 0 }, clarao: { value: 0 }, aspecto: { value: 1.6 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D corpos;
        uniform vec3 centro;
        uniform float tempo, brilho, colunas, clarao, aspecto;
        varying vec2 vP;
        float acaso(float n) { return fract(sin(n * 91.7) * 4375.5); }
        void main() {
          vec2 uv = vP * 0.5 + 0.5;
          // Cada faixa da tela puxa a imagem um tanto, como fita ruim.
          float linha = floor(vP.y * 90.0);
          float puxa = mix(0.45, 1.3, acaso(linha + floor(tempo * 15.0) * 0.13)) * mix(0.6, 1.25, acaso(floor(vP.y * 11.0) + floor(tempo * 9.0) * 0.7));
          float largo = 0.15 * puxa * (0.25 + 0.75 * brilho) * 1.6 / aspecto;
          float grao = acaso(dot(floor(gl_FragCoord.xy), vec2(0.137, 0.713))) - 0.5;
          vec2 rastro = vec2(0.0);
          float soma = 0.0;
          for (int i = -12; i <= 12; i++) {
            float k = (float(i) + grao) / 12.0;
            float peso = exp(-abs(k) * 2.4);
            rastro += texture2D(corpos, uv + vec2(k * largo, 0.0)).rg * peso;
            soma += peso;
          }
          rastro /= soma;
          // A silhueta com a beira macia, um pouco maior que o corpo.
          vec2 cheio = vec2(0.0);
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.785;
            cheio += texture2D(corpos, uv + vec2(cos(a) / aspecto, sin(a)) * 0.012).rg;
          }
          cheio = (cheio + texture2D(corpos, uv).rg * 4.0) / 12.0;
          float tronco = cheio.g * 0.5 + rastro.g * 0.75;
          float perna = max(0.0, rastro.r - rastro.g);
          vec2 p = (vP - centro.xy) * vec2(aspecto, 1.0);
          float miolo = exp(-dot(p, p) / (0.02 + 0.045 * brilho * brilho));
          float luz = (tronco * mix(0.7, 1.05, brilho) + miolo * 1.2) * brilho;
          vec3 roxo = mix(vec3(0.4, 0.3, 1.0), vec3(0.95, 0.66, 1.0), acaso(linha * 1.7 + floor(tempo * 6.0)) * 0.7);
          vec3 cor = mix(roxo, vec3(1.0, 0.98, 1.0), smoothstep(0.34, 0.86, luz));
          float a = clamp(luz * 1.15, 0.0, 1.0);
          float pe = perna * 0.55 * brilho * (1.0 - a);
          cor = mix(cor, mix(vec3(0.3, 0.16, 0.95), vec3(0.9, 0.4, 0.75), acaso(floor(vP.x * 26.0))), pe / max(pe + a, 1e-4));
          a = max(a, pe);
          // Colunas de fogo que cruzam a tela.
          float onde = vP.x * 1.4 + sin(tempo * 1.9) * 0.7;
          float coluna = smoothstep(0.24, 0.02, abs(onde - 0.25)) + smoothstep(0.16, 0.02, abs(onde + 0.72 - tempo * 0.07)) * 0.8;
          coluna *= colunas * (0.55 + 0.45 * smoothstep(1.0, -0.6, vP.y));
          cor = mix(cor, vec3(1.0, 0.33, 0.05), clamp(coluna * (1.0 - a), 0.0, 1.0));
          a = max(a, coluna * 0.6);
          // O clarão tinge de lilás em volta do cubo e deixa a gruta aparecer no resto.
          float tinge = clarao * exp(-dot(p, p) * 0.9);
          cor = mix(cor, vec3(0.86, 0.78, 1.0), tinge * (1.0 - a));
          gl_FragColor = vec4(cor, max(a, tinge));
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 50;
  m.onBeforeRender = (renderer, cena, camera) => silhuetas.filmar(renderer as WebGLRenderer, cena as Scene, camera as PerspectiveCamera);
  return m;
}

const NADA = new Matrix4().makeScale(0, 0, 0);
const CIMA = new Vector3(0, 1, 0);

/** Da luz do cubo à explosão: espinhos de cristal que nascem dos corpos, lascas que voam e o véu de luz. */
export class Explosao extends Group {
  readonly veu: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly #silhuetas: Silhuetas;
  readonly #espinhos: InstancedMesh;
  readonly #lascas: InstancedMesh;
  readonly #dosEspinhos: { quem: number; altura: number; dir: Vector3; tamanho: number; quando: number }[] = [];
  readonly #dasLascas: { dir: Vector3; v: number; gira: Vector3; tamanho: number }[] = [];
  readonly #halo: Sprite;
  readonly #m = new Matrix4();
  readonly #q = new Quaternion();
  readonly #p = new Vector3();
  readonly #e = new Vector3();

  constructor(tempo: IUniform<number>, private readonly centro: Vector3, quatro: readonly Object3D[], naFrente: Mesh) {
    super();
    const s = new Sorteio(64);
    this.#silhuetas = new Silhuetas(quatro, naFrente);
    this.veu = criarVeu(tempo, this.#silhuetas);
    const forma = new ConeGeometry(0.11, 1, 5).translate(0, 0.5, 0).toNonIndexed();
    forma.computeVertexNormals();
    const vidro = cristalino('#c3b2ff');
    this.#espinhos = new InstancedMesh(forma, vidro, ESPINHOS);
    this.#lascas = new InstancedMesh(forma, vidro, LASCAS);
    for (let i = 0; i < ESPINHOS; i++) {
      const a = s.entre(0, TAU);
      this.#dosEspinhos.push({ quem: i % 4, altura: s.entre(0.1, 1.75), dir: new Vector3(Math.sin(a), s.entre(-0.3, 1.1), Math.cos(a)).normalize(), tamanho: s.entre(0.16, 0.5), quando: s.entre(0, 0.6) });
    }
    for (let i = 0; i < LASCAS; i++) {
      const a = s.entre(0, TAU);
      this.#dasLascas.push({ dir: new Vector3(Math.sin(a), s.entre(-0.25, 1), Math.cos(a)).normalize(), v: s.entre(4, 15), gira: new Vector3(s.entre(-6, 6), s.entre(-6, 6), s.entre(-6, 6)), tamanho: s.entre(0.2, 0.8) });
    }
    const halo = pintarTextura(64, 64, (u, v) => {
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const k = Math.max(0, 1 - r);
      return [0.75 + k * 0.25, 0.62 + k * 0.38, 1, k ** 2.4];
    });
    this.#halo = new Sprite(new SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
    this.#halo.position.copy(centro);
    for (const m of [this.#espinhos, this.#lascas]) {
      m.frustumCulled = false;
      this.add(m);
    }
    this.add(this.#halo, this.veu);
    this.desenhar(0, 0, []);
  }

  /** Põe tudo na placa de vídeo sem mostrar nada, para o estouro não engasgar na primeira vez. */
  aquecer(): void {
    this.desenhar(1e-6, 0, []);
    this.#halo.scale.setScalar(1e-3);
  }

  /** Diz ao véu onde o cubo está na tela. */
  enquadrar(camera: PerspectiveCamera): void {
    const u = this.veu.material.uniforms;
    u['centro']!.value.copy(this.centro).project(camera);
    u['aspecto']!.value = camera.aspect;
  }

  soltar(): void {
    this.#silhuetas.soltar();
  }

  /** `carga` de 0 a 1 enquanto o cubo acende; `depois`, segundos desde a explosão (0 antes dela). */
  desenhar(carga: number, depois: number, corpos: readonly Vector3[]): void {
    const some = depois > 0 ? degrau(1.7, 0, depois) : 1;
    this.visible = carga > 0 && some > 0;
    if (!this.visible) return;
    this.#dosEspinhos.forEach((e, i) => {
      const corpo = corpos[e.quem];
      const k = degrau(0.45 + e.quando * 0.4, 0.62 + e.quando * 0.4, carga) * degrau(0.35, 0, depois);
      if (!corpo || k <= 0) return this.#espinhos.setMatrixAt(i, NADA);
      this.#q.setFromUnitVectors(CIMA, e.dir);
      this.#p.set(corpo.x + e.dir.x * 0.12, corpo.y + e.altura, corpo.z + e.dir.z * 0.12);
      this.#espinhos.setMatrixAt(i, this.#m.compose(this.#p, this.#q, this.#e.set(e.tamanho * 1.3, e.tamanho * k * 1.25, e.tamanho * 1.3)));
    });
    this.#dasLascas.forEach((l, i) => {
      if (depois <= 0) return this.#lascas.setMatrixAt(i, NADA);
      const d = l.v * (1 - Math.exp(-1.6 * depois)) * 0.75;
      this.#p.copy(this.centro).addScaledVector(l.dir, 0.4 + d).y -= 1.6 * depois ** 2;
      this.#q.setFromUnitVectors(CIMA, l.dir);
      this.#q.multiply(QG.setFromAxisAngle(this.#e.copy(l.gira).normalize(), l.gira.length() * depois));
      this.#lascas.setMatrixAt(i, this.#m.compose(this.#p, this.#q, this.#e.setScalar(l.tamanho * some)));
    });
    this.#espinhos.instanceMatrix.needsUpdate = this.#lascas.instanceMatrix.needsUpdate = true;
    this.#halo.scale.setScalar(0.5 + carga * 3.2 * some);
    this.#halo.material.opacity = Math.min(1, carga * 1.2) * some;
    const u = this.veu.material.uniforms;
    u['brilho']!.value = degrau(0.3, 1, carga) * (depois > 0 ? degrau(1.3, 0.1, depois) : 1);
    u['colunas']!.value = degrau(0.4, 0.7, carga) * degrau(1.7, 0.7, depois);
    u['clarao']!.value = (depois > 0 ? degrau(0.6, 0.03, depois) : degrau(0.93, 1, carga)) * 0.4;
  }
}
const QG = new Quaternion();
