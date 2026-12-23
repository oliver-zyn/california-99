import { Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';
import { ARCOS } from './relevo';

export interface Vista {
  /** Ângulo da câmera em volta do jogador, a partir das costas. */
  volta: number;
  distancia: number;
  altura: number;
  /** Metros acima dos pés para onde a câmera olha. */
  mira: number;
  /** Quanto o jogador sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
}

/** Quanto a câmera sobe, no máximo, para ver por cima do que tampa o jogador. */
const SUBIDA_MAXIMA = 2.4;

const GRAU = Math.PI / 180;
export const OLHAR_NA_PRANCHA: LimitesDoOlhar = { lado: 60 * GRAU, cima: 8 * GRAU, baixo: 20 * GRAU };
/** Na queda e no teto do tanque há menos o que ver dos lados, e o pouso não pode sair da tela. */
export const OLHAR_NO_VALE: LimitesDoOlhar = { lado: 45 * GRAU, cima: 8 * GRAU, baixo: 14 * GRAU };
/** Somado à curva da prancha: abaixo de 90°, direita é sempre a direita da tela. */
const MAIOR_GIRO = 74 * GRAU;
/** Metros à frente, no caminho da lente girada, em que não pode haver tronco nem pedra alta. */
const ADIANTE = [0, 6, 12];

/** Câmera que persegue a prancha por trás, em ângulos: não atrasa por mais rápido que ela vá. */
export class Perseguidora {
  readonly #vista: Vista = { volta: 0, distancia: 5, altura: 1.8, mira: 1, desvio: 0.7, campo: 62 };
  #rumo = 0;
  #rolagem = 0;
  #sobe = 0;
  #livre = 0;
  /** Quanto do giro do jogador passaria do limite. */
  #sobra = 0;
  /** Quanto do giro do jogador cabe entre as árvores, de 0 a 1. */
  #cabe = 1;
  readonly posicao = new Vector3();
  readonly #olhar = new Vector3();

  constructor(private readonly olhar?: Olhar) {}

  cortar(rumo: number, vista?: Vista): void {
    this.#rumo = rumo;
    this.#rolagem = this.#sobe = this.#livre = this.#sobra = 0;
    this.#cabe = 1;
    if (vista) Object.assign(this.#vista, vista);
  }

  mirar(
    camera: CameraJogo,
    alvo: Vector3,
    rumo: number,
    vista: Vista,
    {
      taxa = 3,
      rolagem = 0,
      chao,
      velocidadeY = 0,
      folga = 0.55,
      forro,
      livre,
    }: {
      taxa?: number;
      rolagem?: number;
      chao?: (x: number, z: number) => number;
      velocidadeY?: number;
      /** Altura mínima da lente acima da neve. */
      folga?: number;
      /** Até onde a lente pode subir, debaixo de um teto. */
      forro?: (x: number, z: number) => number;
      /** Se a lente cabe neste ponto. */
      livre?: (x: number, y: number, z: number) => boolean;
    },
    dt: number,
  ): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], taxa, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-5.5 * dt));
    this.#rolagem = aproximar(this.#rolagem, rolagem, 6, dt);
    // Descendo, a câmera fica acima da ladeira; subindo a rampa, abaixo.
    this.#sobe = aproximar(this.#sobe, limitar(-velocidadeY * 0.06, -0.6, 1.2) * Math.max(0, Math.cos(v.volta)), 4, dt);

    // O desvio também vira a lente: a conta é até para onde ela olha.
    const ja = giroCurto(rumo, this.#rumo) + v.volta + v.desvio / v.distancia;
    const volta = this.olhar?.volta ?? 0;
    const sobra = volta - limitar(volta, Math.min(0, -MAIOR_GIRO - ja), Math.max(0, MAIOR_GIRO - ja));
    // Aos poucos: a batida numa pedra vira a prancha de uma vez, e a lente não pode ir junto.
    this.#sobra = limitar(aproximar(this.#sobra, sobra, 9, dt), Math.min(0, volta), Math.max(0, volta));
    const pedido = volta - this.#sobra;
    const y = alvo.y + v.altura + this.#sobe;
    if (livre) {
      let cabe = 1;
      for (; cabe > 0 && pedido; cabe -= 0.25) {
        const a = this.#rumo + Math.PI + v.volta + pedido * cabe;
        const [x, z] = [alvo.x + Math.sin(a) * v.distancia, alvo.z + Math.cos(a) * v.distancia];
        if (ADIANTE.every(d => livre(x + Math.sin(rumo) * d, y + velocidadeY * d * 0.04, z + Math.cos(rumo) * d))) break;
      }
      this.#cabe = aproximar(this.#cabe, cabe, cabe < this.#cabe ? 4.5 : 1.5, dt);
    }
    const a = this.#rumo + Math.PI + v.volta + pedido * this.#cabe;
    const p = this.posicao;
    p.set(alvo.x + Math.sin(a) * v.distancia, y, alvo.z + Math.cos(a) * v.distancia);
    this.olhar?.aplicar(p, this.#olhar.copy(alvo).setY(alvo.y + v.mira), alvo, 0);
    if (chao) {
      // Sobe o bastante para nenhuma rampa, pedra ou lombada tampar o jogador.
      let falta = chao(p.x, p.z) + folga - p.y;
      for (let t = 0.2; t < 1; t += 0.2) {
        const [x, z] = [misturar(alvo.x, p.x, t), misturar(alvo.z, p.z, t)];
        falta = Math.max(falta, (chao(x, z) + folga * 0.45 - (alvo.y + 0.25) * (1 - t)) / t - p.y);
      }
      // Encostado numa pedra grande não adianta: passar por cima dela seria ir para o alto do morro.
      falta = limitar(falta, 0, SUBIDA_MAXIMA);
      this.#livre = Math.max(aproximar(this.#livre, falta, falta > this.#livre ? 26 : 3, dt), 0);
      p.y += this.#livre;
      p.y = Math.max(p.y, chao(p.x, p.z) + folga * 0.75);
    }
    if (forro) p.y = Math.min(p.y, forro(p.x, p.z));
    this.#olhar.copy(alvo);
    this.#olhar.y += v.mira;
    // Mirar à esquerda do jogador põe o jogador à direita, longe do painel.
    const [dx, dz] = [this.#olhar.x - p.x, this.#olhar.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    this.#olhar.x += (dz / d) * v.desvio;
    this.#olhar.z -= (dx / d) * v.desvio;
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}

/** Vista de costas, perto do corpo: baixa quase até a neve na curva e abre a lente com a velocidade. */
export function vistaDaDescida(rapidez: number, noAr: boolean, tempoNoAr: number, inclinado = 0): Vista {
  const v = limitar((rapidez - 8) / 20, 0, 1);
  const ar = noAr ? degrau(0.15, 0.7, tempoNoAr) : 0;
  const curva = Math.abs(inclinado);
  return {
    // Um fio para o lado: a prancha e a pose aparecem, e a pista à frente também.
    volta: 0.14,
    distancia: misturar(2.9, 3.25, v) + ar * 0.5 - curva * 0.25,
    altura: misturar(1.45, 1.3, v) + ar * 0.4 - curva * 0.55,
    mira: misturar(0.95, 1.05, v) - ar * 0.15,
    desvio: 0.8,
    campo: misturar(56, 66, v),
  };
}

/** A cena do segundo arco: baixa, com a boca de luz no fundo; depois, rente à neve, contra o céu da crista. */
export const PLANOS_DO_ARCO: readonly { ate: number; vista: Vista; folga: number }[] = [
  { ate: ARCOS[1]! + 12, vista: { volta: -0.55, distancia: 2.9, altura: 0.6, mira: 1, desvio: 0.6, campo: 62 }, folga: 0.3 },
  { ate: Infinity, vista: { volta: 0.75, distancia: 2.7, altura: 0.3, mira: 1.05, desvio: 0.6, campo: 60 }, folga: 0.25 },
];
