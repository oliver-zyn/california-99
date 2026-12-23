import {
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  type IUniform,
  Mesh,
  MeshPhongMaterial,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { entradaSaida, limitar, misturar, saidaCubica } from '../contas';
import { criarCeu } from '../efeitos/ceu';
import { luzAmbiente } from '../luz';
import type { Elenco } from '../modelos';
import type { Personagem } from '../personagem';
import { prepararCena } from '../preparo';
import { type IdPersonagem, PERSONAGENS } from '../tipos';
import { CUBO } from './painel';

interface Plano {
  quem: IdPersonagem;
  camera: [number, number, number];
  alvo: [number, number, number];
  campo: number;
  /** Segundos até a próxima face. */
  dura: number;
}

/** Cortes de perto, como no clipe: rosto e ombros, mãos no instrumento, costas, e de vez em quando o corpo. */
const PLANOS: Plano[] = [
  { quem: 'milo', camera: [0.58, 1.24, 1.0], alvo: [0.03, 1.33, 0.08], campo: 40, dura: 3 },
  { quem: 'ray', camera: [-0.22, 1.6, 0.98], alvo: [0.02, 1.5, 0], campo: 38, dura: 3.4 },
  { quem: 'buck', camera: [-0.62, 1.5, -0.66], alvo: [0.04, 1.32, 0.12], campo: 42, dura: 2.6 },
  { quem: 'milo', camera: [0.28, 1.12, 0.72], alvo: [0.02, 1.08, 0.12], campo: 42, dura: 2.4 },
  { quem: 'dutch', camera: [0.46, 1.06, 0.98], alvo: [0.02, 1.24, 0.06], campo: 40, dura: 3 },
  { quem: 'ray', camera: [0.75, 1.42, -0.85], alvo: [0, 1.34, 0], campo: 42, dura: 2.6 },
  { quem: 'buck', camera: [0.5, 1.2, 1.2], alvo: [0.02, 1.34, 0.12], campo: 38, dura: 3 },
  { quem: 'dutch', camera: [-0.18, 0.98, 0.85], alvo: [-0.02, 0.98, 0.1], campo: 42, dura: 2.4 },
  { quem: 'ray', camera: [0.55, 1.5, 0.9], alvo: [0, 1.46, 0.02], campo: 36, dura: 3.2 },
  { quem: 'milo', camera: [1.15, 1.25, 1.35], alvo: [0.05, 1.12, 0.1], campo: 44, dura: 2.6 },
  { quem: 'dutch', camera: [-0.62, 1.48, 0.78], alvo: [0.02, 1.38, 0.04], campo: 38, dura: 3 },
];

function guitarra(cor: string, comprimento: number): Group {
  const f = new Shape();
  f.moveTo(-0.2, -0.13);
  f.bezierCurveTo(-0.3, -0.05, -0.3, 0.12, -0.18, 0.16);
  f.bezierCurveTo(-0.1, 0.19, -0.06, 0.11, 0, 0.12);
  f.bezierCurveTo(0.07, 0.13, 0.12, 0.2, 0.18, 0.13);
  f.bezierCurveTo(0.14, 0.09, 0.12, 0.05, 0.13, 0);
  f.bezierCurveTo(0.12, -0.06, 0.16, -0.08, 0.17, -0.14);
  f.bezierCurveTo(0.1, -0.18, 0.05, -0.1, 0, -0.11);
  f.bezierCurveTo(-0.07, -0.13, -0.12, -0.19, -0.2, -0.13);
  const corpo = new Mesh(
    new ExtrudeGeometry(f, { depth: 0.035, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 3 }),
    new MeshPhongMaterial({ color: cor, shininess: 90, specular: '#888888' }),
  );
  const madeira = new MeshPhongMaterial({ color: '#8a5a2c', shininess: 40 });
  const braco = new Mesh(new BoxGeometry(comprimento, 0.05, 0.022), madeira);
  braco.position.set(comprimento / 2 + 0.08, 0, 0.055);
  const cabeca = new Mesh(new BoxGeometry(0.15, 0.075, 0.018), madeira);
  cabeca.position.set(comprimento + 0.14, 0.012, 0.05);
  const escudo = new Mesh(new BoxGeometry(0.16, 0.09, 0.006), new MeshPhongMaterial({ color: '#f2eee2' }));
  escudo.position.set(-0.03, -0.02, 0.05);
  const g = new Group();
  g.add(corpo, braco, cabeca, escudo);
  return g;
}

function bateria(): Group {
  const g = new Group();
  const pele = new MeshPhongMaterial({ color: '#f4f4f0' });
  const casco = new MeshPhongMaterial({ color: '#c9ccd4', shininess: 90, specular: '#ffffff' });
  const prato = new MeshPhongMaterial({ color: '#c9a040', shininess: 110, specular: '#fff0b0' });
  for (const [x, y, z, r, inclina] of [[-0.32, 0.82, 0.55, 0.18, 0.3], [0.1, 0.86, 0.66, 0.16, 0.35], [0.46, 0.74, 0.5, 0.21, 0.2]] as const) {
    const tambor = new Group();
    tambor.add(new Mesh(new CylinderGeometry(r, r, 0.2, 28), casco));
    const topo = new Mesh(new CylinderGeometry(r * 0.96, r * 0.96, 0.02, 28), pele);
    topo.position.y = 0.1;
    tambor.add(topo);
    tambor.position.set(x, y, z);
    tambor.rotation.x = -inclina;
    g.add(tambor);
  }
  for (const [x, y, z] of [[-0.6, 1.22, 0.5], [0.66, 1.3, 0.55]] as const) {
    const p = new Mesh(new CylinderGeometry(0.02, 0.24, 0.035, 32), prato);
    p.position.set(x, y, z);
    p.rotation.set(-0.3, 0, x * 0.3);
    g.add(p);
  }
  return g;
}

/** Vão do punho em `tocar_bateria` e `girar_baquetas`, a partir do encaixe da mão direita: um ponto do eixo e o rumo da ponta. */
const VAO = { ponto: [0.0403, 0.0031, 0], rumo: [0.1435, -0.4171, 0.8975] } as const;

function baqueta(lado: 'E' | 'D'): Mesh {
  const b = new Mesh(new CylinderGeometry(0.0055, 0.0075, 0.4, 10), new MeshPhongMaterial({ color: '#e2c88f' }));
  const espelho = lado === 'D' ? 1 : -1;
  const rumo = new Vector3(...VAO.rumo).normalize();
  b.position.set(...VAO.ponto).addScaledVector(rumo, 0.125);
  b.position.x *= espelho;
  rumo.x *= espelho;
  b.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), rumo);
  return b;
}

function microfone(): Group {
  const g = new Group();
  const cabo = new Mesh(new CylinderGeometry(0.014, 0.01, 0.17, 12), new MeshPhongMaterial({ color: '#17171b' }));
  const bola = new Mesh(new SphereGeometry(0.03, 16, 12), new MeshPhongMaterial({ color: '#b9bcc4', shininess: 90 }));
  bola.position.y = 0.1;
  g.add(cabo, bola);
  return g;
}

/** Põe o instrumento na mão ou no peito. `attach` guarda a posição em relação ao osso. `emPe` deixa a bateria de fora: só as baquetas. */
export function darInstrumento(personagem: Personagem, { emPe = false } = {}): void {
  const { raiz, id } = personagem;
  raiz.updateMatrixWorld(true);
  const prender = (osso: string, coisa: Group | Mesh, posicao?: Vector3, giro?: [number, number, number]) => {
    const alvo = personagem.osso(osso);
    if (!alvo) return;
    if (posicao) coisa.position.copy(posicao);
    if (giro) coisa.rotation.set(...giro);
    raiz.add(coisa);
    alvo.attach(coisa);
  };
  if (id === 'milo') prender('coluna', guitarra('#e9d9ae', 0.42), new Vector3(-0.08, 1.06, 0.14), [0, -0.18, 0.42]);
  if (id === 'dutch') prender('coluna', guitarra('#d8402c', 0.58), new Vector3(-0.1, 1.0, 0.14), [0, -0.18, 0.5]);
  if (id === 'ray') {
    const mao = personagem.posicaoDoOsso('encaixe_mao_D').sub(raiz.position);
    prender('mao_D', microfone(), mao.add(new Vector3(0.016, 0.004, -0.012)), [0.8, 0, -0.3]);
  }
  if (id === 'buck') {
    if (!emPe) raiz.add(bateria());
    for (const lado of ['E', 'D'] as const) {
      const mao = personagem.posicaoDoOsso(`encaixe_mao_${lado}`).sub(raiz.position);
      const b = baqueta(lado);
      prender(`mao_${lado}`, b, mao.add(b.position));
    }
  }
}

const GIRO = 0.6;
const D = 1600;

/** O cubo do canto do painel: os personagens tocando contra o céu, em tempo real. */
export class Cubo {
  readonly #palco = new Scene();
  readonly #olho = new PerspectiveCamera(42, 1, 0.05, 50);
  readonly #banda = new Map<IdPersonagem, Personagem>();
  readonly #alvos = [0, 1].map(() => new WebGLRenderTarget(288, 288, { samples: 4 }));
  readonly #mapas: IUniform[] = this.#alvos.map(alvo => ({ value: alvo.texture }));
  readonly #cena = new Scene();
  readonly #lente = new PerspectiveCamera((2 * Math.atan(540 / D) * 180) / Math.PI, 1, 100, 4000);
  readonly #caixa: Mesh;
  #plano = 0;
  #tempo = 0;
  #giro = 1;
  readonly #eixo = new Vector3(0, 1, 0);
  /** 0 é a tela cheia; 1, no canto. */
  #abertura = 1;

  constructor(elenco: Elenco) {
    const sol = new DirectionalLight('#fff2dc', 3.9);
    sol.position.set(-2, 3, 2.4);
    this.#palco.add(
      luzAmbiente('#8c96c8', 0.5),
      sol,
      criarCeu({ topo: '#1b2a94', horizonte: '#6f86e4', nuvem: '#ffffff', sombraDaNuvem: '#8f9be0', cobertura: 0.62 }),
    );
    for (const id of Object.keys(PERSONAGENS) as IdPersonagem[]) {
      const p = elenco.criar(id);
      darInstrumento(p);
      p.tocar(PERSONAGENS[id].toca, { transicao: 0 });
      this.#banda.set(id, p);
      this.#palco.add(p.raiz);
    }
    const face = (mapa: IUniform) =>
      new ShaderMaterial({
        uniforms: { mapa },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormal;
          void main() {
            vUv = uv;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D mapa;
          varying vec2 vUv;
          varying vec3 vNormal;
          float borda(vec2 p, float raio) {
            vec2 q = abs(p) - (0.5 - raio);
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - raio;
          }
          void main() {
            vec2 p = vUv - 0.5;
            if (borda(p, 0.09) > 0.0) discard;
            float d = borda(p, 0.17);
            float luz = 0.45 + 0.55 * clamp(vNormal.z, 0.0, 1.0);
            vec3 metal = mix(vec3(0.1, 0.13, 0.17), vec3(0.75, 0.84, 0.92), smoothstep(0.1, 0.9, vUv.y * 0.6 + vUv.x * 0.4));
            vec3 imagem = texture2D(mapa, vUv).rgb * luz;
            imagem += vec3(0.16) * smoothstep(0.55, 1.0, vUv.y) * (1.0 - smoothstep(0.0, 0.9, vUv.x));
            vec3 cor = mix(imagem, metal * luz, smoothstep(-0.006, 0.002, d));
            cor = mix(cor, vec3(0.92, 0.95, 1.0) * luz, (1.0 - smoothstep(0.004, 0.011, abs(d + 0.008))) * 0.85);
            gl_FragColor = vec4(cor, 1.0);
          }`,
      });
    const frente = face(this.#mapas[0]!);
    const lados = face(this.#mapas[1]!);
    this.#caixa = new Mesh(new BoxGeometry(CUBO.lado, CUBO.lado, CUBO.lado), [lados, lados, lados, lados, frente, lados]);
    this.#cena.add(this.#caixa);
    this.#lente.position.z = D;
  }

  /** Passa os quatro e o próprio cubo pela placa de vídeo, no carregamento, para a primeira fase não travar. */
  async preparar(renderer: WebGLRenderer): Promise<void> {
    const camera = this.#olho;
    camera.position.set(0, 1.2, 3);
    camera.lookAt(0, 1.2, 0);
    for (const alvo of this.#alvos) await prepararCena(renderer, this.#palco, camera, alvo);
    await prepararCena(renderer, this.#cena, this.#lente);
  }

  /** Começa com a banda na tela inteira e encolhe até o canto, como no clipe. */
  abrir(): void {
    this.#abertura = 0;
    this.#giro = 1;
    this.#tempo = 0;
  }

  get abrindo(): boolean {
    return this.#abertura < 1;
  }

  desenhar(renderer: WebGLRenderer, aspecto: number, dt: number): void {
    this.#abertura = Math.min(1, this.#abertura + dt / 1.5);
    this.#tempo += dt;
    if (this.#giro >= 1 && this.#tempo > PLANOS[this.#plano]!.dura) {
      this.#giro = 0;
      this.#eixo.fromArray([[0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0]][this.#plano % 4]!);
    }
    if (this.#giro < 1) {
      this.#giro = Math.min(1, this.#giro + dt / GIRO);
      if (this.#giro === 1) {
        this.#plano = (this.#plano + 1) % PLANOS.length;
        this.#tempo = 0;
        this.#alvos.reverse();
        this.#mapas.forEach((mapa, i) => (mapa.value = this.#alvos[i]!.texture));
      }
    }

    const planos = [this.#plano];
    if (this.#giro < 1) planos.push((this.#plano + 1) % PLANOS.length);
    // Só quem aparece se mexe: os outros retomam de onde pararam quando chega a vez deles.
    for (const id of new Set(planos.map(i => PLANOS[i]!.quem))) this.#banda.get(id)!.atualizar(dt);
    planos.forEach((indice, face) => this.#filmar(renderer, indice, face));

    const largura = 1080 * aspecto;
    this.#lente.aspect = aspecto;
    const abertura = limitar((this.#abertura - 0.28) / 0.72, 0, 1);
    const t = entradaSaida(abertura);
    const lado = CUBO.lado;
    const cheio = (Math.max(largura, 1080) / lado) * 1.24;
    const escala = misturar(cheio, 1, saidaCubica(abertura));
    const volta = this.#giro < 1 ? entradaSaida(this.#giro) : 0;
    const encolher = 1 - Math.sin(volta * Math.PI) * 0.1;
    this.#caixa.scale.setScalar(escala * encolher);
    this.#caixa.position.z = (-lado / 2) * escala;
    // O cubo fica sempre no eixo da lente, que é deslocada: assim só a face da frente aparece.
    const dx = misturar(0, largura / 2 - CUBO.x - lado / 2, t);
    const dy = misturar(0, 540 - CUBO.y - lado / 2, t);
    this.#lente.setViewOffset(largura, 1080, dx, dy, largura, 1080);
    this.#caixa.quaternion.setFromAxisAngle(this.#eixo, (-volta * Math.PI) / 2);
    if (abertura < 1) {
      const tombo = Math.sin(t * Math.PI) * 0.62;
      this.#caixa.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0.3, 0.4, 1).normalize(), tombo));
    }
    const limpar = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.#cena, this.#lente);
    renderer.autoClear = limpar;
  }

  #filmar(renderer: WebGLRenderer, indice: number, alvo: number): void {
    const plano = PLANOS[indice]!;
    for (const [id, p] of this.#banda) p.raiz.visible = id === plano.quem;
    this.#olho.position.set(...plano.camera);
    this.#olho.position.x += Math.sin(this.#tempo * 0.5 + indice) * 0.05;
    this.#olho.lookAt(...plano.alvo);
    this.#olho.fov = plano.campo;
    this.#olho.updateProjectionMatrix();
    const antes = renderer.getRenderTarget();
    renderer.setRenderTarget(this.#alvos[alvo]!);
    renderer.clear();
    renderer.render(this.#palco, this.#olho);
    renderer.setRenderTarget(antes);
  }

  /** As quatro cabeças soltas da troca de personagem, como imagens de fundo transparente. */
  retratar(renderer: WebGLRenderer): Partial<Record<IdPersonagem, HTMLCanvasElement>> {
    const lado = 224;
    const alvo = new WebGLRenderTarget(lado, lado, { samples: 4 });
    const cena = new Scene();
    const luz = new DirectionalLight('#ffffff', 4);
    luz.position.set(2, 1.5, 2);
    cena.add(luz, luzAmbiente('#ffffff', 0.16));
    const olho = new PerspectiveCamera(17, 1, 0.1, 10);
    const retratos: Partial<Record<IdPersonagem, HTMLCanvasElement>> = {};
    const pixels = new Uint8Array(lado * lado * 4);
    for (const [id, p] of this.#banda) {
      p.tocar('parado', { transicao: 0 });
      p.atualizar(0);
      p.raiz.visible = true;
      cena.add(p.raiz);
      const cabeca = p.posicaoDoOsso('cabeca');
      olho.position.set(cabeca.x + 0.16, cabeca.y + 0.05, cabeca.z + 1.17);
      olho.lookAt(cabeca.x, cabeca.y + 0.05, cabeca.z);
      // Só o que está acima da linha do queixo à nuca aparece: a cabeça inteira, sem pescoço.
      const corte = new Plane().setFromNormalAndCoplanarPoint(
        new Vector3(0, 1, 1.1).normalize(),
        new Vector3(cabeca.x, cabeca.y - 0.045, cabeca.z),
      );
      renderer.setRenderTarget(alvo);
      renderer.setClearColor(0, 0);
      renderer.clippingPlanes = [corte];
      renderer.clear();
      renderer.render(cena, olho);
      renderer.clippingPlanes = [];
      renderer.readRenderTargetPixels(alvo, 0, 0, lado, lado, pixels);
      const tela = document.createElement('canvas');
      tela.width = tela.height = lado;
      const g = tela.getContext('2d')!;
      const imagem = g.createImageData(lado, lado);
      for (let j = 0; j < lado; j++) {
        imagem.data.set(pixels.subarray((lado - 1 - j) * lado * 4, (lado - j) * lado * 4), j * lado * 4);
      }
      g.putImageData(imagem, 0, 0);
      retratos[id] = tela;
      this.#palco.add(p.raiz);
      p.tocar(PERSONAGENS[id].toca, { transicao: 0 });
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(0, 1);
    alvo.dispose();
    return retratos;
  }
}
