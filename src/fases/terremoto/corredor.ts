import { aproximar, limitar } from '../../motor/contas';
import type { Caixa } from './roteiro';
import { DISPARADA } from './roteiro';
import { CALCADA, dente, escalaDaCurva, MARGEM, MEIO_FIO, naEsquina, PAREDE, TRECHOS } from './trajeto';

export interface Buraco {
  s: number;
  /** Metade da largura aberta. */
  meia: number;
  /** Muda o serrilhado da beira. */
  fase: number;
}

/** Onde pisa um poste, uma lixeira, uma placa. */
export interface Pe {
  s: number;
  u: number;
  raio: number;
  alto: number;
}

export interface Terreno {
  caixas: readonly Caixa[];
  buracos: readonly Buraco[];
  postes?: readonly Pe[];
}

export interface Ordens {
  /** 1 é direita. */
  x: number;
  /** 1 apressa, -1 segura o passo. */
  y: number;
  pular: boolean;
  segurandoPulo: boolean;
  rolar: boolean;
  disparar: boolean;
}

const RAIO = 0.34;
/** Metros antes de um poste em que ele já desvia, a que velocidade, e meia largura das pernas. */
const DESVIA = 2.6;
const DE_LADO = 3.4;
/** Metros depois do poste em que o caminho ainda precisa estar livre. */
const DEPOIS = 1;
const PERNAS = 0.36;
const EM_PE = 1.74;
const ENROLADO = 0.85;
const GRAVIDADE = 17;
export const PULO = 7.25;
export const TROTE = 7.3;
/** Segundos rolando no chão. */
export const ROLA = 0.72;
/** Diferença de altura que ele vence sem bater. */
const DEGRAU = 0.32;

/** Altura do piso, sem contar os buracos: a calçada faz a volta na quina dos cruzamentos. */
export function piso(s: number, u: number): number {
  const lado = Math.abs(u);
  if (lado < MEIO_FIO) return 0;
  for (const t of TRECHOS) {
    for (const c of t.rua.cruzamentos) {
      const d = PAREDE - Math.abs(t.de + c - s);
      if (d > 0) return Math.hypot(d, PAREDE - lado) < PAREDE - MEIO_FIO ? CALCADA : 0;
    }
  }
  return CALCADA;
}

/** Quanto falta de `s` até o meio da racha, na altura de `u`. */
const doMeio = (b: Buraco, s: number, u: number) => s - b.s - dente(u, b.fase);

/** Quanto tempo ele aceita ficar preso num vão antes de subir por cima. */
const ENTALADO = 0.8;

/** Quem corre: nunca para sozinho, desvia para os lados, pula e rola. */
export class Corredor {
  s = 0;
  u = 0;
  y = 0;
  vy = 0;
  /** Para a frente e para a direita, em m/s. */
  v = 0;
  vu = 0;
  noAr = false;
  /** Segundos desde que começou a rolar, ou -1. */
  rolando = -1;
  /** Segundos desde o último tropeço. */
  tropeco = 9;
  protegido = 0;
  /** Buraco em que caiu, ou null. */
  caiu: Buraco | null = null;
  /** Desligado, só corre reto para o meio da rua. */
  solto = true;

  aoTrombar: (caixa: Caixa) => void = () => undefined;
  aoCair: (buraco: Buraco) => void = () => undefined;
  aoPular: () => void = () => undefined;
  aoPousar: (impacto: number) => void = () => undefined;
  aoRolar: () => void = () => undefined;
  /** Até onde se vai para um lado (1 é a direita) na altura de `s`. */
  beirada: (s: number, lado: number) => number = () => MARGEM;

  #querPular = 0;
  /** Lado por onde contorna os postes: 1 é a direita, 0 com o caminho livre. */
  #porOnde = 0;
  /** Segundos empurrando uma coisa baixa sem sair do lugar. */
  #entalado = 0;
  #desdeOChao = 0;

  por(s: number, u: number, v = TROTE): void {
    Object.assign(this, { s, u, v, y: piso(s, u), vy: 0, vu: 0, noAr: false, rolando: -1, tropeco: 9, caiu: null });
    this.#querPular = 0;
  }

  saltar(vy = PULO): void {
    this.vy = vy;
    this.noAr = true;
    this.rolando = -1;
    this.#querPular = 0;
    this.#desdeOChao = 9;
    this.aoPular();
  }

  /** Poste e lixeira não derrubam: ele passa ao lado, sem perder velocidade. */
  #contornar({ postes = [], caixas }: Terreno, dt: number): void {
    const noCaminho = postes.filter(p => p.s - this.s > -0.5 && p.s - this.s < DESVIA && this.y <= p.alto + 0.1 && Math.abs(this.u - p.u) < p.raio + PERNAS);
    if (!noCaminho.length) return void (this.#porOnde = 0);
    // Um lado só para todos: entre um poste e a lixeira colada nele não se passa.
    const perto = noCaminho.reduce((a, b) => (b.s < a.s ? b : a));
    const ate = Math.max(...noCaminho.map(p => p.s)) + DEPOIS;
    const carros = caixas.filter(c => Math.abs(c.s - this.s) < c.hs + c.hu + DESVIA + DEPOIS + 1);
    const cabe = (u: number, de: number) => {
      for (let s = de; s < ate; s += 0.4) if (!this.#livre(s, u, carros)) return false;
      return this.#livre(ate, u, carros);
    };
    /** Quanto anda já para aquele lado, e quanto falta ao lado do poste para a folga inteira: um carro ou a beirada estreitam a passagem. */
    const olhar = (lado: number) => {
      const quer = Math.max(...noCaminho.map(p => (p.u - this.u) * lado + p.raio + PERNAS));
      let folga = quer;
      while (folga > quer - 1.6 && !cabe(this.u + lado * folga, perto.s - 0.3)) folga -= 0.04;
      let anda = folga;
      while (anda > 0 && !cabe(this.u + lado * anda, this.s)) anda -= 0.04;
      return { lado, anda: Math.max(0, anda), falta: quer - folga };
    };
    const daqui = this.u < perto.u ? -1 : 1;
    // Correndo e já ao lado da peça, não troca mais: seria passar por dentro dela.
    const colado = perto.s - this.s < 0.45 && this.v > 4;
    const lado = colado ? daqui : this.#porOnde || daqui;
    const [este, outro] = [olhar(lado), olhar(-lado)];
    const melhor = !colado && outro.falta < este.falta - 0.1 ? outro : este;
    this.#porOnde = melhor.lado;
    if (this.vu * melhor.lado < 0) this.vu = 0;
    this.u += melhor.lado * Math.min(melhor.anda, Math.max(0, DE_LADO - Math.abs(this.vu)) * dt);
  }

  /** Se ali nada o empurraria de volta: nem a beirada nem um carro. */
  #livre(s: number, u: number, caixas: readonly Caixa[]): boolean {
    if (Math.abs(u) > this.beirada(s, Math.sign(u))) return false;
    return !caixas.some(c => {
      if (this.y >= c.y1 - DEGRAU || c.y0 > EM_PE) return false;
      const [ds, du, sen, cos] = [s - c.s, u - c.u, Math.sin(c.giro), Math.cos(c.giro)];
      return Math.abs(ds * cos + du * sen) < c.hs + RAIO + 0.01 && Math.abs(du * cos - ds * sen) < c.hu + RAIO + 0.01;
    });
  }

  passo(dt: number, o: Ordens, terreno: Terreno): void {
    this.protegido = Math.max(0, this.protegido - dt);
    this.tropeco += dt;
    this.#querPular = o.pular ? 0.13 : this.#querPular - dt;
    this.#desdeOChao = this.noAr ? this.#desdeOChao + dt : 0;
    this.#entalado = Math.max(0, this.#entalado - dt * 0.5);

    const tonto = this.tropeco < 0.55;
    const querida = o.disparar ? DISPARADA : TROTE + (o.y > 0 ? o.y * 1.1 : o.y * 1.9);
    if (tonto) this.v = aproximar(this.v, 2.2, 4, dt);
    else this.v = aproximar(this.v, querida, this.noAr ? 0.6 : 3.2, dt);
    const lado = this.solto ? o.x * (this.noAr ? 5.2 : 6.2) * (tonto ? 0.6 : 1) : limitar(-this.u * 1.4, -3, 3);
    this.vu = aproximar(this.vu, lado, this.noAr ? 5 : 12, dt);

    if (this.rolando >= 0 && (this.rolando += dt) > ROLA) this.rolando = -1;
    if (o.rolar && !this.noAr && this.rolando < 0 && !tonto) {
      this.rolando = 0;
      this.v = Math.max(this.v, TROTE + 0.8);
      this.aoRolar();
    }
    if (this.#querPular > 0 && this.#desdeOChao < 0.1 && !tonto && !this.caiu) this.saltar();
    // Soltar cedo dá um pulo baixo.
    if (this.noAr && this.vy > 2.6 && !o.segurandoPulo && this.#desdeOChao > 9.12) this.vy = aproximar(this.vy, 2.6, 9, dt);

    this.s += (this.v * dt) / escalaDaCurva(this.s, this.u);
    this.u += this.vu * dt;
    const naQuina = MEIO_FIO - 0.4;
    if (naEsquina(this.s, 2) && Math.abs(this.u) > naQuina) this.u = aproximar(this.u, Math.sign(this.u) * naQuina, 14, dt);
    const beira = this.beirada(this.s, Math.sign(this.u));
    this.u = limitar(this.u, -beira, beira);

    if (!this.caiu) this.#contornar(terreno, dt);
    const apoio = this.#encostar(terreno.caixas, dt);
    this.#cair(dt, apoio, terreno.buracos);
  }

  /** Empurra para fora das caixas e devolve a altura em que os pés podem ficar. */
  #encostar(caixas: readonly Caixa[], dt: number): number {
    const chao = piso(this.s, this.u);
    let apoio = chao;
    if (this.caiu) return -Infinity;
    const corpo = this.rolando >= 0 ? ENROLADO : EM_PE;
    for (const c of caixas) {
      const [ds, du] = [this.s - c.s, this.u - c.u];
      if (Math.abs(ds) > c.hs + c.hu + 1 || Math.abs(du) > c.hs + c.hu + 1) continue;
      const [sen, cos] = [Math.sin(c.giro), Math.cos(c.giro)];
      const a = ds * cos + du * sen;
      const b = du * cos - ds * sen;
      const [fa, fb] = [c.hs + RAIO - Math.abs(a), c.hu + RAIO - Math.abs(b)];
      if (fa <= 0 || fb <= 0) continue;
      if (this.y >= c.y1 - DEGRAU) {
        if (fa > RAIO * 0.6 && fb > RAIO * 0.6) apoio = Math.max(apoio, c.y1);
        continue;
      }
      // A viga atravessa rua e calçada: o vão se mede do piso onde ele está.
      if (this.y - chao + corpo <= c.y0) continue;
      // Sai pelo lado mais perto.
      const porA = fa < fb;
      const ns = porA ? Math.sign(a) * cos : -Math.sign(b) * sen;
      const nu = porA ? Math.sign(a) * sen : Math.sign(b) * cos;
      const quanto = porA ? fa : fb;
      this.s += ns * quanto;
      this.u += nu * quanto;
      if (c.suave) {
        this.vu += nu * 2.4;
        continue;
      }
      if (!this.solto && !porA) {
        // Levado para o meio da rua com um carro ao lado, segue rente a ele.
        this.vu = 0;
        continue;
      }
      const contra = -ns * this.v;
      if (contra > 3.6 && this.protegido <= 0 && !c.raspa) {
        this.v = -2.4;
        this.vy = Math.min(this.vy, 1);
        this.tropeco = 0;
        this.protegido = 1.5;
        this.rolando = -1;
        this.aoTrombar(c);
      } else if (contra > 0) {
        this.v = Math.min(this.v, c.raspa ? 5 : 2.5);
        if (!this.noAr && c.y0 <= 0 && c.y1 < 1.3 && (this.#entalado += dt * 1.5) > ENTALADO) {
          // Entre um carro e um bloco não há lado para onde escorregar: ele sobe.
          this.#entalado = 0;
          this.saltar();
          this.#desdeOChao = 1;
        }
        // Encostado de frente, escorrega para o lado mais curto. O que fecha a rua inteira não tem lado.
        const lateral = c.hs * Math.abs(sen) + c.hu * Math.abs(cos);
        const sair = lateral > MARGEM ? 0 : c.u + lateral > MARGEM - 0.8 ? -1 : c.u - lateral < -MARGEM + 0.8 ? 1 : Math.sign(du) || 1;
        // Raspando, sai para onde o jogador já vai: contra o comando ele ficaria grudado na lataria.
        if (c.raspa) this.vu = (Math.abs(this.vu) > 1.5 ? Math.sign(this.vu) : sair) * 7;
        else this.u += sair * 3.4 * dt;
      }
    }
    return apoio;
  }

  #cair(dt: number, apoio: number, buracos: readonly Buraco[]): void {
    const buraco = buracos.find(b => Math.abs(doMeio(b, this.s, this.u)) < b.meia - 0.12);
    if (this.caiu) {
      this.vy -= GRAVIDADE * dt;
      this.y += this.vy * dt;
      const [meio, folga] = [this.caiu.s + dente(this.u, this.caiu.fase), Math.max(0, this.caiu.meia - 0.3)];
      this.s = limitar(this.s, meio - folga, meio + folga);
      this.v *= Math.exp(-3 * dt);
      return;
    }
    if (buraco && apoio < 0.5 && this.y < 0.12 && this.#desdeOChao > 0.02) {
      this.caiu = buraco;
      this.noAr = true;
      this.vy = Math.min(this.vy, -1.5);
      this.aoCair(buraco);
      return;
    }
    if (buraco && apoio < 0.5) apoio = -1;
    if (this.noAr) {
      this.vy -= GRAVIDADE * dt;
      this.y += this.vy * dt;
      if (this.y > apoio || this.vy > 0) return;
      const impacto = -this.vy;
      this.y = apoio;
      this.vy = 0;
      this.noAr = false;
      this.aoPousar(impacto);
    } else if (this.y > apoio + DEGRAU) {
      // Acabou o teto do carro ou o asfalto.
      this.noAr = true;
      this.vy = 0;
    } else this.y = aproximar(this.y, apoio, 22, dt);
  }
}
