import {
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Path,
  PerspectiveCamera,
  Scene,
  Shape,
  ShapeGeometry,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { degrau, entradaSaida, limitar, misturar, saidaCubica } from '../contas';
import { pintarTextura } from '../efeitos/texturas';
import { luzAmbiente } from '../luz';
import type { Elenco } from '../modelos';
import { darInstrumento } from '../painel/cubo';
import { escrever, escreverNumero, larguraInclinada } from '../painel/fonte';
import type { Personagem } from '../personagem';
import { fractal } from '../sorteio';
import { type Escolha, type IdPersonagem, PERSONAGENS } from '../tipos';
import { criarCeuDosMenus } from './ceuDosMenus';

const GENTE: IdPersonagem[] = ['ray', 'buck', 'dutch', 'milo'];
export const ORDEM: readonly Escolha[] = ['elenco', ...GENTE];
const FACES = 4;
/** Os quatro juntos: lado, frente e quem é. RAY na frente, como na abertura do clipe. */
const JUNTOS: [number, number, IdPersonagem][] = [[-0.93, 0.08, 'dutch'], [-0.3, 0.48, 'ray'], [0.3, 0, 'buck'], [0.94, -0.18, 'milo']];
const L = 3.05;
const A = 2.39;
/** Distância do eixo até a face da frente. */
const R = 2.2;
const GIRO = 0.5;
/** Segundos de cada um na passagem da abertura: o primeiro ainda espera o prisma chegar. */
const VEZ = { primeiro: 2.2, outros: 1.8 };
/** Aqui não há bateria: sentado para tocar, BUCK ficaria no ar. Em pé, com as baquetas, como no clipe. */
export const gestoNaSelecao = (id: IdPersonagem): string => (id === 'buck' ? 'girar_baquetas' : PERSONAGENS[id].toca);
const TITULO = 'PLAYER SELECT';
const ALTURA_DO_TITULO = 72;

/** O que cobre o canto de cima à direita, no quadro de 1440 × 1080. */
export interface Coberto {
  esquerda: number;
  fundo: number;
}

/** Quanto quem está na tela e os atributos descem para não entrar embaixo do canto. */
export const descida = (canto?: { fundo: number }): number => Math.max(0, (canto?.fundo ?? 0) - 420);

/** Centro do título no quadro de 1440: no meio, ou mais à esquerda para acabar antes de `livre`. */
export const centroDoTitulo = (livre = Infinity): number =>
  Math.min(724, livre - 20 - larguraInclinada(TITULO, ALTURA_DO_TITULO) / 2);

type Canto = [number, number, number];

function quadrilatero([a, b, c, d]: [Canto, Canto, Canto, Canto]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  g.computeVertexNormals();
  return g;
}

function moldura(l: number, a: number, raio: number, traco: number): ShapeGeometry {
  const contorno = <T extends Path>(p: T, x: number, y: number, r: number): T => {
    p.moveTo(-x + r, -y);
    p.lineTo(x - r, -y);
    p.quadraticCurveTo(x, -y, x, -y + r);
    p.lineTo(x, y - r);
    p.quadraticCurveTo(x, y, x - r, y);
    p.lineTo(-x + r, y);
    p.quadraticCurveTo(-x, y, -x, y - r);
    p.lineTo(-x, -y + r);
    p.quadraticCurveTo(-x, -y, -x + r, -y);
    return p;
  };
  const forma = contorno(new Shape(), l / 2, a / 2, raio);
  forma.holes.push(contorno(new Path(), l / 2 - traco, a / 2 - traco, raio - traco));
  return new ShapeGeometry(forma, 8);
}

/** Vermelho fundo com dobras claras de cetim. `claro` diz onde elas aparecem. */
function cetim(claro: (u: number, v: number) => number): MeshBasicMaterial {
  const mapa = pintarTextura(256, 256, (u, v) => {
    const dobra = 0.5 + 0.9 * fractal(u * 4.5 + v * 0.9, v * 0.7 + 3, 3, 21);
    const k = limitar(claro(u, v) * dobra * 1.5, 0, 1);
    return [misturar(0.78, 0.96, k), misturar(0.005, 0.47, k), misturar(0.005, 0.38, k)];
  });
  return new MeshBasicMaterial({ map: mapa });
}

/** Escolha de quem joga: prisma vermelho que gira de um para o outro. A face que chega recebe a próxima opção. */
export class Selecao {
  indice = 0;
  readonly #cena = new Scene();
  readonly #camera = new PerspectiveCamera(30, 1, 0.1, 100);
  readonly #prisma = new Group();
  readonly #faces: Group[];
  /** Quem aparece em cada opção, na mesma ordem de `ORDEM`. */
  readonly #opcoes: { grupo: Group; gente: Personagem[] }[];
  #face = 0;
  readonly #ceu = criarCeuDosMenus();
  #angulo = 0;
  #de = 0;
  #giro = 1;
  #tempo = 0;
  #contagem = 0;
  #aceso = { lado: 0, tempo: 0 };
  #escolhido = false;
  /** Segundos que faltam para a passagem ir para o próximo. Sem passagem, nulo. */
  #vez: number | null = null;

  constructor(elenco: Elenco) {
    const sol = new DirectionalLight('#fff6ea', 2.5);
    sol.position.set(-2.5, 3, 6);
    this.#cena.add(this.#ceu, sol, luzAmbiente('#c8a5a5', 0.36));
    const painel = cetim((u, v) => degrau(0.35, 1.1, u * 0.85 + (1 - v) * 0.55 - 0.1) * 0.85 + 0.05);
    const abas = { '-1': cetim(() => 0.95), '1': cetim((u, v) => degrau(0.6, 1.4, u + 1 - v) * 0.4) };
    const linha = new MeshBasicMaterial({ color: '#ffb36a' });
    this.#faces = Array.from({ length: FACES }, (_, i) => {
      const face = new Group();
      face.rotation.y = (i * Math.PI) / 2;
      const frente = new Mesh(quadrilatero([[-L / 2, -A / 2, R], [L / 2, -A / 2, R], [L / 2, A / 2, R], [-L / 2, A / 2, R]]), painel);
      face.add(frente);
      // Abas inclinadas: a ponta de fora vem para a frente, como páginas abertas atrás do painel.
      for (const s of [-1, 1] as const) {
        const dentro = (s * L) / 2 - s * 0.05;
        const fora = s * (L / 2 + 0.94);
        const pontos: [Canto, Canto, Canto, Canto] = [
          [dentro, -A * 0.36, R - 1.05], [fora, -A * 0.36, R - 0.12], [fora, A * 0.36, R - 0.12], [dentro, A * 0.36, R - 1.05],
        ];
        face.add(new Mesh(quadrilatero(s > 0 ? pontos : [pontos[1], pontos[0], pontos[3], pontos[2]]), abas[s]));
      }
      const borda = new Mesh(moldura(2.74, 2.17, 0.17, 0.011), linha);
      borda.position.z = R + 0.004;
      face.add(borda);
      this.#prisma.add(face);
      return face;
    });
    this.#opcoes = ORDEM.map(quem => {
      const grupo = new Group();
      const por = (id: IdPersonagem, x: number, z: number, tamanho: number) => {
        const p = elenco.criar(id);
        if (id === 'buck') darInstrumento(p, { emPe: true });
        p.raiz.position.set(x, -0.9, R + 0.36 + z);
        p.raiz.scale.setScalar(tamanho);
        p.tocar(gestoNaSelecao(id), { transicao: 0 });
        grupo.add(p.raiz);
        return p;
      };
      const gente = quem === 'elenco' ? JUNTOS.map(([x, z, id]) => por(id, x, z, 0.8)) : [por(quem, 0, 0, 0.92)];
      return { grupo, gente };
    });
    this.#cena.add(this.#prisma);
  }

  /** Desenha cada opção uma vez no carregamento: na passagem, ninguém chega travando o quadro. */
  preparar(renderer: WebGLRenderer, tela: { width: number; height: number }): void {
    // Numa folha à parte: a tela de verdade está mostrando o carregamento.
    const folha = document.createElement('canvas');
    folha.width = tela.width;
    folha.height = tela.height;
    const g = folha.getContext('2d')!;
    for (this.indice = ORDEM.length - 1; ; this.indice--) {
      this.iniciar();
      this.#tempo = 10;
      this.desenhar(renderer, g, 1, 0);
      if (!this.indice) break;
    }
    // O navegador só desenha de fato uma folha que ninguém vê quando alguém a lê.
    g.getImageData(0, 0, 1, 1);
  }

  get atual(): Escolha {
    return ORDEM[this.indice]!;
  }

  /** `passar` mostra um por um antes de parar nos quatro juntos. */
  iniciar(passar = false): void {
    if (passar) this.indice = ORDEM.indexOf(GENTE[0]!);
    this.#vez = passar ? VEZ.primeiro : null;
    this.#face = 0;
    this.#angulo = this.#de = 0;
    for (const { grupo } of this.#opcoes) grupo.removeFromParent();
    this.#faces[0]!.add(this.#opcoes[this.indice]!.grupo);
    this.#giro = 1;
    this.#tempo = 0;
    this.#contagem = 0;
    this.#escolhido = false;
  }

  /** Conta o tempo da passagem. Devolve se virou agora. */
  passar(dt: number): boolean {
    if (this.#vez === null || (this.#vez -= dt) > 0) return false;
    this.#virar(1);
    this.#vez = this.atual === 'elenco' ? null : VEZ.outros;
    return true;
  }

  /** O jogador mexeu: fica em quem está na tela. */
  pararDePassar(): void {
    this.#vez = null;
  }

  /** Vira o prisma: -1 é o de trás, 1 é o próximo. */
  virar(lado: -1 | 1): void {
    this.pararDePassar();
    if (!this.#escolhido) this.#virar(lado);
  }

  #virar(lado: -1 | 1): void {
    this.#de = this.#prisma.rotation.y;
    this.#angulo -= (lado * Math.PI) / 2;
    const saindo = this.#opcoes[this.indice]!.grupo;
    this.indice = (this.indice + lado + ORDEM.length) % ORDEM.length;
    this.#face = (this.#face + lado + FACES) % FACES;
    const chegando = this.#opcoes[this.indice]!.grupo;
    // Só quem sai e quem chega ficam no prisma: as outras faces giram vazias.
    for (const { grupo } of this.#opcoes) if (grupo !== saindo && grupo !== chegando) grupo.removeFromParent();
    this.#faces[this.#face]!.add(chegando);
    this.#giro = 0;
    this.#contagem = 0;
    this.#aceso = { lado, tempo: 0.28 };
  }

  confirmar(): void {
    this.pararDePassar();
    this.#escolhido = true;
    for (const p of this.#opcoes[this.indice]!.gente) p.tocar('vitoria', { transicao: 0.12 });
    this.#tempo = 10;
  }

  soltar(): void {
    for (const p of this.#opcoes[this.indice]!.gente) p.tocar(gestoNaSelecao(p.id), { transicao: 0 });
  }

  /** `coberto` é o que tapa o canto de cima, se houver. */
  desenhar(renderer: WebGLRenderer, g: CanvasRenderingContext2D, aspecto: number, dt: number, coberto?: Coberto): void {
    this.#tempo += dt;
    this.#giro = Math.min(1, this.#giro + dt / GIRO);
    this.#contagem = Math.min(1, this.#contagem + dt / (this.#giro < 0.7 ? Infinity : 0.75));
    this.#aceso.tempo -= dt;
    this.#prisma.rotation.y = this.#de + (this.#angulo - this.#de) * entradaSaida(this.#giro);
    const recuo = Math.sin(this.#giro * Math.PI) * 0.9;
    const entra = 1 - saidaCubica(limitar(this.#tempo / 0.6, 0, 1));
    this.#prisma.position.set(0, 0, -R - recuo - entra * 9);
    this.#prisma.rotation.x = entra * 1.1;
    this.#opcoes.forEach(({ grupo, gente }, i) => {
      if (!grupo.parent) return;
      if (i !== this.indice && this.#giro >= 1) grupo.removeFromParent();
      else for (const p of gente) p.atualizar(dt);
    });
    this.#ceu.material.uniforms['deslocar']!.value = 0.4 + this.#tempo * 0.012;
    const camera = this.#camera;
    camera.aspect = aspecto;
    camera.position.set(0, 0.09, 7.5);
    camera.lookAt(new Vector3(0, 0.09, 0));
    const desce = descida(coberto);
    if (desce) camera.setViewOffset(aspecto * 1080, 1080, 0, -desce, aspecto * 1080, 1080);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.render(this.#cena, camera);
    this.#escrever(g, coberto);
  }

  #escrever(g: CanvasRenderingContext2D, coberto?: Coberto): void {
    const { width: l, height: a } = g.canvas;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, l, a);
    const u = a / 1080;
    g.setTransform(u, 0, 0, u, l / 2 - 720 * u, 0);
    escrever(g, TITULO, centroDoTitulo(coberto?.esquerda), 108, {
      altura: ALTURA_DO_TITULO,
      cor: '#eaf0ff',
      tipo: 'vazada',
      alinhar: 'centro',
      peso: 1.45,
      relevo: 'rgba(20,24,110,.55)',
    });
    const { atual } = this;
    const nome = atual === 'elenco' ? 'ALL FOUR' : PERSONAGENS[atual].nome;
    if (this.#giro > 0.55) {
      escrever(g, nome, 720, 922, { altura: 70, cor: '#ffffff', alinhar: 'centro', peso: 1.6, relevo: 'rgba(20,24,110,.6)' });
    }
    for (const [lado, x] of [[-1, 125], [1, 1310]] as const) {
      const aceso = this.#aceso.lado === lado && this.#aceso.tempo > 0;
      g.fillStyle = aceso ? '#d8f52e' : 'rgba(206,210,246,.9)';
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(x - lado * 6, 955);
      g.lineTo(x - lado * 92, 912);
      g.lineTo(x - lado * 92, 998);
      g.closePath();
      g.fill();
      g.stroke();
    }
    if (this.#giro < 0.7) return;
    if (atual === 'elenco') {
      escrever(g, 'EACH STAGE PICKS ITS OWN', 720, 1012, { altura: 25, cor: '#e4e8ff', alinhar: 'centro', peso: 1.15, relevo: 'rgba(20,24,110,.6)' });
      return;
    }
    const ficha = PERSONAGENS[atual];
    const t = saidaCubica(this.#contagem);
    const [talento, forca, folego, agilidade, carisma, ritmo] = ficha.atributos;
    const claro = '#ffe3dc';
    const linhas = [
      [ficha.talento, talento, 'AGILITY', agilidade],
      ['STRENGTH', forca, 'CHARISMA', carisma],
      ['STAMINA', folego, 'RHYTHM', ritmo],
    ] as const;
    const numero = (v: number) => (v * t).toFixed(1).padStart(4, '0');
    const barra = (x: number, y: number, v: number, daDireita: boolean) => {
      g.strokeStyle = 'rgba(255,214,190,.95)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(x, y, 214, 14, 4);
      g.stroke();
      const cheio = 210 * ((v * t) / 20);
      g.fillStyle = '#ffc24a';
      g.fillRect(daDireita ? x + 212 - cheio : x + 2, y + 2.5, cheio, 9);
    };
    linhas.forEach(([nomeE, valorE, nomeD, valorD], i) => {
      const y = 455 + descida(coberto) + i * 84;
      escrever(g, nomeE, 352, y, { altura: 29, cor: claro, alinhar: 'direita', peso: 1.15 });
      barra(136, y + 41, valorE, true);
      escreverNumero(g, numero(valorE), 530, y - 4, { altura: 39, cor: claro, peso: 1.45 });
      escreverNumero(g, numero(valorD), 1088, y - 4, { altura: 39, cor: claro, peso: 1.45 });
      escrever(g, nomeD, 1117, y, { altura: 29, cor: claro, peso: 1.15 });
      barra(1118, y + 41, valorD, false);
    });
  }
}
