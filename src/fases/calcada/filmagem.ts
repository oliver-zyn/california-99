import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, degrau, limitar } from '../../motor/contas';
import { FIM, MARCOS } from './mapa';

/** Até onde a câmera vai para cada lado: fora das vitrines e dos postes do meio-fio. */
export const LIMITES: readonly [number, number] = [-1.75, 1.7];

/** Segundos de frente antes do corte para as costas, na abertura. */
export const DE_FRENTE = 2.1;
/** Segundos do salto sobre os agentes: o voo, a queda e uns passos com eles atrás. */
export const SALTO = 2.2;
/** Segundos em que a câmera do fim recua até a última pose. */
const FECHO = 2.6;

const da = new Vector3();

/** Os planos das cinemáticas, sempre à frente dele. Quem joga é filmado de trás, por `AtrasDoOmbro`. */
export class Filmagem {
  #x = 0;
  #y = 0;
  #cortou = true;
  /** Para que lado a câmera do salto sai. */
  #lado = 1;
  readonly #olho = new Vector3();
  readonly #olhar = new Vector3();

  /** Corte seco para um plano novo. `x` é onde ele está na calçada. */
  cortar(camera: CameraJogo, x: number): void {
    camera.cortar();
    this.#cortou = true;
    this.#lado = x < -0.4 ? 1 : -1;
  }

  /** De frente, recuando enquanto ele vem correndo. */
  abertura(camera: CameraJogo, visto: Vector3, tempo: number, dt: number): void {
    const t = tempo / DE_FRENTE;
    this.#olho.set(visto.x - 0.55 + t * 0.5, 1.5, visto.z + 2.15 - t * 0.35);
    this.#olhar.set(visto.x + 0.28, 1.28, visto.z);
    this.#mirar(camera, 50, dt);
  }

  /** Do chão, atrás dos agentes: ele vem por cima, contra o azul do lado oposto ao sol, e a câmera foge à frente dele. */
  salto(camera: CameraJogo, visto: Vector3, tempo: number, dt: number): void {
    this.#seguir(visto, dt);
    // Depois que ele cai, ela se levanta: rente ao chão as pernas dele tapariam quem ficou para trás.
    const levanta = degrau(0.9, SALTO, tempo);
    this.#olho.set(
      limitar(this.#x * 0.9 + this.#lado * (0.4 + levanta * 0.35), ...LIMITES),
      0.34 + levanta * 0.95,
      Math.max(MARCOS.agentes + 1.7, visto.z + 1.9 + levanta * 0.7),
    );
    this.#olhar.set(this.#x * 0.92, 1.15 + this.#y * 0.72, visto.z);
    this.#mirar(camera, 64 - levanta * 8, dt);
  }

  /** `pose` são os segundos desde a última estrela, ou menos que zero enquanto ele ainda corre até ela. */
  final(camera: CameraJogo, visto: Vector3, pose: number, dt: number): void {
    this.#seguir(visto, dt);
    const fecho = degrau(0, FECHO, pose);
    // Recua mais devagar do que ele corre: a fileira de preto passa ao lado, e as luzes por cima.
    const perto = limitar((visto.z - FIM + 8) / 9, 0, 1);
    this.#olho.set(1.25 - perto * 0.55, 0.8 + perto * 0.4, visto.z + 5.2 - perto * 2.6);
    this.#olhar.set(this.#x * 0.6 - 0.5 * (1 - perto), this.#y * 0.6 + 1.75 - perto * 0.35, visto.z);
    this.#olho.lerp(da.set(1.2, 0.7, visto.z + 3.35), fecho);
    this.#olhar.lerp(da.set(this.#x * 0.6 - 0.35, this.#y * 0.6 + 1.75, visto.z), fecho);
    this.#mirar(camera, 50 + fecho * 6, dt);
  }

  #seguir(visto: Vector3, dt: number): void {
    this.#x = this.#cortou ? visto.x : aproximar(this.#x, visto.x, 7, dt);
    this.#y = this.#cortou ? visto.y : aproximar(this.#y, visto.y, 8, dt);
    this.#cortou = false;
  }

  #mirar(camera: CameraJogo, campo: number, dt: number): void {
    camera.mirar({ posicao: this.#olho, olhar: this.#olhar, campo, taxa: Infinity }, dt);
  }
}
