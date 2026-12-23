import { Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import { ARCOS, CRISTA, FENDAS, PENHASCO, TROCA_DO_SOL } from './relevo';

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

/** Câmera que persegue a prancha por trás, em ângulos: não atrasa por mais rápido que ela vá. */
export class Perseguidora {
  readonly #vista: Vista = { volta: 0, distancia: 5, altura: 1.8, mira: 1, desvio: 0.7, campo: 62 };
  #rumo = 0;
  #rolagem = 0;
  #sobe = 0;
  #livre = 0;
  readonly posicao = new Vector3();
  readonly #olhar = new Vector3();

  cortar(rumo: number, vista?: Vista): void {
    this.#rumo = rumo;
    this.#rolagem = this.#sobe = this.#livre = 0;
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
    }: {
      taxa?: number;
      rolagem?: number;
      chao?: (x: number, z: number) => number;
      velocidadeY?: number;
      /** Altura mínima da lente acima da neve. */
      folga?: number;
      /** Até onde a lente pode subir, debaixo de um teto. */
      forro?: (x: number, z: number) => number;
    },
    dt: number,
  ): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], taxa, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-5.5 * dt));
    this.#rolagem = aproximar(this.#rolagem, rolagem, 6, dt);
    // Descendo, a câmera fica acima da ladeira; subindo a rampa, abaixo.
    this.#sobe = aproximar(this.#sobe, limitar(-velocidadeY * 0.06, -0.6, 1.2) * Math.max(0, Math.cos(v.volta)), 4, dt);

    const a = this.#rumo + Math.PI + v.volta;
    const p = this.posicao;
    p.set(alvo.x + Math.sin(a) * v.distancia, alvo.y + v.altura + this.#sobe, alvo.z + Math.cos(a) * v.distancia);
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
    volta: 0.3,
    distancia: misturar(2.9, 3.25, v) + ar * 0.5 - curva * 0.25,
    altura: misturar(1.45, 1.3, v) + ar * 0.4 - curva * 0.55,
    mira: misturar(0.95, 1.05, v) - ar * 0.15,
    desvio: 0.8,
    campo: misturar(56, 66, v),
  };
}

/** Plano de corte seco da descida. Com `noAr`, só vale enquanto a prancha está no ar. */
export interface Plano {
  de: number;
  ate: number;
  noAr: boolean;
  vista: Vista;
  folga?: number;
}

/**
 * Os planos do clipe, só onde não há perigo por perto. No chão a câmera nunca passa de 70° das
 * costas: a direita do comando continua sendo a direita da tela.
 */
export const PLANOS: readonly Plano[] = [
  // Largada: rente à neve, de lado.
  { de: 9, ate: 34, noAr: false, vista: { volta: 1.1, distancia: 2.6, altura: 0.45, mira: 0.8, desvio: 0.5, campo: 58 }, folga: 0.3 },
  // Debaixo do primeiro arco: baixa e do outro lado.
  { de: ARCOS[0]! - 13, ate: ARCOS[0]! + 11, noAr: false, vista: { volta: -0.8, distancia: 2.7, altura: 0.55, mira: 1, desvio: 0.5, campo: 60 }, folga: 0.3 },
  // Primeira fenda: de cima, com o abismo e as pedras embaixo.
  { de: FENDAS[0]!.z - 3, ate: FENDAS[0]!.z + 60, noAr: true, vista: { volta: 0.55, distancia: 2.7, altura: 2.5, mira: 0.55, desvio: 0.45, campo: 64 } },
  // Entre as pedras: do alto, com o caminho livre inteiro à vista.
  { de: 424, ate: 504, noAr: false, vista: { volta: 0.42, distancia: 4.4, altura: 3.2, mira: 0.75, desvio: 0.9, campo: 58 } },
  // Chegada ao segundo arco: baixa, com a boca de luz no fundo. É neste corte que o sol troca de lado.
  { de: TROCA_DO_SOL + 12, ate: ARCOS[1]! + 14, noAr: false, vista: { volta: -0.55, distancia: 2.9, altura: 0.6, mira: 1, desvio: 0.6, campo: 62 }, folga: 0.3 },
  // Subida da crista: rente à neve, contra o céu.
  { de: ARCOS[1]! + 14, ate: CRISTA + 1, noAr: false, vista: { volta: 0.6, distancia: 2.7, altura: 0.3, mira: 1.05, desvio: 0.6, campo: 60 }, folga: 0.25 },
  // Salto da crista: de lado e de baixo, contra o sol; depois quase de frente, com a serra atrás.
  { de: CRISTA + 1, ate: CRISTA + 24, noAr: true, vista: { volta: 0.95, distancia: 3.9, altura: -0.75, mira: 0.95, desvio: 0.7, campo: 60 } },
  { de: CRISTA + 24, ate: CRISTA + 72, noAr: true, vista: { volta: 2.35, distancia: 3.3, altura: 0.1, mira: 0.9, desvio: 0.6, campo: 58 } },
  // Segunda fenda: silhueta vista de baixo.
  { de: FENDAS[1]!.z - 3, ate: FENDAS[1]!.z + 60, noAr: true, vista: { volta: 0.85, distancia: 3.3, altura: -0.85, mira: 0.85, desvio: 0.7, campo: 60 } },
  // Últimos metros antes do penhasco.
  { de: PENHASCO - 42, ate: PENHASCO + 1, noAr: false, vista: { volta: -0.75, distancia: 2.7, altura: 0.5, mira: 0.95, desvio: 0.5, campo: 60 }, folga: 0.3 },
];

export const PLANO_DO_ARCO = PLANOS.find(p => p.de === ARCOS[0]! - 13)!;

/** Metros que um plano ainda precisa ter para valer o corte. */
const ENTRADA = 10;

/**
 * O plano que vale agora, ou nenhum: aí é a câmera de costas. No ar, um plano só entra se ainda houver
 * voo para ele; senão fica o `atual` até a hora de devolver a vista da pista.
 */
export function planoEm(z: number, noAr: boolean, tempoNoAr: number, chegando: number, atual: Plano | null = null): Plano | null {
  const voa = noAr && chegando > 0.42;
  // Só entra quem ainda tem uns metros pela frente: senão seria um corte para voltar logo em seguida.
  const novo = PLANOS.find(p => z >= p.de && z < p.ate - (p === atual ? 0 : ENTRADA) && (!p.noAr || (voa && tempoNoAr > 0.08 && (p === atual || chegando > 1.1))));
  return novo ?? (voa && atual?.noAr ? atual : null);
}
