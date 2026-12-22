import { Vector3 } from 'three';
import { TAU, aproximar, giroCurto, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';

/** Onde a câmera fica em volta da libélula, em relação ao rumo dela. */
export interface Vista {
  /** Ângulo a partir das costas: 0 atrás, PI de frente, positivo passa pela esquerda de quem voa. */
  volta: number;
  distancia: number;
  /** Metros acima do lombo. */
  altura: number;
  /** Altura do ponto olhado. */
  mira: number;
  /** Metros que a libélula sai do centro da tela, para a direita. */
  desvio: number;
  campo: number;
  /** Quanto o horizonte acompanha a inclinação do voo. */
  gira: number;
}

export const DE_COSTAS: Vista = { volta: 0, distancia: 6.6, altura: 1.75, mira: 0.5, desvio: 0.35, campo: 64, gira: 0.3 };

export class CameraDeVoo {
  readonly vista: Vista = { ...DE_COSTAS };
  #rumo = 0;
  #rolagem = 0;
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();
  readonly #raio = new Vector3();
  #aperto = 1;

  cortar(rumo: number, vista: Vista = DE_COSTAS): void {
    Object.assign(this.vista, vista);
    this.#rumo = rumo;
    this.#rolagem = 0;
    this.#aperto = 1;
  }

  /** `livre` diz quantos metros há até a parede mais próxima de um ponto. */
  mirar(
    camera: CameraJogo,
    alvo: Vector3,
    rumo: number,
    rolagem: number,
    vista: Vista,
    { taxa = 3.2, livre }: { taxa?: number; livre?: (p: Vector3) => number },
    dt: number,
  ): void {
    const v = this.vista;
    for (const k of ['distancia', 'altura', 'mira', 'desvio', 'campo', 'gira'] as const) v[k] = aproximar(v[k], vista[k], taxa, dt);
    // Dá a volta pelo lado pedido, sem escolher o caminho mais curto.
    v.volta = aproximar(v.volta, vista.volta, taxa * 0.8, dt);
    if (Math.abs(v.volta) > TAU) v.volta %= TAU;
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-6.5 * dt));
    this.#rolagem = aproximar(this.#rolagem, -rolagem * v.gira * Math.cos(v.volta), 7, dt);

    const a = this.#rumo + Math.PI + v.volta;
    const p = this.#posicao;
    this.#raio.set(Math.sin(a) * v.distancia, v.altura, Math.cos(a) * v.distancia);
    let cabe = 1;
    if (livre) {
      // Parede entre a câmera e a libélula: chega mais perto em vez de atravessar.
      for (let k = 0.3; k <= 1.001; k += 0.1) {
        p.copy(alvo).addScaledVector(this.#raio, k);
        if (livre(p) > 0.55) continue;
        cabe = Math.max(0.3, k - 0.1);
        break;
      }
    }
    this.#aperto = aproximar(this.#aperto, cabe, cabe < this.#aperto ? 22 : 2.5, dt);
    p.copy(alvo).addScaledVector(this.#raio, this.#aperto);
    this.#olhar.copy(alvo);
    this.#olhar.y += v.mira;
    const [dx, dz] = [this.#olhar.x - p.x, this.#olhar.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    this.#olhar.x += (dz / d) * v.desvio;
    this.#olhar.z -= (dx / d) * v.desvio;
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: misturar(v.campo + 6, v.campo, limitar(this.#aperto, 0, 1)), rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}
