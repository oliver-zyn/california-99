import { Vector3 } from 'three';
import { aproximar, degrau, limitar } from '../../motor/contas';
import type { Sorteio } from '../../motor/sorteio';
import { linhaDaEspuma, naFace } from './onda';

/** Metros por segundo com que a onda quebra ao longo da praia. */
export const VELOCIDADE_DA_ONDA = 10.5;
export const DURACAO = 17.5;
/** Segundos em que dá para armar o salto final. */
export const JANELA_DO_SALTO = 2.6;
const LONGE_DEMAIS = 14.5;
/** Dali para cima a parede já dobra em lábio. */
const MAIS_ALTO = 0.76;
/** Mais no alto que isto a barbatana sairia da espuma já em cima do jogador. */
const BARBATANA_MAIS_ALTA = 0.62;
/** Metros à frente e atrás do jogador em que se encosta em algo. */
export const ALCANCE = 1.3;

/** A cortina de espuma passa isto da linha que engole. */
export const CORTINA = 0.6;

export interface Encontro {
  tipo: 'barbatana' | 'estrela';
  /** Segundo do percurso em que chega até o jogador, se ele estiver em `COMODO`. */
  quando: number;
  f: number;
  feito: boolean;
}

/** Distância da quebra em que o percurso é medido. */
export const COMODO = 10.5;
/**
 * Metros por segundo com que as coisas alcançam o jogador. Elas saem da espuma, atrás dele: é para lá que a câmera
 * olha, então tudo aparece bem antes de chegar.
 */
export const APROXIMACAO = 2.75;

/** Surfe nas costas do tubarão: descer a face dá velocidade, o pé da onda freia, a quebra persegue. */
export class Surfista {
  /** Metros à frente da quebra. */
  d = COMODO;
  /** Altura na face, de 0 (pé) a 1 (crista). */
  f = 0.42;
  vd = 0;
  vf = 0;
  /** Altura do pulo acima da água. */
  h = 0;
  vh = 0;
  tempo = 0;
  /** Susto depois de bater: 1 cai a 0. */
  tonto = 0;
  readonly encontros: Encontro[] = [];
  readonly lugar = new Vector3();
  readonly normal = new Vector3(0, 1, 0);
  aoPular: () => void = () => undefined;
  aoPousar: (forca: number) => void = () => undefined;
  aoEncontrar: (e: Encontro) => void = () => undefined;

  constructor(sorteio: Sorteio) {
    let antes = 0.4;
    const por = (tipo: Encontro['tipo'], quando: number, f: number) => this.encontros.push({ tipo, quando, f, feito: false });
    for (let t = 4.6; t < DURACAO - 3; t += sorteio.entre(1.9, 2.6)) {
      // Cada barbatana mira perto de onde o jogador está: a que passou pediu uma altura, a próxima pede outra.
      const f = limitar(antes + sorteio.entre(-0.28, 0.28), 0.14, BARBATANA_MAIS_ALTA);
      por('barbatana', t, f);
      if (sorteio.chance(0.45)) por('barbatana', t + 0.3, f > 0.4 ? f - 0.3 : Math.min(f + 0.26, BARBATANA_MAIS_ALTA));
      antes = f > 0.4 ? sorteio.entre(0.16, 0.34) : sorteio.entre(0.46, 0.62);
    }
    por('estrela', 6.4, sorteio.entre(0.5, 0.66));
    por('estrela', 11.6, sorteio.entre(0.2, 0.6));
    this.encontros.sort((a, b) => a.quando - b.quando);
    // Estrela em cima de barbatana é castigo, não prêmio.
    for (const e of this.encontros) {
      if (e.tipo !== 'estrela') continue;
      for (const b of this.encontros) {
        if (b.tipo === 'barbatana' && Math.abs(b.quando - e.quando) < 1.1 && Math.abs(b.f - e.f) < 0.3) b.f = e.f > 0.4 ? 0.14 : BARBATANA_MAIS_ALTA;
      }
    }
    this.#medir();
  }

  get voando(): boolean {
    return this.h > 0 || this.vh > 0;
  }

  /** Quantos metros à frente da quebra o encontro está agora. */
  distancia(e: Encontro): number {
    return COMODO - (e.quando - this.tempo) * APROXIMACAO;
  }

  /** Há quantos segundos o encontro saiu da cortina de espuma; negativo enquanto ela o esconde. */
  aVista(e: Encontro): number {
    return (this.distancia(e) - linhaDaEspuma(e.f) - CORTINA) / APROXIMACAO;
  }

  /** 0 longe da quebra, 1 com a espuma nas costas. */
  get perigo(): number {
    return 1 - degrau(0.4, 4.6, this.d - linhaDaEspuma(this.f));
  }

  recomecar(): void {
    this.d = COMODO + 1.5;
    this.f = 0.4;
    this.vd = this.vf = this.h = this.vh = this.tonto = 0;
    // O que já estava em cima do jogador passa.
    for (const e of this.encontros) if (Math.abs(this.distancia(e) - this.d) < 9) e.feito = true;
    this.#medir();
  }

  /** Devolve `true` quando a onda engole o jogador. */
  passo(dt: number, x: number, y: number, pular: boolean): boolean {
    this.tempo += dt;
    this.tonto = Math.max(0, this.tonto - dt * 1.3);
    const comando = 1 - this.tonto * 0.8;

    if (this.voando) {
      this.vh -= 15 * dt;
      this.h += this.vh * dt;
      if (this.h <= 0) {
        this.aoPousar(-this.vh);
        this.h = this.vh = 0;
      }
    } else if (pular && this.tonto < 0.5) {
      this.vh = 6.2;
      this.aoPular();
    }

    const alvoF = y * 0.62 * comando - 0.035;
    this.vf = aproximar(this.vf, this.voando ? this.vf * 0.6 : alvoF, 4.5, dt);
    this.f += this.vf * dt;
    if (this.f > MAIS_ALTO || this.f < 0.02) {
      this.f = limitar(this.f, 0.02, MAIS_ALTO);
      this.vf *= 0.4;
    }
    // A quebra vem em arrancos: às vezes fecha uma seção inteira de uma vez.
    const arranco = 1.1 * Math.max(0, Math.sin(this.tempo * 0.83 + 0.4)) ** 2 + 0.25;
    const noPe = 1.9 * degrau(0.2, 0, this.f);
    const alvoD = x * 3.4 * comando - this.vf * 4.2 - noPe - arranco - this.tonto * 3.4;
    this.vd = aproximar(this.vd, alvoD, 2.1, dt);
    this.d += this.vd * dt;
    if (this.d > LONGE_DEMAIS) {
      this.d = LONGE_DEMAIS;
      this.vd = Math.min(0, this.vd);
    }
    this.#medir();

    for (const e of this.encontros) {
      if (e.feito) continue;
      const falta = this.d - this.distancia(e);
      // A barbatana que já passou mergulha: não pode machucar pelas costas de quem a viu ir embora.
      if (falta < (e.tipo === 'barbatana' ? -0.5 : -3)) {
        e.feito = true;
        continue;
      }
      // Quem surfa colado na espuma também tem um segundo para ver a barbatana antes de ela valer.
      if (e.tipo === 'barbatana' && this.aVista(e) < 1) continue;
      const alcance = e.tipo === 'estrela' ? 0.2 : 0.08;
      const alto = e.tipo === 'estrela' ? 3 : 1;
      if (Math.abs(falta) < ALCANCE && Math.abs(e.f - this.f) < alcance && this.h < alto) {
        e.feito = true;
        if (e.tipo === 'barbatana') {
          this.tonto = 1;
          this.vd -= 2.4;
        }
        this.aoEncontrar(e);
      }
    }
    return this.d < linhaDaEspuma(this.f);
  }

  #medir(): void {
    naFace(this.d, this.f, this.lugar, this.normal);
  }
}
