import { Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import { type Batida, CORPO, type Mundo } from './mundo';

export const RAIO = 0.34;
export const CORRER = 6.6;
const DISPARAR = 8.9;
const PULO = 6.5;
const SUBINDO = 11;
const SOLTOU = 21;
const CAINDO = 20;
/** Ainda pula logo depois de sair da beirada, e guarda o botão apertado logo antes de pousar. */
const TOLERANCIA = 0.11;
const GUARDA = 0.13;
const FOLEGO = 3.2;
export const EMPURRAO = 0.42;
const DESCANSO_DO_EMPURRAO = 0.95;

export type Estado = 'livre' | 'tropeco' | 'preso' | 'caido' | 'levantando';

export interface Ordem {
  x: number;
  y: number;
  /** Apertou neste passo. */
  pular: boolean;
  /** Continua segurando. */
  segurandoPulo: boolean;
  empurrar: boolean;
  disparar: boolean;
}

export const PARADO: Ordem = { x: 0, y: 0, pular: false, segurandoPulo: false, empurrar: false, disparar: false };

/** Quem corre a pé: anda para onde o jogador manda, pula mais alto se segurar, tropeça e se levanta. */
export class Corredor {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3();
  /** Para onde o corpo olha, em radianos: 0 é +Z. */
  rumo = 0;
  estado: Estado = 'livre';
  noAr = false;
  tempoNoAr = 0;
  /** De 0 a 1: quanto ainda dá para disparar. */
  folego = 1;
  /** Segundos que restam do empurrão de ombro. */
  empurrando = 0;
  /** Segundos em que nada derruba de novo. */
  protegido = 0;
  /** Acima de 1, passos mais curtos e mais rápidos na mesma velocidade. */
  cadencia = 1;

  aoBater: (batida: Batida, forca: number) => void = () => undefined;
  aoPousar: (impacto: number) => void = () => undefined;
  aoPular: () => void = () => undefined;
  aoEmpurrar: () => void = () => undefined;
  /** Cada vez que um pé toca o chão, para o som. */
  aoPisar: (rapidez: number) => void = () => undefined;

  #tempo = 0;
  #fora = 0;
  #guardado = 0;
  #descanso = 0;
  #cansado = false;
  #passada = 0;
  #subindo = false;
  #inclinado = 0;
  #tocando = '';

  constructor(private readonly mundo: Mundo) {}

  get rapidez(): number {
    return Math.hypot(this.velocidade.x, this.velocidade.z);
  }

  get mandando(): boolean {
    return this.estado === 'livre';
  }

  por(x: number, y: number, z: number, rumo: number): void {
    this.posicao.set(x, y, z);
    this.velocidade.set(0, 0, 0);
    this.rumo = rumo;
    this.estado = 'livre';
    this.noAr = this.#subindo = false;
    this.tempoNoAr = this.empurrando = this.#guardado = this.#tempo = this.#inclinado = 0;
  }

  tropecar(): void {
    if (this.estado === 'caido' || this.estado === 'levantando') return;
    this.estado = 'tropeco';
    this.#tempo = 0;
    this.empurrando = 0;
    this.velocidade.x *= 0.45;
    this.velocidade.z *= 0.45;
  }

  /** Vai ao chão. `x` e `z` são para onde o corpo é jogado, em m/s. */
  cair(x: number, z: number, y = 3): void {
    this.estado = 'caido';
    this.#tempo = 0;
    this.empurrando = 0;
    this.velocidade.set(x, y, z);
    this.noAr = true;
  }

  prender(): void {
    this.estado = 'preso';
    this.#tempo = 0;
    this.velocidade.set(0, Math.min(this.velocidade.y, 0), 0);
  }

  soltar(): void {
    if (this.estado === 'preso') this.estado = 'livre';
    this.protegido = Math.max(this.protegido, 1.4);
  }

  /** Impulso para cima, de um toldo ou dos ombros de alguém. */
  impulsionar(forca: number): void {
    this.velocidade.y = forca;
    this.noAr = this.#subindo = true;
    this.tempoNoAr = 0;
    this.#fora = TOLERANCIA + 1;
  }

  /** `vista` é o rumo da câmera: cima no controle é para longe dela. */
  passo(dt: number, ordem: Ordem, vista: number): void {
    const { posicao: p, velocidade: v } = this;
    this.#tempo += dt;
    this.protegido = Math.max(0, this.protegido - dt);
    this.#descanso = Math.max(0, this.#descanso - dt);
    this.empurrando = Math.max(0, this.empurrando - dt);

    if (this.estado === 'tropeco' && this.#tempo > 0.62) this.estado = 'livre';
    if (this.estado === 'caido' && this.#tempo > 0.9 && !this.noAr) {
      this.estado = 'levantando';
      this.#tempo = 0;
    }
    if (this.estado === 'levantando' && this.#tempo > 1.15) {
      this.estado = 'livre';
      this.protegido = 1.6;
    }

    const solto = this.estado === 'livre';
    const manda = solto || this.estado === 'tropeco';
    const forca = Math.min(1, Math.hypot(ordem.x, ordem.y));
    const [s, c] = [Math.sin(vista), Math.cos(vista)];
    // Direita da tela é -X quando a câmera olha para +Z.
    let [tx, tz] = [s * ordem.y - c * ordem.x, c * ordem.y + s * ordem.x];
    const tamanho = Math.hypot(tx, tz) || 1;
    [tx, tz] = [tx / tamanho, tz / tamanho];

    if (this.#cansado && this.folego > 0.35) this.#cansado = false;
    const dispara = solto && ordem.disparar && forca > 0.3 && !this.#cansado;
    this.folego = limitar(this.folego + (dispara ? -dt / FOLEGO : dt / 4.5), 0, 1);
    if (this.folego <= 0) this.#cansado = true;

    if (solto && ordem.empurrar && this.#descanso <= 0) {
      this.empurrando = EMPURRAO;
      this.#descanso = DESCANSO_DO_EMPURRAO;
      this.aoEmpurrar();
    }

    if (manda) {
      let alvo = (dispara ? DISPARAR : CORRER) * forca * (this.estado === 'tropeco' ? 0.4 : 1);
      if (this.empurrando > 0) alvo = Math.max(alvo, DISPARAR + 1.2);
      if (this.empurrando > 0 && forca < 0.3) [tx, tz] = [Math.sin(this.rumo), Math.cos(this.rumo)];
      const taxa = this.noAr ? 2.6 : forca > 0.05 ? 9 : 12;
      v.x = aproximar(v.x, tx * alvo, taxa, dt);
      v.z = aproximar(v.z, tz * alvo, taxa, dt);
      if (forca > 0.05 || this.empurrando > 0) {
        const vira = giroCurto(this.rumo, Math.atan2(tx, tz));
        this.rumo += vira * (1 - Math.exp(-(this.noAr ? 5 : 13) * dt));
        this.#inclinado = aproximar(this.#inclinado, limitar(-vira * 0.5, -0.3, 0.3) * Math.min(1, this.rapidez / 6), 9, dt);
      } else this.#inclinado = aproximar(this.#inclinado, 0, 9, dt);
    } else if (!this.noAr) {
      const freio = Math.exp(-(this.estado === 'preso' ? 14 : 4.5) * dt);
      v.x *= freio;
      v.z *= freio;
    }

    this.#guardado = ordem.pular ? GUARDA : Math.max(0, this.#guardado - dt);
    this.#fora = this.noAr ? this.#fora + dt : 0;
    if (solto && this.#guardado > 0 && this.#fora < TOLERANCIA) {
      this.#guardado = 0;
      this.impulsionar(PULO);
      this.aoPular();
    }
    if (this.#subindo && (!ordem.segurandoPulo || v.y <= 0)) this.#subindo = false;

    if (this.noAr) {
      this.tempoNoAr += dt;
      v.y -= (v.y > 0 ? (this.#subindo ? SUBINDO : SOLTOU) : CAINDO) * dt;
    } else v.y = 0;

    const antes = this.rapidez;
    const altura = this.estado === 'caido' ? 0.6 : CORPO;
    const cabeca = p.y + altura;
    p.addScaledVector(v, dt);
    if (v.y > 0) {
      const teto = this.mundo.teto(p.x, p.z, cabeca, RAIO);
      if (p.y + altura >= teto) {
        // Um fio abaixo: encostado, `resolver` o tiraria de lado.
        p.y = teto - altura - 0.001;
        v.y = 0;
      }
    }
    const batida = this.mundo.resolver(p, RAIO, altura);
    if (batida) {
      const contra = -(v.x * batida.nx + v.z * batida.nz);
      if (contra > 0) {
        v.x += batida.nx * contra;
        v.z += batida.nz * contra;
        if (contra > 3.6 && antes > 3.6) this.aoBater(batida, contra);
      }
    }

    const chao = this.mundo.chao(p.x, p.z, p.y);
    if (this.noAr) {
      if (v.y <= 0 && p.y <= chao) {
        const impacto = -v.y;
        p.y = chao;
        v.y = 0;
        this.noAr = false;
        this.aoPousar(impacto);
        this.tempoNoAr = 0;
      }
    } else if (chao < p.y - 0.05) {
      if (p.y - chao < DEGRAU_DESCE) p.y = aproximar(p.y, chao, 18, dt);
      else {
        this.noAr = true;
        this.tempoNoAr = 0;
      }
    } else p.y = aproximar(p.y, chao, 24, dt);

    if (!this.noAr && this.rapidez > 1) {
      this.#passada += this.rapidez * dt;
      const comprimento = (this.rapidez > 3 ? 2.6 : 0.75) / this.cadencia;
      if (this.#passada > comprimento) {
        this.#passada = 0;
        this.aoPisar(this.rapidez);
      }
    }
  }

  /** Escolhe a animação pelo que o corpo está fazendo. */
  animar(personagem: Personagem): void {
    const { rapidez } = this;
    // Pedir de novo um clipe que toca uma vez só o recomeça: só troca quando muda.
    const tocar = (nome: string, transicao: number, velocidade = 1) => {
      if (this.#tocando === nome) return;
      this.#tocando = nome;
      personagem.tocar(nome, { transicao, velocidade });
    };
    if (this.estado === 'caido') tocar('caido', 0.16);
    else if (this.estado === 'levantando') tocar('levantar', 0.12, 1.35);
    else if (this.estado === 'preso') tocar('empurrar', 0.15);
    else if (this.estado === 'tropeco') tocar('tropecar', 0.08, 1.55);
    else if (this.noAr && (this.tempoNoAr > 0.06 || this.velocidade.y > 1)) {
      if (this.velocidade.y > 0.5) tocar('pular', 0.07);
      else tocar('ar', 0.2);
    } else if (rapidez < 0.35) tocar('parado', 0.2);
    else {
      this.#tocando = '';
      const passada = rapidez < 2.8 ? 'andar' : rapidez < 7.7 ? 'correr' : 'correr_rapido';
      // Um pouco de `parado` encurta o balanço da perna; o relógio acelera na mesma conta, e o pé não escorrega.
      const curta = passada === 'andar' ? 0 : this.cadencia - 1;
      personagem.misturar(curta > 0 ? { [passada]: 1, parado: curta } : { [passada]: 1 }, 0.18);
      personagem.acompanhar(rapidez * (1 + curta));
    }
  }

  /** Quanto o corpo tomba para dentro da curva, em radianos. */
  get inclinado(): number {
    return this.noAr ? 0 : this.#inclinado;
  }
}

/** Beirada baixa que o corredor desce sem sair do chão. */
const DEGRAU_DESCE = 0.3;
