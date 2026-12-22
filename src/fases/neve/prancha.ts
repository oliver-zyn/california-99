import { Vector3 } from 'three';
import { TAU, aproximar, giroCurto, limitar, Mola } from '../../motor/contas';
import { PENHASCO, type Relevo } from './relevo';

/** Um pouco mais pesado que o real: a descida fica firme e o salto não boia. */
export const GRAVIDADE = 13;
const ATRITO = 0.32;
const ARRASTO = 0.0069;
/** Quanto o ar pesa menos quando o jogador se encolhe. */
const ENCOLHIDO = 0.6;
const FREIO = 10;
const GIRO_LENTO = 2.5;
const GIRO_RAPIDO = 1.45;
const GIRO_NO_AR = 7.4;
const MORTAL = 6.4;
/** Aceleração para baixo que as pernas aguentam sem a prancha descolar da neve. */
const PERNAS = 24;
const CARGA_MAXIMA = 0.45;
const TOLERANCIA = 0.14;

export interface ComandoDaPrancha {
  x: number;
  y: number;
  /** Segurando o pulo. */
  pular: boolean;
  pegada: boolean;
  encolher: boolean;
}

export interface Pouso {
  impacto: number;
  tempoNoAr: number;
  /** Graus de giro, em múltiplos de 180. */
  giro: number;
  mortais: number;
  pegada: number;
  /** A prancha caiu torta: perde embalo. */
  torto: boolean;
  /** Caiu de cabeça. */
  tombo: boolean;
}

/** Prancha na neve: posição, velocidade e truques. Não sabe de cena, som nem pontos. */
export class Prancha {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3();
  /** Rumo da viagem em radianos: 0 é +Z, positivo vira para a esquerda (+X). */
  rumo = 0;
  noAr = false;
  tempoNoAr = 0;
  /** -1 a 1: quanto a prancha está de quina. Positivo é curva para a direita. */
  quina = 0;
  /** 0 a 1: quanto ela está atravessada, freando. */
  freando = 0;
  /** 0 a 1: pulo sendo armado. */
  carga = 0;
  giro = 0;
  mortal = 0;
  /** Viaja com a outra ponta na frente. */
  trocada = false;
  pegando = false;
  readonly normal = new Vector3(0, 1, 0);
  /** Corpo que afunda no pouso e volta, em metros. */
  readonly pernas = new Mola(190, 17);

  #giroVelocidade = 0;
  #mortalVelocidade = 0;
  #tempoDaPegada = 0;
  #pulou = false;
  #segurava = false;
  #pediuPulo = 0;
  #ladoFirme = 0;
  readonly #frente = new Vector3();
  readonly #lado = new Vector3();
  readonly #n = new Vector3();

  aoPular: (forca: number) => void = () => undefined;
  aoPousar: (pouso: Pouso) => void = () => undefined;

  constructor(private readonly relevo: Relevo) {}

  por(x: number, z: number, rumo: number, velocidade: number): void {
    this.posicao.set(x, this.relevo.altura(x, z), z);
    this.#inclinar(x, z, this.normal);
    this.rumo = rumo;
    this.velocidade.set(Math.sin(rumo), 0, Math.cos(rumo)).multiplyScalar(velocidade);
    this.#assentar();
    this.noAr = this.pegando = this.#pulou = false;
    this.tempoNoAr = this.giro = this.mortal = this.quina = this.freando = this.carga = 0;
    this.#giroVelocidade = this.#mortalVelocidade = this.#tempoDaPegada = this.#pediuPulo = 0;
    this.trocada = false;
    this.pernas.parar();
  }

  get rapidez(): number {
    return this.velocidade.length();
  }

  /** Para que lado o chão aponta. Na beira do penhasco vale a neve de trás, não a parede. */
  #inclinar(x: number, z: number, alvo: Vector3): void {
    this.relevo.normal(x, z < PENHASCO + 2 ? Math.min(z, PENHASCO - 0.75) : z, alvo);
  }

  /** Tira da velocidade a parte que entra ou sai do chão. */
  #assentar(): void {
    this.velocidade.addScaledVector(this.normal, -this.velocidade.dot(this.normal));
  }

  passo(dt: number, c: ComandoDaPrancha): void {
    if (c.pular && !this.#segurava) this.#pediuPulo = TOLERANCIA;
    this.#pediuPulo -= dt;
    if (this.noAr) this.#passoNoAr(dt, c);
    else this.#passoNaNeve(dt, c);
    this.#segurava = c.pular;
    this.pernas.passo(this.noAr ? 0 : -0.24 * this.carga - 0.12 * Math.abs(this.quina), dt);
  }

  #passoNaNeve(dt: number, c: ComandoDaPrancha): void {
    const { posicao, velocidade, relevo } = this;
    const rapidez = velocidade.length();
    this.quina = aproximar(this.quina, c.x, 15, dt);
    this.freando = aproximar(this.freando, c.y < -0.2 ? Math.min(1, -c.y * 1.2) : 0, 10, dt);

    const agil = GIRO_LENTO + (GIRO_RAPIDO - GIRO_LENTO) * limitar(rapidez / 27, 0, 1) + this.freando * 0.5;
    let vira = -this.quina * agil;
    // Ninguém sobe a montanha: longe do rumo da pista, a curva perde força até parar.
    const pista = Math.atan2(relevo.centroEm(posicao.z + 6) - relevo.centroEm(posicao.z - 6), 12);
    const desvio = giroCurto(pista, this.rumo);
    if (desvio * vira > 0) vira *= 1 - limitar((Math.abs(desvio) - 0.75) / 0.6, 0, 1);
    if (Math.abs(desvio) > 1.35) vira -= Math.sign(desvio) * 1.5;
    // Muito para dentro da encosta, a prancha aponta sozinha de volta para a pista.
    const u = relevo.uEm(posicao.x, posicao.z);
    const fora = limitar((Math.abs(u) - relevo.larguraEm(posicao.z) - 7) / 12, 0, 1);
    vira += giroCurto(this.rumo, pista - Math.sign(u) * 0.6) * fora * 4;
    this.rumo += vira * dt;

    this.#inclinar(posicao.x, posicao.z, this.normal);
    const n = this.normal;
    this.#frente.set(Math.sin(this.rumo), 0, Math.cos(this.rumo));
    this.#frente.addScaledVector(n, -this.#frente.dot(n)).normalize();
    this.#lado.crossVectors(n, this.#frente);

    velocidade.y -= GRAVIDADE * dt;
    this.#assentar();
    let vf = velocidade.dot(this.#frente);
    let vs = velocidade.dot(this.#lado);
    const total = Math.hypot(vf, vs);
    // A quina segura a escorregada e devolve quase tudo para a frente: curva boa não freia.
    const agarra = 6.4 - this.freando * 3.6;
    vs *= Math.exp(-agarra * dt);
    vf += (Math.sign(vf || 1) * Math.sqrt(Math.max(0, total * total - vs * vs)) - vf) * 0.86;

    const encolher = c.encolher || c.y > 0.3;
    const fofa = fora > 0 ? 1.8 : 1;
    let perda = ATRITO + ARRASTO * (encolher ? ENCOLHIDO : 1) * fofa * vf * vf + Math.abs(this.quina) * 0.7;
    perda += this.freando * FREIO * limitar((rapidez - 3) / 5, 0, 1);
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), perda * dt);
    // Remada: ninguém fica parado, nem num buraco.
    if (vf < 7) vf += (this.freando > 0.5 && vf > 2.5 ? 0 : 5.5) * dt;
    velocidade.copy(this.#frente).multiplyScalar(vf).addScaledVector(this.#lado, vs);

    if (this.#pediuPulo > 0 || (c.pular && this.carga > 0)) {
      this.carga = Math.min(1, this.carga + dt / CARGA_MAXIMA);
      this.#pediuPulo = c.pular ? this.#pediuPulo : 0;
      if (!c.pular) return this.#pular();
    } else if (this.carga > 0) {
      return this.#pular();
    }

    const subia = velocidade.y;
    posicao.addScaledVector(velocidade, dt);
    const chao = relevo.altura(posicao.x, posicao.z);
    this.#inclinar(posicao.x, posicao.z, this.#n);
    const plano = -(this.#n.x * velocidade.x + this.#n.z * velocidade.z) / this.#n.y;
    const vao = posicao.y - chao;
    if (vao > 0.3 || (vao > 0.015 && (subia - plano) / dt > PERNAS)) {
      this.#decolar(false);
      return;
    }
    posicao.y = chao;
  }

  #pular(): void {
    const forca = 4.1 + 3.3 * this.carga;
    this.velocidade.addScaledVector(this.normal, forca * 0.55);
    this.velocidade.y += forca * 0.5;
    this.posicao.y += 0.06;
    this.aoPular(this.carga);
    this.#decolar(true);
  }

  #decolar(pulou: boolean): void {
    this.noAr = true;
    this.#pulou = pulou;
    this.tempoNoAr = this.giro = this.mortal = 0;
    this.#giroVelocidade = this.#mortalVelocidade = this.#tempoDaPegada = this.#ladoFirme = 0;
    if (pulou) this.carga = 0;
    this.pernas.velocidade += 1.2;
  }

  /** Segundos até tocar a neve, olhando até 1,5 s à frente. */
  tempoAteOChao(): number {
    const { posicao: p, velocidade: v } = this;
    for (let t = 0.05; t < 1.5; t += 0.05) {
      if (p.y + v.y * t - (GRAVIDADE * t * t) / 2 <= this.relevo.altura(p.x + v.x * t, p.z + v.z * t)) return t;
    }
    return 1.5;
  }

  #passoNoAr(dt: number, c: ComandoDaPrancha): void {
    const { posicao, velocidade, relevo } = this;
    this.tempoNoAr += dt;
    this.quina = aproximar(this.quina, 0, 6, dt);
    this.freando = aproximar(this.freando, 0, 8, dt);

    // Saiu da rampa um instante antes de soltar o pulo: ainda vale.
    if (!this.#pulou && this.tempoNoAr < TOLERANCIA && !c.pular && this.carga > 0) {
      velocidade.y += 4.1 + 3.3 * this.carga;
      this.aoPular(this.carga);
      this.#pulou = true;
      this.carga = 0;
    } else if (!c.pular) this.carga = 0;

    velocidade.y -= GRAVIDADE * dt;
    const freio = Math.exp(-0.02 * dt);
    velocidade.x *= freio;
    velocidade.z *= freio;
    velocidade.x -= Math.cos(this.rumo) * c.x * 4.5 * dt;
    velocidade.z += Math.sin(this.rumo) * c.x * 4.5 * dt;

    const chegando = this.tempoAteOChao();
    this.#ladoFirme = Math.abs(c.x) > 0.5 ? this.#ladoFirme + dt : 0;
    this.#girar(dt, c, chegando);
    this.pegando = c.pegada && chegando > 0.22 && this.tempoNoAr > 0.12;
    if (this.pegando) this.#tempoDaPegada += dt;

    posicao.addScaledVector(velocidade, dt);
    const chao = relevo.altura(posicao.x, posicao.z);
    if (posicao.y <= chao) {
      posicao.y = chao;
      this.#pousar();
    }
  }

  #girar(dt: number, c: ComandoDaPrancha, chegando: number): void {
    const livre = chegando > 0.42;
    if (livre && this.#ladoFirme > 0.09) {
      this.#giroVelocidade = aproximar(this.#giroVelocidade, -c.x * GIRO_NO_AR, 9, dt);
    } else {
      // Soltou ou o chão vem aí: o giro termina sozinho na meia-volta mais perto do embalo.
      const alvo = Math.round((this.giro + this.#giroVelocidade * 0.16) / Math.PI) * Math.PI;
      this.#giroVelocidade += ((alvo - this.giro) * 150 - this.#giroVelocidade * 21) * dt;
    }
    this.giro += this.#giroVelocidade * dt;

    if (livre && Math.abs(c.y) > 0.6 && this.tempoNoAr > 0.1) {
      this.#mortalVelocidade = aproximar(this.#mortalVelocidade, c.y * MORTAL, 8, dt);
    } else {
      const alvo = Math.round((this.mortal + this.#mortalVelocidade * 0.34) / TAU) * TAU;
      this.#mortalVelocidade += ((alvo - this.mortal) * 70 - this.#mortalVelocidade * 15) * dt;
    }
    this.mortal += this.#mortalVelocidade * dt;
  }

  #pousar(): void {
    const { velocidade, normal, posicao } = this;
    this.#inclinar(posicao.x, posicao.z, normal);
    const impacto = Math.max(0, -velocidade.dot(normal));
    const meias = Math.round(this.giro / Math.PI);
    const torto = Math.abs(this.giro - meias * Math.PI) > 0.95;
    const voltas = Math.round(this.mortal / TAU);
    const tombo = Math.abs(this.mortal - voltas * TAU) > 1.15;
    this.#assentar();
    if (torto) velocidade.multiplyScalar(0.6);
    if (velocidade.lengthSq() > 4) this.rumo = Math.atan2(velocidade.x, velocidade.z);
    if (meias % 2) this.trocada = !this.trocada;
    const pouso: Pouso = {
      impacto,
      tempoNoAr: this.tempoNoAr,
      giro: Math.abs(meias) * 180,
      mortais: Math.abs(voltas),
      pegada: this.#tempoDaPegada,
      torto,
      tombo,
    };
    this.noAr = this.pegando = this.#pulou = false;
    this.giro = this.mortal = 0;
    this.pernas.velocidade -= Math.min(6.5, impacto * 0.55);
    this.aoPousar(pouso);
  }

  /** Bate de lado em algo: sai da pedra e devolve com que força foi a batida. */
  bater(normal: Vector3, dentro: number): number {
    this.posicao.addScaledVector(normal, dentro);
    if (!this.noAr) this.posicao.y = this.relevo.altura(this.posicao.x, this.posicao.z);
    const contra = -this.velocidade.dot(normal);
    if (contra <= 0) return 0;
    this.velocidade.addScaledVector(normal, contra * 1.15);
    if (!this.noAr && this.velocidade.lengthSq() > 1) this.rumo = Math.atan2(this.velocidade.x, this.velocidade.z);
    return contra;
  }
}

/** Pontos de um pouso. Zero se não houve truque. */
export function pontosDoPouso(p: Pouso): number {
  if (p.tombo || p.torto) return 0;
  const meias = p.giro / 180;
  let pontos = meias ? 50 * meias * (meias + 1) : 0;
  pontos += p.mortais * 400;
  pontos += p.pegada > 0.25 ? Math.round((p.pegada * 200) / 50) * 50 : 0;
  if (p.tempoNoAr > 1.3) pontos += Math.round(((p.tempoNoAr - 1) * 150) / 50) * 50;
  return pontos;
}

export function nomeDoTruque(p: Pouso): string {
  const partes = [];
  if (p.giro) partes.push(String(p.giro));
  if (p.mortais) partes.push(p.mortais > 1 ? `FLIP ×${p.mortais}` : 'FLIP');
  if (p.pegada > 0.25) partes.push('GRAB');
  return partes.length ? partes.join(' + ') : 'AIR';
}
