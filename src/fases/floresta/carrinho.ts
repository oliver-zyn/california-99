import { Mola, aproximar, limitar } from '../../motor/contas';
import { type PontoDoTrilho, type Ramo, type Trilho, VAO } from './trilho';

const GRAVIDADE = 13;
/** Tombo, em radianos, em que as rodas largam o trilho de vez. */
const LIMITE = 0.5;
export const CAIXA = { largura: 1.12, comprimento: 2.3, altura: 1.05, piso: 0.42, bitola: 0.92, abre: 0.13 };
/** Altura livre embaixo da viga: agachado passa, em pé não. */
export const VIGA = 1.72;
const ALCANCE_DO_AVISO = 34;

export interface ComandosDoCarrinho {
  x: number;
  y: number;
  pular: boolean;
  abaixar: boolean;
}

export type Batida = 'viga' | 'pedra' | 'tombou' | 'vao';

/**
 * O carrinho anda sobre a linha: posição é um número só (`s`), então nunca treme nem sai do lugar.
 * O resto é relativo ao trilho: `altura` do salto e `tombo` para o lado.
 */
export class Carrinho {
  s = 0;
  ramo: Ramo = 1;
  velocidade = 0;
  altura = 0;
  subindo = 0;
  /** Quanto está tombado, em radianos: positivo para a direita. */
  tombo = 0;
  /** Quanto o corpo está agachado, de 0 a 1. */
  abaixado = 0;
  /** Para onde o corpo pende, de -1 (esquerda) a 1. */
  pende = 0;
  readonly balanco = new Mola(170, 15);
  ponto: PontoDoTrilho;
  aoBater: (batida: Batida) => void = () => undefined;
  aoPousar: (forca: number) => void = () => undefined;
  aoSaltar: (hop: boolean) => void = () => undefined;
  #tomba = 0;
  #perigo = 0;
  #sobra = 0;
  #escolheu = false;

  constructor(readonly trilho: Trilho) {
    this.ponto = trilho.em(0, 1);
  }

  por(s: number, velocidade: number): void {
    this.s = s;
    this.velocidade = velocidade;
    this.altura = this.subindo = this.tombo = this.#tomba = this.pende = 0;
    this.balanco.parar();
    this.#perigo = this.trilho.perigos.findIndex(p => p.s > s);
    if (this.#perigo < 0) this.#perigo = this.trilho.perigos.length;
    this.#escolheu = s >= this.trilho.bifurca;
    this.trilho.em(s, this.ramo, this.ponto);
  }

  /** O próximo perigo e quantos metros faltam. O vão também conta. */
  get proximo(): { tipo: 'viga' | 'pedra' | 'vao'; falta: number } | null {
    const p = this.trilho.perigos[this.#perigo];
    const falta = p ? p.s - this.s : Infinity;
    const doVao = this.trilho.vao - this.s;
    if (doVao > 0 && doVao < falta) return doVao < ALCANCE_DO_AVISO ? { tipo: 'vao', falta: doVao } : null;
    return p && falta < ALCANCE_DO_AVISO ? { tipo: p.tipo, falta } : null;
  }

  /** De 0 a 1: quão perto está de tombar. */
  get risco(): number {
    return limitar(Math.abs(this.tombo) / LIMITE, 0, 1);
  }

  passo(dt: number, c: ComandosDoCarrinho): void {
    const { trilho, ponto } = this;
    const naBase = this.altura <= 0;
    const alvo = 16.5 - Math.sin(ponto.subida) * 26 + (c.y > 0 ? c.y * 1.5 : c.y * 4);
    this.velocidade = aproximar(this.velocidade, limitar(alvo, 9, 22), naBase ? 0.7 : 0.1, dt);
    // Quem freia demais não chega ao outro lado do vão.
    if (this.s > trilho.vao - 40 && this.s < trilho.vao) this.velocidade = aproximar(this.velocidade, 19.5, 2.2, dt);
    const antes = this.s;
    this.s += this.velocidade * dt;
    if (!this.#escolheu && this.s > trilho.bifurca) {
      this.#escolheu = true;
      if (Math.abs(c.x) > 0.25) this.ramo = c.x > 0 ? 1 : -1;
      else this.ramo = this.pende < 0 ? -1 : 1;
    }
    trilho.em(this.s, this.ramo, ponto);

    this.abaixado = aproximar(this.abaixado, c.abaixar ? 1 : 0, 13, dt);
    this.pende = aproximar(this.pende, c.x, 9, dt);

    // Para cima e para baixo, medido do trilho: numa crista rápida ele se solta sozinho.
    const v = this.velocidade;
    const solta = v * v * ponto.crista - GRAVIDADE;
    const pulou = c.pular && naBase && !trilho.noVao(this.s);
    if (pulou) {
      this.subindo = 5.1;
      this.aoSaltar(true);
    }
    const semChao = trilho.noVao(this.s);
    if (!naBase || pulou || semChao || solta > 0.5) {
      if (naBase && semChao && !trilho.noVao(antes) && !pulou) {
        // A rampa joga o carrinho para o alto.
        this.subindo = Math.max(this.subindo, 3.4);
        this.aoSaltar(false);
      }
      this.subindo += solta * dt;
      this.altura += this.subindo * dt;
      if (this.altura <= 0 && !semChao) {
        const forca = limitar(-this.subindo / 7, 0, 1);
        this.altura = this.subindo = 0;
        this.balanco.velocidade -= 1.5 + forca * 3.2;
        this.aoPousar(forca);
      } else if (semChao && this.altura < -1.2) return this.aoBater('vao');
    }
    this.balanco.passo(0, dt);

    // Para os lados: a curva empurra para fora e o corpo do jogador segura.
    const forca = v * v * ponto.curva * 0.5;
    const segura = this.pende * 3.3;
    const noChao = this.altura <= 0 ? 1 : 0.15;
    this.#tomba += ((forca + segura) * 1.15 * noChao - this.tombo * 8.6 - this.#tomba * 3.4) * dt;
    this.tombo += this.#tomba * dt;
    if (Math.abs(this.tombo) > LIMITE) return this.aoBater('tombou');

    const p = trilho.perigos[this.#perigo];
    if (!p || this.s < p.s) return;
    this.#perigo++;
    const [vale, passou] = [this.#valeNoRamo(p.s), p.tipo === 'viga' ? this.abaixado > 0.5 : this.altura > 0.32];
    if (vale && !passou) this.aoBater(p.tipo);
    else if (vale) this.#sobra++;
  }

  /** O perigo dentro da bifurcação fica só no ramo da estrela. */
  #valeNoRamo(s: number): boolean {
    return s < this.trilho.bifurca || s > this.trilho.junta || this.ramo === this.trilho.ramoDaEstrela;
  }

  /** Perigos vencidos desde a última chamada. */
  colher(): number {
    const n = this.#sobra;
    this.#sobra = 0;
    return n;
  }

  /** Último lugar seguro para recomeçar antes de `s`: fora do vão e longe do próximo perigo. */
  volta(): number {
    const { vao, perigos } = this.trilho;
    const depois = vao + VAO.comprimento + 2;
    if (this.s > vao - 26 && this.s < depois + 12) return vao - 42;
    const s = this.s - 26;
    const recuo = perigos.some(p => p.s > s && p.s < s + 14) ? s - 14 : s;
    return this.s > depois ? Math.max(depois, recuo) : Math.max(4, recuo);
  }
}
