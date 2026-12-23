import { Vector3 } from 'three';
import { aproximar, limitar } from '../../motor/contas';
import type { Sorteio } from '../../motor/sorteio';
import type { Mapa } from './mapa';

/** Altura em que o tronco acaba e a copa se abre. */
export const TOPO = 26;
/** Onde o salto da roda de lenhadores o deixa no tronco. */
export const AGARRA = 4.6;
/** Onde o jogador recebe o comando, acima do mato e dos lenhadores. Dali não se desce mais. */
export const COMECO = 7.8;
export const VOLTA = 1.25;
/** Aceleração do galho que despenca. */
export const QUEDA_LIVRE = 13;
/** Do eixo do corpo à casca. */
const FOLGA = 0.4;
const SUBIDA = 1.9;

export interface Toco {
  h: number;
  /** Ângulo no tronco: 0 é a face de quem chega, positivo vai para a direita da tela. */
  a: number;
  comprimento: number;
}

export interface Queda {
  h: number;
  a: number;
  velocidade: number;
  /** Segundos de estalo antes de cair. */
  aviso: number;
  passou: boolean;
  /** Para que lado ele tomba. */
  lado: 1 | -1;
}

/** Raio do tronco da árvore que se escala, a `h` metros do chão. O desenho usa a mesma conta. */
export const raioDaGigante = (h: number) => {
  const y = Math.max(0, h);
  return 0.035 + 1.6 * Math.max(0, 1 - y / 27.8) ** 1.25 + 0.8 * Math.exp(-y / 4) + 0.75 * Math.exp(-y / 0.9);
};

/** Subida no tronco: mãos e pés na casca, saltos para cima, tocos no caminho e galhos que caem. */
export class Escalada {
  h = 0;
  a = 0;
  /** Velocidade para cima neste passo, para acertar a animação. */
  ritmo = 0;
  saltando = 0;
  escorregando = 0;
  protegido = 0;
  /** Já é o jogador que sobe. */
  acima = false;
  readonly tocos: Toco[] = [];
  readonly quedas: Queda[] = [];
  aoSaltar: () => void = () => undefined;
  aoAvisar: (queda: Queda) => void = () => undefined;
  aoSoltar: (queda: Queda) => void = () => undefined;
  aoAcertar: () => void = () => undefined;
  #espera = 0;
  #cairam = 0;
  #proxima = 1.2;

  constructor(
    private readonly mapa: Mapa,
    private readonly sorteio: Sorteio,
  ) {
    let lado = sorteio.chance(0.5) ? 1 : -1;
    for (const h of [11, 15.5, 20]) {
      this.tocos.push({ h: h + sorteio.entre(-0.5, 0.5), a: lado * sorteio.entre(0.1, 0.4), comprimento: sorteio.entre(0.42, 0.7) });
      lado = -lado;
    }
  }

  agarrar(posicao: Vector3): void {
    const { gigante } = this.mapa;
    this.a = limitar(Math.atan2(gigante.x - posicao.x, gigante.z - posicao.z), -VOLTA, VOLTA);
    this.h = AGARRA;
    this.saltando = 0;
  }

  /** Acabou a cena do salto: daqui em diante há tocos e galhos. */
  assumir(): void {
    this.acima = true;
    this.h = Math.max(this.h, COMECO);
  }

  /** Lugar do corpo colado na casca. */
  ponto(saida: Vector3, h = this.h, a = this.a): Vector3 {
    const { gigante } = this.mapa;
    const r = raioDaGigante(h) + FOLGA;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    return saida.set(gigante.x - Math.sin(a) * r, chao + h, gigante.z - Math.cos(a) * r);
  }

  passo(dt: number, c: { x: number; y: number; pular: boolean }): void {
    this.protegido = Math.max(0, this.protegido - dt);
    this.#espera = Math.max(0, this.#espera - dt);
    const raio = raioDaGigante(this.h) + FOLGA;
    const antes = this.h;
    if (this.escorregando > 0) {
      this.escorregando -= dt;
      this.h = Math.max(0.5, this.h - 3.4 * dt);
    } else if (this.saltando > 0) {
      this.saltando -= dt;
      this.h += 4.4 * dt;
    } else {
      this.h += (c.y >= 0 ? c.y * SUBIDA : c.y * 1.1) * dt;
      if (c.pular && this.#espera <= 0) {
        this.saltando = 0.45;
        this.#espera = 0.95;
        this.aoSaltar();
      }
    }
    this.h = Math.max(this.acima ? COMECO : 0.4, this.h);
    this.a = limitar(this.a + (c.x * 1.7 * dt) / raio, -VOLTA, VOLTA);

    for (const t of this.tocos) {
      const lado = (this.a - t.a) * raio;
      if (Math.abs(lado) > 0.62) continue;
      // A cabeça bate no toco por baixo; por cima, ele serve de apoio.
      if (antes + 1.75 <= t.h && this.h + 1.75 > t.h) {
        this.h = t.h - 1.75;
        this.saltando = 0;
      } else if (antes >= t.h && this.h < t.h) {
        this.h = t.h;
        this.escorregando = 0;
      } else if (this.h < t.h && this.h + 1.75 > t.h) this.a = t.a + (Math.sign(lado || 1) * 0.62) / raio;
    }
    if (this.acima) this.#derrubarGalhos(dt, raio);
    this.ritmo = aproximar(this.ritmo, (this.h - antes) / dt, 12, dt);
  }

  #derrubarGalhos(dt: number, raio: number): void {
    this.#proxima -= dt;
    if (this.#proxima <= 0 && this.h > 8.5 && this.h < TOPO - 6) {
      this.#proxima = this.sorteio.entre(2.3, 3.2);
      // Nunca na beirada: entre um toco e a beirada não haveria para onde fugir.
      const meio = Math.max(0, Math.min(0.6, VOLTA - 0.8 / raio));
      // Com um toco logo acima, cai do lado dele: o outro lado fica sempre livre.
      const toco = this.tocos.find(t => t.h > this.h - 1 && t.h < this.h + 5);
      const perto = toco ? toco.a : this.a + this.sorteio.entre(-0.2, 0.2);
      const queda: Queda = { h: this.h + 9, a: limitar(perto, -meio, meio), velocidade: 0, aviso: 0.85, passou: false, lado: this.#cairam++ % 2 ? 1 : -1 };
      this.quedas.push(queda);
      this.aoAvisar(queda);
    }
    for (const q of this.quedas) {
      if (q.aviso > 0) {
        q.aviso -= dt;
        if (q.aviso <= 0) this.aoSoltar(q);
        continue;
      }
      q.velocidade += QUEDA_LIVRE * dt;
      q.h -= q.velocidade * dt;
      if (q.passou || q.h > this.h + 1.8) continue;
      q.passou = true;
      if (Math.abs(q.a - this.a) * raio < 0.66 && this.protegido <= 0) {
        this.escorregando = 0.75;
        this.saltando = 0;
        this.protegido = 2;
        this.aoAcertar();
      }
    }
    while (this.quedas[0] && this.quedas[0].h < -3) this.quedas.shift();
  }
}
