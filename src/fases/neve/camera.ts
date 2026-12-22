import { Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';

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
    { taxa = 3, rolagem = 0, chao, velocidadeY = 0 }: { taxa?: number; rolagem?: number; chao?: (x: number, z: number) => number; velocidadeY?: number },
    dt: number,
  ): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], taxa, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-5.5 * dt));
    this.#rolagem = aproximar(this.#rolagem, rolagem, 6, dt);
    // Descendo, a câmera fica acima da ladeira; subindo a rampa, abaixo.
    this.#sobe = aproximar(this.#sobe, limitar(-velocidadeY * 0.075, -0.7, 1.5), 4, dt);

    const a = this.#rumo + Math.PI + v.volta;
    const p = this.posicao;
    p.set(alvo.x + Math.sin(a) * v.distancia, alvo.y + v.altura + this.#sobe, alvo.z + Math.cos(a) * v.distancia);
    if (chao) {
      // Sobe o bastante para nenhuma rampa ou lombada tampar o jogador.
      let falta = chao(p.x, p.z) + 0.7 - p.y;
      for (let t = 0.2; t < 1; t += 0.2) {
        const [x, z] = [misturar(alvo.x, p.x, t), misturar(alvo.z, p.z, t)];
        falta = Math.max(falta, (chao(x, z) + 0.3 - (alvo.y + 0.5) * (1 - t)) / t - p.y);
      }
      this.#livre = Math.max(aproximar(this.#livre, Math.max(0, falta), falta > this.#livre ? 16 : 3, dt), 0);
      p.y += this.#livre;
      p.y = Math.max(p.y, chao(p.x, p.z) + 0.5);
    }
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

/** Vista de costas que se afasta e abre a lente com a velocidade. */
export function vistaDaDescida(rapidez: number, noAr: boolean, tempoNoAr: number): Vista {
  const v = limitar((rapidez - 8) / 20, 0, 1);
  const ar = noAr ? degrau(0.15, 0.7, tempoNoAr) : 0;
  return {
    volta: 0.3,
    distancia: misturar(4.6, 5.3, v) + ar * 0.9,
    altura: misturar(1.75, 1.35, v) + ar * 0.5,
    mira: misturar(0.95, 1.05, v) - ar * 0.2,
    desvio: 0.75,
    campo: misturar(58, 76, v),
  };
}
