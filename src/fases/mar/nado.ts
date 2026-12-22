import { Vector3 } from 'three';
import { aproximar, degrau, limitar } from '../../motor/contas';
import { type Fundo, TETO } from './fundo';

export interface ComandosDoNado {
  x: number;
  y: number;
  /** Apertou agora: arrancada curta para o lado do comando. */
  arrancar: boolean;
  /** Segurando: braçada forte, que gasta o ar mais rápido. */
  forte: boolean;
}

export const RAIO = 0.55;
const CRUZEIRO = 4.7;
const FORTE = 6.4;
const ARRANCADA = 7.5;
const ESPERA_DA_ARRANCADA = 1.1;
/** Inclinação do comando todo para cima ou para baixo: mais que isso, só se vê o chão. */
export const MAIOR_SUBIDA = 0.72;
/** Segundos de fôlego no nado calmo. */
export const FOLEGO = 38;

/** Nado livre em três dimensões: o corpo vira devagar e a velocidade atrasa em relação a ele. */
export class Nadador {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3();
  /** Para onde o corpo aponta. 0 é +Z. */
  rumo = 0;
  /** Positivo sobe. */
  subida = 0;
  rolagem = 0;
  /** De 0 a 1. */
  oxigenio = 1;
  /** Segundos desde a última arrancada. */
  desdeArrancada = 9;
  /** 0 a 1: quanto do nado forte está em uso. */
  forca = 0;
  aoBater: (forca: number) => void = () => undefined;
  aoArrancar: () => void = () => undefined;

  #giro = 0;
  #inclina = 0;

  constructor(readonly fundo: Fundo) {}

  por(x: number, y: number, z: number, rumo: number, rapidez: number): void {
    this.posicao.set(x, y, z);
    this.rumo = rumo;
    this.subida = this.rolagem = this.#giro = this.#inclina = this.forca = 0;
    this.desdeArrancada = 9;
    this.frente(this.velocidade).multiplyScalar(rapidez);
  }

  frente(alvo: Vector3): Vector3 {
    const c = Math.cos(this.subida);
    return alvo.set(Math.sin(this.rumo) * c, Math.sin(this.subida), Math.cos(this.rumo) * c);
  }

  get rapidez(): number {
    return this.velocidade.length();
  }

  passo(dt: number, c: ComandosDoNado): void {
    const { posicao: p, velocidade: v } = this;
    this.desdeArrancada += dt;
    this.forca = aproximar(this.forca, c.forte && this.oxigenio > 0 ? 1 : 0, 3, dt);

    // O giro ganha e perde embalo: solta o comando e o corpo ainda vira um pouco.
    this.#giro = aproximar(this.#giro, -c.x * 1.75, 4.2, dt);
    this.rumo += this.#giro * dt;
    const alvo = c.y * MAIOR_SUBIDA;
    this.#inclina = aproximar(this.#inclina, limitar((alvo - this.subida) * 3.2, -1.7, 1.7), 6, dt);
    this.subida = limitar(this.subida + this.#inclina * dt, -1.15, 1.15);
    this.rolagem = aproximar(this.rolagem, this.#giro * 0.42, 5, dt);

    const alvoDaVelocidade = CRUZEIRO + (FORTE - CRUZEIRO) * this.forca;
    this.frente(quer).multiplyScalar(alvoDaVelocidade);
    if (c.arrancar && this.desdeArrancada > ESPERA_DA_ARRANCADA) {
      this.desdeArrancada = 0;
      // Para o lado do comando, na tela; sem comando, para a frente.
      lado.set(-Math.cos(this.rumo), 0, Math.sin(this.rumo)).multiplyScalar(c.x);
      lado.y += c.y;
      if (lado.lengthSq() < 0.1) this.frente(lado);
      v.addScaledVector(lado.normalize(), ARRANCADA);
      this.oxigenio = Math.max(0, this.oxigenio - 0.03);
      this.aoArrancar();
    }
    // A água segura quem passa da velocidade do nado bem mais do que empurra quem está parado.
    const freio = v.lengthSq() > quer.lengthSq() ? 1.9 : 1.5;
    v.lerp(quer, 1 - Math.exp(-freio * dt));
    p.addScaledVector(v, dt);

    normal.set(0, 0, 0);
    if (this.fundo.empurrar(p, RAIO, normal) && normal.lengthSq() > 0.01) {
      normal.normalize();
      const contra = -v.dot(normal);
      if (contra > 0) {
        v.addScaledVector(normal, contra * 1.15);
        // De frente para a pedra, o corpo desliza para o lado livre em vez de ficar preso.
        this.frente(quer);
        const deFrente = -quer.dot(normal);
        if (deFrente > 0.1) {
          quer.addScaledVector(normal, deFrente * 1.1);
          const volta = Math.atan2(quer.x, quer.z) - this.rumo;
          this.rumo += Math.atan2(Math.sin(volta), Math.cos(volta)) * (1 - Math.exp(-4 * dt));
          this.subida = aproximar(this.subida, Math.asin(limitar(quer.y / (quer.length() || 1), -0.95, 0.95)), 4, dt);
        }
        if (contra > 2.2) this.aoBater(contra);
      }
    }
    // Perto do limite a água segura a subida aos poucos.
    if (p.y > TETO - 4 && v.y > 0) v.y *= 1 - degrau(TETO - 4, TETO, p.y) * (1 - Math.exp(-9 * dt));
    if (p.y > TETO) {
      p.y = TETO;
      v.y = Math.min(0, v.y);
      this.subida = aproximar(this.subida, Math.min(0, this.subida), 6, dt);
    }

    this.oxigenio = Math.max(0, this.oxigenio - ((1 + this.forca * 1.1) / FOLEGO) * dt);
  }

  respirar(dt: number): void {
    this.oxigenio = Math.min(1, this.oxigenio + dt * 0.75);
  }

  /** 0 sem arrancada, 1 no auge dela. */
  get embalo(): number {
    return 1 - degrau(0.05, 0.75, this.desdeArrancada);
  }
}

const quer = new Vector3();
const lado = new Vector3();
const normal = new Vector3();
