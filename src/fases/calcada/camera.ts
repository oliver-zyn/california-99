import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, Deslize, limitar } from '../../motor/contas';
import type { Mundo } from './mundo';

export interface Plano {
  /** Metros atrás do jogador. */
  distancia: number;
  /** Altura da câmera e do ponto para onde ela olha, a partir dos pés. */
  altura: number;
  mira: number;
  /** Quanto o jogador sai do centro para a direita da tela, em metros. */
  desvio: number;
  /** Ângulo em volta do jogador, a partir das costas. */
  volta: number;
  campo: number;
}

export const CORRENDO: Plano = { distancia: 2.25, altura: 1.62, mira: 1.32, desvio: 0.3, volta: 0, campo: 56 };

/** Câmera de perto, atrás de quem corre. Encosta no jogador quando uma parede entraria na frente. */
export class AtrasDoOmbro {
  readonly #plano: Plano = { ...CORRENDO };
  readonly #indo = Object.fromEntries(Object.entries(CORRENDO).map(([k, v]) => [k, new Deslize(v)])) as Record<keyof Plano, Deslize>;
  readonly #rumo = new Deslize();
  readonly #pe = new Vector3();
  readonly #olho = new Vector3();
  readonly #olhar = new Vector3();
  readonly #peito = new Vector3();
  /** Até onde a câmera pode ir em X, quando a rua é estreita. */
  limites: readonly [number, number] | null = null;
  #livre = 1;
  #quina = 0;
  #y = 0;

  get rumo(): number {
    return this.#rumo.valor;
  }

  cortar(rumo: number, alvo: Vector3, plano?: Plano): void {
    this.#rumo.parar(rumo);
    this.#pe.copy(alvo);
    this.#y = alvo.y;
    this.#livre = 1;
    this.#quina = 0;
    if (plano) for (const k of Object.keys(this.#indo) as (keyof Plano)[]) this.#indo[k].parar(plano[k]);
  }

  mirar(camera: CameraJogo, alvo: Vector3, rumo: number, plano: Plano, mundo: Mundo, dt: number, taxa = 4, viradas = 3.4): void {
    const p = this.#plano;
    for (const k of Object.keys(p) as (keyof Plano)[]) p[k] = this.#indo[k].passo(plano[k], taxa, dt);
    this.#rumo.girar(rumo, viradas, dt);
    // De lado a câmera atrasa um pouco: o jogador se mexe na tela, em vez de ficar pregado.
    this.#pe.x = aproximar(this.#pe.x, alvo.x, 9, dt);
    this.#pe.z = aproximar(this.#pe.z, alvo.z, 14, dt);
    this.#y = aproximar(this.#y, alvo.y, alvo.y > this.#y ? 4.5 : 7, dt);

    const a = this.rumo + Math.PI + p.volta;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    // Direita da tela, vista de trás.
    const [dx, dz] = [c * p.desvio, -s * p.desvio];
    const x = this.#pe.x - dx;
    const cabe = this.limites ? limitar(x, ...this.limites) - x : 0;
    this.#peito.set(alvo.x, this.#y + 1.35, alvo.z);
    this.#olho.set(x + s * p.distancia + cabe, this.#y + p.altura, this.#pe.z + c * p.distancia - dz);
    const livre = Math.max(0.3, mundo.alcance(this.#peito, this.#olho, 0.2));
    this.#livre = livre < this.#livre ? aproximar(this.#livre, livre, 11, dt) : aproximar(this.#livre, livre, 3, dt);
    this.#olho.lerpVectors(this.#peito, this.#olho, this.#livre);
    // Desvia na hora em que a quina pede e volta devagar.
    const quina = mundo.desvio(this.#olho);
    const cresce = quina * this.#quina >= 0 && Math.abs(quina) > Math.abs(this.#quina);
    this.#quina = cresce ? quina : aproximar(this.#quina, quina, 3, dt);
    this.#olho.x += this.#quina;
    this.#olhar.set(x + cabe, this.#y + p.mira, this.#pe.z - dz);
    camera.mirar({ posicao: this.#olho, olhar: this.#olhar, campo: p.campo, taxa: Infinity }, dt);
  }
}
