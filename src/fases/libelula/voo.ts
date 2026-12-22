import { Vector3 } from 'three';
import { aproximar, degrau, limitar, misturar } from '../../motor/contas';
import type { Trajeto } from './trajeto';

export interface ComandosDeVoo {
  /** 1 é a direita de quem voa. */
  x: number;
  /** 1 sobe. */
  y: number;
  tombar: boolean;
  acelerar: boolean;
}

/** O vão por onde dá para voar: o meio e quanto cabe para cada lado, em metros. O vento segura até `SOBRA` além disso. */
export interface Vao {
  u: number;
  v: number;
  largura: number;
  folga: number;
}
export const SOBRA = 5;
/** Quando o vão se fecha sobre a libélula, ela é levada para dentro: no máximo, tantos metros por metro de avanço. */
const CARONA = 0.55;

/** Pontos do corpo que batem: x para a esquerda, y para cima, z para a frente. Os de `asa` só raspam. */
export const CORPO: readonly { p: Vector3; raio: number; asa: boolean }[] = [
  { p: new Vector3(0, -0.08, 0.68), raio: 0.58, asa: false },
  { p: new Vector3(0, 0, 1.7), raio: 0.42, asa: false },
  { p: new Vector3(0, 0.7, -0.3), raio: 0.5, asa: false },
  { p: new Vector3(2.65, 0.25, 0.85), raio: 0.3, asa: true },
  { p: new Vector3(-2.65, 0.25, 0.85), raio: 0.3, asa: true },
  { p: new Vector3(1.4, 0.15, 0.85), raio: 0.3, asa: true },
  { p: new Vector3(-1.4, 0.15, 0.85), raio: 0.3, asa: true },
];

export const TOMBADO = 1.45;
const PARA_O_LADO = 21;
const PARA_CIMA = 16;
/** Pressa da velocidade em chegar ao que o comando pede, por segundo. */
const RESPOSTA = 5.2;

/** Anda sem passar do limite e, se já está fora dele, volta sem tranco. */
function conter(onde: number, velocidade: number, meio: number, limite: number, carona: number, dt: number): number {
  const passo = Math.max(Math.abs(velocidade), carona) * dt;
  return onde + limitar(limitar(onde + velocidade * dt, meio - limite, meio + limite) - onde, -passo, passo);
}

/** Voo da libélula ao longo do trajeto. O corpo vira na hora; a velocidade chega logo depois. */
export class Voo {
  s = 0;
  u = 0;
  v = 0;
  vs = 0;
  vu = 0;
  vv = 0;
  /** Ângulos do corpo, somados ao rumo do trajeto. Rolagem positiva baixa o lado direito. */
  rolagem = 0;
  arfagem = 0;
  guinada = 0;
  /** De 0 a 1, com o sinal do lado: quanto está de lado para caber num vão. */
  tombo = 0;
  acelerando = 0;
  #lado = 1;

  constructor(private readonly t: Trajeto) {}

  por(s: number, u: number, v: number, vs: number): void {
    Object.assign(this, { s, u, v, vs, vu: 0, vv: 0, rolagem: 0, arfagem: 0, guinada: 0, tombo: 0, acelerando: 0 });
  }

  /** Sem `vao`, vale o corredor inteiro do trajeto. */
  passo(dt: number, c: ComandosDeVoo, vao?: Readonly<Vao>): void {
    const { t } = this;
    if (Math.abs(c.x) > 0.3 && Math.abs(this.tombo) < 0.5) this.#lado = Math.sign(c.x);
    this.tombo = aproximar(this.tombo, c.tombar ? this.#lado : 0, c.tombar ? 9 : 6.5, dt);
    this.acelerando = aproximar(this.acelerando, c.acelerar ? 1 : 0, 4, dt);
    const deLado = Math.abs(this.tombo);

    const aberto = degrau(1450, 1800, this.s);
    const cruzeiro = misturar(33, 40, aberto) + this.acelerando * misturar(13, 17, aberto);
    this.vs = aproximar(this.vs, cruzeiro, this.vs < cruzeiro ? 1.9 : 1.1, dt);
    this.vu = aproximar(this.vu, -c.x * PARA_O_LADO * (1 - deLado * 0.4), RESPOSTA, dt);
    this.vv = aproximar(this.vv, c.y * PARA_CIMA * (1 - deLado * 0.3), RESPOSTA, dt);

    // Vento que devolve ao corredor: mola macia, nunca uma parede.
    const { u, v, largura, folga } = vao ?? { u: 0, v: 0, largura: t.largura(this.s), folga: t.folga(this.s) };
    const foraU = Math.abs(this.u - u) - largura;
    const foraV = Math.abs(this.v - v) - folga;
    if (foraU > 0) this.vu -= Math.sign(this.u - u) * Math.min(foraU, 6) * 26 * dt + this.vu * Math.min(1, foraU * 3 * dt);
    if (foraV > 0) this.vv -= Math.sign(this.v - v) * Math.min(foraV, 6) * 26 * dt + this.vv * Math.min(1, foraV * 3 * dt);

    this.s += (this.vs * dt) / Math.max(0.4, 1 - t.curva(this.s) * this.u);
    this.u = conter(this.u, this.vu, u, largura + SOBRA, this.vs * CARONA, dt);
    this.v = conter(this.v, this.vv, v, folga + SOBRA, this.vs * CARONA, dt);

    const frente = Math.max(Math.abs(this.vs), 12);
    const alvo = misturar(limitar(c.x * 0.62 - (this.vu / PARA_O_LADO) * 0.28, -0.95, 0.95), this.#lado * TOMBADO, deLado);
    this.rolagem = aproximar(this.rolagem, alvo, 10, dt);
    this.arfagem = aproximar(this.arfagem, limitar(this.vv / frente, -0.7, 0.7) * 0.75, 9, dt);
    this.guinada = aproximar(this.guinada, limitar(this.vu / frente, -0.7, 0.7) * 0.7, 9, dt);
  }

  /** Tira a velocidade que entra na parede e devolve um pouco. `n*` é a saída, em s, u e v. Diz a força da batida. */
  bater(ns: number, nu: number, nv: number, dentro: number): number {
    const entra = -(this.vs * ns + this.vu * nu + this.vv * nv);
    this.s += ns * dentro;
    this.u += nu * dentro;
    this.v += nv * dentro;
    if (entra <= 0) return 0;
    const volta = entra * 1.45;
    this.vs += ns * volta;
    this.vu += nu * volta;
    this.vv += nv * volta;
    return entra;
  }
}
