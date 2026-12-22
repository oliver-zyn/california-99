import { PerspectiveCamera, Vector3 } from 'three';
import { aproximar, limitar } from './contas';
import { ruido } from './sorteio';

const QUEDA_DO_TREMOR = 1.5;

/**
 * Câmera do jogo. A fase diz onde ela deveria estar com `mirar` a cada desenho; a câmera
 * persegue com atraso, soma tremor e empurrão de lente e nunca devolve isso para a fase.
 */
export class CameraJogo {
  readonly three: PerspectiveCamera;
  /** De 0 (sem tremor) a 1. */
  intensidade = 1;

  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();
  #rolagem = 0;
  #campo = 60;
  #cortar = true;
  #trauma = 0;
  #empurrao = 0;
  #tempo = 0;

  constructor(longe = 6000) {
    this.three = new PerspectiveCamera(60, 16 / 9, 0.1, longe);
  }

  /** O próximo `mirar` vai direto para o lugar, sem deslizar. Use em corte de cena e depois de voltar. */
  cortar(): void {
    this.#cortar = true;
  }

  /** Tremor de 0 a 1: 0,2 pouso, 0,5 batida, 0,8 explosão. Soma e cai sozinho. */
  tremer(quanto: number): void {
    this.#trauma = Math.min(1, this.#trauma + quanto);
  }

  /** Abre a lente por um instante, em graus. */
  empurrar(graus: number): void {
    this.#empurrao = Math.min(14, this.#empurrao + graus);
  }

  /**
   * `taxa` é a pressa em chegar: 4 é solta, 12 é firme, Infinity gruda.
   * `rolagem` em radianos, `campo` em graus na vertical.
   */
  mirar(
    alvo: { posicao: Vector3; olhar: Vector3; campo?: number; rolagem?: number; taxa?: number; taxaOlhar?: number },
    dt: number,
  ): void {
    const { posicao, olhar, campo = 60, rolagem = 0, taxa = 8, taxaOlhar = taxa * 1.6 } = alvo;
    if (this.#cortar || taxa === Infinity) {
      this.#posicao.copy(posicao);
      this.#olhar.copy(olhar);
      this.#campo = campo;
      this.#rolagem = rolagem;
      this.#cortar = false;
    } else {
      this.#posicao.lerp(posicao, 1 - Math.exp(-taxa * dt));
      this.#olhar.lerp(olhar, 1 - Math.exp(-taxaOlhar * dt));
      this.#campo = aproximar(this.#campo, campo, 4, dt);
      this.#rolagem = aproximar(this.#rolagem, rolagem, 6, dt);
    }
    this.#tempo += dt;
    this.#trauma = Math.max(0, this.#trauma - QUEDA_DO_TREMOR * dt);
    this.#empurrao *= Math.exp(-dt / 0.22);

    const tremor = this.#trauma ** 2 * this.intensidade;
    const t = this.#tempo * 24;
    const c = this.three;
    c.position.copy(this.#posicao);
    c.up.set(0, 1, 0);
    c.lookAt(this.#olhar);
    c.rotateZ(this.#rolagem + 0.07 * tremor * ruido(t, 7.3));
    c.translateX(0.45 * tremor * ruido(t, 1.7));
    c.translateY(0.45 * tremor * ruido(t, 4.1));
    const total = limitar(this.#campo + this.#empurrao * this.intensidade, 15, 110);
    if (Math.abs(total - c.fov) > 0.01) {
      c.fov = total;
      c.updateProjectionMatrix();
    }
  }

  /** Posição sem o tremor, para a fase corrigir a altura contra o chão. */
  get posicao(): Vector3 {
    return this.#posicao;
  }
}
