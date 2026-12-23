import './sombra';
import { AmbientLight, type ColorRepresentation, DirectionalLight, Vector3 } from 'three';

/**
 * O Three.js divide a luz por PI. Aqui a força é a que se vê: 1 deixa a superfície de frente
 * para a luz com a cor exata do material.
 */
export const luzAmbiente = (cor: ColorRepresentation, forca: number) => new AmbientLight(cor, forca * Math.PI);

export interface OpcoesDoSol {
  cor?: ColorRepresentation;
  forca?: number;
  /** Do chão para o sol. */
  direcao: Vector3;
  /** Lado, em metros, do quadrado com sombra em volta do foco. 0 desliga a sombra. */
  sombra?: number;
  resolucao?: number;
}

/** Sol com sombra dura que acompanha o jogador. Ponha `sol` e `sol.target` na cena. */
export class Sol extends DirectionalLight {
  readonly direcao: Vector3;
  readonly #lado: number;
  readonly #direita = new Vector3();
  readonly #cima = new Vector3();
  readonly #foco = new Vector3();

  constructor({ cor = '#fff3e0', forca = 1, direcao, sombra = 60, resolucao = 2048 }: OpcoesDoSol) {
    super(cor, forca * Math.PI);
    this.direcao = direcao.clone().normalize();
    this.#lado = sombra;
    this.position.copy(this.direcao);
    if (!sombra) return;
    this.castShadow = true;
    this.shadow.mapSize.set(resolucao, resolucao);
    const c = this.shadow.camera;
    c.left = c.bottom = -sombra / 2;
    c.right = c.top = sombra / 2;
    c.near = 1;
    c.far = sombra * 5;
    this.shadow.bias = -0.0004;
    // Cobre a meia largura da passagem lisa: com menos, o pano e a pele fazem degraus de sombra em si mesmos.
    this.shadow.normalBias = (sombra / resolucao) * 2.5;
    this.apontar(this.direcao);
  }

  /** Muda de onde o sol vem. Chame `seguir` depois. */
  apontar(direcao: Vector3): void {
    this.direcao.copy(direcao).normalize();
    this.#direita.set(0, 1, 0).cross(this.direcao).normalize();
    this.#cima.copy(this.direcao).cross(this.#direita).normalize();
  }

  /** Centra a sombra em `foco`. Anda em saltos de um pixel do mapa, para a borda não tremer. */
  seguir(foco: Vector3): void {
    const pixel = this.#lado / this.shadow.mapSize.x;
    const x = Math.round(foco.dot(this.#direita) / pixel) * pixel;
    const y = Math.round(foco.dot(this.#cima) / pixel) * pixel;
    this.#foco
      .copy(this.direcao)
      .multiplyScalar(foco.dot(this.direcao))
      .addScaledVector(this.#direita, x)
      .addScaledVector(this.#cima, y);
    this.target.position.copy(this.#foco);
    this.position.copy(this.#foco).addScaledVector(this.direcao, this.#lado * 2.5);
    this.target.updateMatrixWorld();
  }
}
