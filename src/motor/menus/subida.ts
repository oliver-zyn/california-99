import {
  Color,
  Fog,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { distanciaDaBorda, relevoDaCalifornia } from '../california';
import { degrau, entradaSaida, limitar, misturar } from '../contas';
import { criarCeu } from '../efeitos/ceu';
import { descartar } from '../descarte';
import { pintarTextura } from '../efeitos/texturas';
import { fractal, ruido } from '../sorteio';
import { Cidade, carregarPecas } from './cidade';

/** Segundos: sobe da folha até as nuvens, mostra a ilha, desce o olhar para o céu. */
export const SUBIR = 4.4;
/** Abertura da câmera em cima da cidade, em graus. */
export const CAMPO = 58;
/** Quando a câmera larga os viadutos e a imagem começa a borrar. */
const DISPARA = 3.45;
const ILHA = 1.9;
const VIRAR = 0.75;
const NEVOA = '#a4acf2';
export const DURACAO_DA_SUBIDA = SUBIR + ILHA + VIRAR;

/**
 * Altura da câmera, em metros, a cada tanto de segundos: devagar sobre a samambaia, cerca de um segundo e meio
 * parada em cima dos viadutos e, no fim, disparada.
 */
const ALTURAS: readonly (readonly [number, number])[] = [
  [0, 2], [0.5, 2.9], [1, 5.2], [1.5, 13], [1.9, 24], [2.4, 33], [3.4, 45], [3.75, 74], [4.1, 170], [SUBIR, 520],
];

/** Passa pelos pontos sem quina nem volta: a inclinação em cada um é a média harmônica das vizinhas. */
export function alturaDaSubida(t: number): number {
  const p = ALTURAS.map(([x, y]) => [x, Math.log(y)] as const);
  const passo = p.slice(1).map(([x, y], i) => (y - p[i]![1]) / (x - p[i]![0]));
  const inclina = p.map((_, i) => {
    const [a, b] = [passo[i - 1] ?? passo[i]!, passo[i] ?? passo[i - 1]!];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const i = limitar(p.findIndex(([x]) => x > t) - 1, 0, p.length - 2);
  const n = t >= SUBIR ? p.length - 2 : i;
  const [[x0, y0], [x1, y1]] = [p[n]!, p[n + 1]!];
  const h = x1 - x0;
  const u = limitar((t - x0) / h, 0, 1);
  return Math.exp(
    y0 * (1 + 2 * u) * (1 - u) ** 2 + inclina[n]! * h * u * (1 - u) ** 2 + y1 * u * u * (3 - 2 * u) + inclina[n + 1]! * h * u * u * (u - 1),
  );
}

const ESCALA_DO_MAPA = 1.45;

/** A ilha vista do alto, com `lado` pontos: vales, crista de pedra a leste, praia e o mar em volta. */
export function texturaDaIlha(lado = 896) {
  // Distância da costa e altura saem uma vez por ponto; a luz compara vizinhos.
  const costa = new Float32Array(lado * lado);
  const altura = new Float32Array(lado * lado);
  const lugar = (i: number) => ((i / lado) * 2 - 1) * ESCALA_DO_MAPA;
  // A conta da distância é cara e o resultado, liso: basta um ponto a cada quatro.
  const PULO = 4;
  const m = lado / PULO + 1;
  const grossa = Float32Array.from({ length: m * m }, (_, k) => distanciaDaBorda(lugar((k % m) * PULO), lugar(Math.floor(k / m) * PULO)));
  for (let j = 0, k = 0; j < lado; j++) {
    const [gj, v] = [Math.floor(j / PULO), (j % PULO) / PULO];
    for (let i = 0; i < lado; i++, k++) {
      const [gi, u] = [Math.floor(i / PULO), (i % PULO) / PULO];
      const q = gj * m + gi;
      const lisa = misturar(misturar(grossa[q]!, grossa[q + 1]!, u), misturar(grossa[q + m]!, grossa[q + m + 1]!, u), v);
      const [x, y] = [lugar(i), lugar(j)];
      const d = Math.abs(lisa) < 0.12 ? lisa + fractal(x * 11, y * 11, 4, 8) * 0.045 : lisa;
      costa[k] = d;
      if (d <= 0) continue;
      const serra = relevoDaCalifornia(x, y, d);
      // Vales finos que descem das serras, entortados para não parecerem riscos.
      const [tx, ty] = [x + fractal(x * 5, y * 5, 2, 41) * 0.09, y + fractal(x * 5, y * 5, 2, 57) * 0.09];
      const vales = 1 - Math.abs(fractal(tx * 13, ty * 9, 4, 23)) * 2.6;
      altura[k] = serra * 0.85 + vales * (0.07 + serra * 0.42) * Math.min(1, d * 14);
    }
  }
  return pintarTextura(lado, lado, (u, v) => {
    const [i, j] = [Math.round(u * lado), Math.round(v * lado)];
    const k = j * lado + i;
    const [x, y] = [lugar(i), lugar(j)];
    const d = costa[k]!;
    if (d > 0) {
      const h = altura[k]!;
      const inclina = (altura[k + lado - 1] ?? h) - (altura[k - lado + 1] ?? h);
      const luz = limitar(0.88 + inclina * 6.4, 0.12, 2.1);
      const mato = 0.5 + 0.5 * fractal(x * 70, y * 70, 3, 3);
      const rocha = degrau(0.78, 1.12, h + fractal(x * 30, y * 30, 2, 19) * 0.3);
      const campo = degrau(-0.25, 0.4, ruido(x * 4.5, y * 4.5, 31) - h * 0.9);
      const s = luz * (0.75 + mato * 0.5);
      const areia = 1 - degrau(0.002, 0.014 + 0.016 * mato, d);
      return [
        misturar(misturar(misturar(0.06, 0.17, campo), 0.52, rocha) * s, 0.86, areia),
        misturar(misturar(misturar(0.17, 0.42, campo), 0.52, rocha) * s, 0.95, areia),
        misturar(misturar(misturar(0.03, 0.07, campo), 0.46, rocha) * s, 0.66, areia),
      ];
    }
    const longe = -d;
    // A espuma falha e engrossa ao longo da costa.
    const forca = 0.75 + fractal(x * 6, y * 6, 3, 5) * 0.9;
    const espuma = Math.exp((-longe * 30) / Math.max(0.35, forca));
    const raso = Math.exp((-longe * 9.5) / Math.max(0.45, 0.85 + fractal(x * 3.2, y * 3.2, 3, 66) * 1.1));
    // Correntes soltas: a linha de fora se afasta e chega perto da costa, some e volta.
    const solta = longe + fractal(x * 2.6, y * 2.6, 5, 77) * 0.3;
    const linha = (onde: number, fino: number, macio: number) => {
      const q = solta - onde;
      return Math.exp(-((q / (q > 0 ? fino : macio)) ** 2));
    };
    const pedaco = degrau(-0.12, 0.3, fractal(x * 3.1 + 4, y * 3.1, 3, 90));
    const recife = (linha(0.235, 0.007, 0.05) * 0.55 + linha(0.13, 0.006, 0.03) * 0.3 * (1 - pedaco)) * misturar(0.08, 1, pedaco) * degrau(0.02, 0.09, longe);
    const onda = fractal(x * 30, y * 8, 3, 14) * 0.022 * (1 - degrau(0.4, 0.75, longe));
    return [
      0.012 + espuma * 0.75 + raso * 0.02 + recife * 0.2,
      0.05 + raso * 0.52 + espuma * 0.46 + recife * 0.55 + onda,
      0.34 + raso * 0.6 + espuma * 0.2 + recife * 0.75 + onda * 2,
    ];
  });
}

/** A câmera sai de dentro de uma folha, atravessa a cidade e vira a ilha da Califórnia. */
export class Subida {
  readonly #ilha = new Scene();
  readonly #camera = new PerspectiveCamera(CAMPO, 1, 0.05, 6000);
  readonly #alvo = new WebGLRenderTarget(4, 4, { samples: 4, minFilter: LinearFilter });
  readonly #borrao: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly #plana = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  #tempo = 0;

  static async criar(): Promise<Subida> {
    return new Subida(new Cidade(await carregarPecas()));
  }

  private constructor(private readonly cidade: Cidade) {
    const mapa = texturaDaIlha();
    const mar = new Mesh(new PlaneGeometry(2.9, 2.9), new MeshBasicMaterial({ map: mapa }));
    const fundo = new Mesh(new PlaneGeometry(120, 120), new MeshBasicMaterial({ color: new Color(0.012, 0.05, 0.34) }));
    fundo.position.z = -0.01;
    // Quando a câmera levanta o olhar, o mar acaba numa linha de névoa clara e começa o céu do título.
    const ceu = criarCeu({ topo: '#2a35a8', horizonte: NEVOA, nuvem: '#c3c6f6', sombraDaNuvem: '#6a74cc', cobertura: 0.6, repeticao: 3 });
    // Aqui o alto é +Z: o mapa fica deitado no plano XY.
    ceu.rotation.x = Math.PI / 2;
    this.#ilha.fog = new Fog(NEVOA, 9, 30);
    this.#ilha.add(ceu, fundo, mar);

    this.#borrao = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
        uniforms: { quadro: { value: this.#alvo.texture }, forca: { value: 0 }, claro: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D quadro;
          uniform float forca, claro;
          void main() {
            vec2 d = (vUv - 0.5) * forca;
            vec3 soma = vec3(0.0);
            float ruido = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            for (int i = 0; i < 16; i++) soma += texture2D(quadro, vUv - d * (float(i) + ruido) / 16.0).rgb;
            gl_FragColor = vec4(mix(soma / 16.0, vec3(0.55, 0.85, 0.75), claro), 1.0);
          }`,
      }),
    );
  }

  /**
   * Desenha as duas cenas ainda no carregamento: sem isto o primeiro quadro trava. A cidade vai duas vezes porque o
   * Three.js desenha a sombra antes de contar as luzes: só na segunda ele monta os programas de sombra que a subida usa.
   */
  preparar(renderer: WebGLRenderer): void {
    for (const t of [0, 0, SUBIR]) {
      this.#tempo = t;
      this.desenhar(renderer, 1, 0);
    }
    this.#tempo = 0;
  }

  iniciar(): void {
    this.#tempo = 0;
  }

  get acabou(): boolean {
    return this.#tempo >= DURACAO_DA_SUBIDA;
  }

  desenhar(renderer: WebGLRenderer, aspecto: number, dt: number): void {
    this.#tempo += dt;
    const { width, height } = renderer.domElement;
    this.#alvo.setSize(width, height);
    const camera = this.#camera;
    camera.aspect = aspecto;
    const u = this.#borrao.material.uniforms;
    const t = this.#tempo;
    let cena: Scene;
    if (t < SUBIR - 0.24) {
      cena = this.cidade;
      this.cidade.andar(t);
      const altura = alturaDaSubida(t);
      const k = t / SUBIR;
      const giro = -0.62 + k * 1.15;
      camera.up.set(Math.sin(giro), 0, Math.cos(giro));
      camera.position.set(0.25, altura, 0.2);
      camera.lookAt(0.25 * (1 - k), 0, 0.2 * (1 - k));
      camera.near = Math.max(0.05, altura * 0.02);
      camera.far = altura + 400;
      u['forca']!.value = degrau(DISPARA, SUBIR - 0.3, t) * 0.75;
      u['claro']!.value = degrau(SUBIR - 0.7, SUBIR - 0.28, t) * 0.5;
    } else {
      cena = this.#ilha;
      const k = limitar((t - SUBIR + 0.24) / 0.75, 0, 1);
      const chegou = 1 - (1 - k) ** 4;
      const vira = entradaSaida(limitar((t - SUBIR - ILHA) / VIRAR, 0, 1));
      const longe = misturar(0.14, 2.35, chegou) + (t - SUBIR) * 0.02;
      camera.up.set(0, 1, 0);
      camera.near = 0.01;
      camera.far = 90;
      camera.position.set(misturar(0.12, 0, chegou), misturar(-0.35, 0, chegou), longe);
      camera.lookAt(camera.position.x, camera.position.y, 0);
      camera.rotateX(vira * 1.35);
      u['forca']!.value = (1 - chegou) * 0.8 + vira * 0.12;
      u['claro']!.value = (1 - degrau(0, 0.5, k)) * 0.5;
    }
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(this.#alvo);
    renderer.clear();
    renderer.render(cena, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.#borrao, this.#plana);
  }

  liberar(): void {
    descartar(this.cidade);
    descartar(this.#ilha);
    this.#alvo.dispose();
    this.#borrao.geometry.dispose();
    this.#borrao.material.dispose();
  }
}
