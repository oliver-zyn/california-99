import type { Vector3 } from 'three';
import { Deslize, limitar } from './contas';

const GRAU = Math.PI / 180;

/** Até onde o jogador gira a câmera, em radianos a partir da vista normal. */
export interface LimitesDoOlhar {
  /** Para cada lado. Abaixo de 90°, apertar direita sempre leva o personagem para a direita da tela. */
  lado: number;
  cima: number;
  baixo: number;
}

/** Fase a pé, com chão embaixo. Em queda e surfe, use menos. */
export const OLHAR_A_PE: LimitesDoOlhar = { lado: 70 * GRAU, cima: 12 * GRAU, baixo: 24 * GRAU };

/** Radianos por pixel do mouse, com a sensibilidade no meio. */
const POR_PIXEL = 0.0022;
/** Radianos por segundo com o analógico no fim do curso. */
const POR_SEGUNDO = 150 * GRAU;
/** O mouse manda poucos avisos por segundo perto de um monitor de 240 Hz: sem isto o giro andaria aos degraus. */
const PRESSA = 45;
/** Segundos parado antes de a câmera voltar. O mouse espera mais: ninguém o "solta" como a um analógico. */
const ESPERA = { mouse: 0.85, alavanca: 0.35 };
const VOLTA = 1.5;
/** O navegador às vezes inventa um salto de centenas de pixels, sozinho no meio de avisos pequenos. */
const ABSURDO = 400;
/** Depois de um aviso assim, um grande é gesto rápido de verdade. */
const EMBALADO = 100;

/**
 * O giro que o jogador dá na câmera, por cima da câmera da fase. O motor junta o mouse e o analógico direito e chama
 * `atualizar` uma vez por quadro desenhado; a fase diz os `limites` ao começar e chama `aplicar` depois de pôr a câmera.
 */
export class Olhar {
  /** Sem limites a fase não usa o olhar: o mouse fica solto e nada gira. */
  limites: LimitesDoOlhar | null = null;
  /** Falso na cinemática: a câmera é da fase, e o que o jogador mexer se perde. */
  solto = true;
  /** De 0 a 1. No meio, um palmo de mouse dá os 70°. */
  sensibilidade = 0.5;
  inverterY = false;
  /** Giro em volta do personagem. Positivo põe a câmera à direita dele. */
  volta = 0;
  /** Positivo olha para cima. */
  altura = 0;

  #alvo = { volta: 0, altura: 0 };
  readonly #indo = { volta: new Deslize(), altura: new Deslize() };
  #pixels = { x: 0, y: 0 };
  #alavanca = { x: 0, y: 0 };
  /** Segundos que faltam para começar a voltar. */
  #espera = 0;
  #voltando = false;
  /** Pixels do último aviso do mouse. */
  #aviso = 0;

  get ativo(): boolean {
    return this.limites !== null;
  }

  /** Pixels que o mouse andou: positivo para a direita e para baixo. */
  mexer(x: number, y: number): void {
    const tamanho = Math.hypot(x, y);
    const salto = tamanho > ABSURDO && this.#aviso < EMBALADO;
    this.#aviso = salto ? 0 : tamanho;
    if (!this.solto || salto) return;
    this.#pixels.x += x;
    this.#pixels.y += y;
  }

  /** Analógico direito já sem zona morta, com `y` positivo para baixo. Vale até a próxima leitura. */
  alavanca(x: number, y: number): void {
    this.#alavanca.x = x;
    this.#alavanca.y = y;
  }

  /** Volta às costas na hora. Em todo corte: ninguém quer começar uma cena olhando para o lado. */
  zerar(): void {
    this.volta = this.altura = this.#alvo.volta = this.#alvo.altura = 0;
    this.#pixels.x = this.#pixels.y = 0;
    this.#espera = 0;
    this.#voltando = false;
  }

  atualizar(dt: number): void {
    const { limites } = this;
    if (!limites || !this.solto) return this.zerar();
    if (dt <= 0) return;
    const alvo = this.#alvo;
    const mouse = this.#pixels;
    const { x, y } = this.#alavanca;
    const usouMouse = mouse.x !== 0 || mouse.y !== 0;
    if (usouMouse || x !== 0 || y !== 0) {
      const forca = 0.25 * 16 ** limitar(this.sensibilidade, 0, 1);
      const deLado = (mouse.x * POR_PIXEL + x * POR_SEGUNDO * dt) * forca;
      const paraBaixo = (mouse.y * POR_PIXEL + y * POR_SEGUNDO * dt) * forca * (this.inverterY ? -1 : 1);
      // Olhar para a direita leva a câmera para a esquerda dele.
      alvo.volta = limitar(alvo.volta - deLado, -limites.lado, limites.lado);
      alvo.altura = limitar(alvo.altura - paraBaixo, -limites.baixo, limites.cima);
      mouse.x = mouse.y = 0;
      this.#espera = usouMouse ? ESPERA.mouse : Math.max(this.#espera, ESPERA.alavanca);
      this.#voltando = false;
    } else if (this.#espera > 0) this.#espera -= dt;
    else {
      for (const eixo of ['volta', 'altura'] as const) {
        if (!this.#voltando) this.#indo[eixo].parar(alvo[eixo]);
        alvo[eixo] = this.#indo[eixo].passo(0, VOLTA, dt);
        if (Math.abs(alvo[eixo]) < 1e-4) alvo[eixo] = 0;
      }
      this.#voltando = true;
    }
    const k = 1 - Math.exp(-PRESSA * dt);
    this.volta += (alvo.volta - this.volta) * k;
    this.altura += (alvo.altura - this.altura) * k;
    if (!alvo.volta && Math.abs(this.volta) < 1e-5) this.volta = 0;
    if (!alvo.altura && Math.abs(this.altura) < 1e-5) this.altura = 0;
  }

  /**
   * Gira a câmera pronta da fase em volta do personagem. `pivo` é o eixo do giro, `mira` é para onde ela olha.
   * Parede, chão e gente são assunto da fase, depois disto. `volta` serve a quem precisa girar menos que o pedido.
   */
  aplicar(olho: Vector3, mira: Vector3, pivo: Vector3, volta = this.volta): void {
    if (volta) {
      const [s, c] = [Math.sin(volta), Math.cos(volta)];
      for (const p of [olho, mira]) {
        const [x, z] = [p.x - pivo.x, p.z - pivo.z];
        p.x = pivo.x + x * c + z * s;
        p.z = pivo.z + z * c - x * s;
      }
    }
    if (!this.altura) return;
    const [x, y, z] = [olho.x - mira.x, olho.y - mira.y, olho.z - mira.z];
    const deitado = Math.hypot(x, z);
    const raio = Math.hypot(deitado, y);
    // Olhar para cima abaixa a câmera. Nunca passa por cima da cabeça nem vira de ponta-cabeça.
    const sobe = limitar(Math.atan2(y, deitado) - this.altura, -1.4, 1.4);
    const k = (raio * Math.cos(sobe)) / Math.max(1e-6, deitado);
    olho.set(mira.x + x * k, mira.y + raio * Math.sin(sobe), mira.z + z * k);
  }
}
