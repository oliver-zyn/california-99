import { Quaternion, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, Mola } from '../../motor/contas';
import { COLINA, COMECO, type Lugar, naAgua, NIVEL_DO_RIO, type Percurso, SAIDA, SALTO } from './percurso';

export interface Volante {
  x: number;
  /** 1 acelera, -1 freia e depois dá ré. */
  y: number;
  freioDeMao: boolean;
  turbo: boolean;
}

export interface Toque {
  /** Metros por segundo contra o obstáculo. */
  impacto: number;
  ponto: Vector3;
}

/** Medidas do conversível, iguais às do modelo (teste compara). */
export const CARRO = { entreEixos: 2.75, bitola: 1.6, bitolaDeTras: 1.76, raio: 0.355, meioComprimento: 2.35, meiaLargura: 0.93 };
export const GRAVIDADE = 19;
const VELOCIDADE = 50;
const COM_TURBO = 62;
/** Aceleração lateral que o pneu segura, em m/s². */
const ADERENCIA = 25;
const DEGRAUS = [SALTO, SAIDA] as const;

const CIMA = new Vector3(0, 1, 0);
const frente = new Vector3();
const direita = new Vector3();
const antes = new Vector3();
const eixo = new Vector3();
const q = new Quaternion();

/**
 * Conversível de fliperama: pneu que agarra, solta com o freio de mão e volta sozinho. O chão é o
 * percurso, então não há malha para prender a roda nem buraco para cair do mapa.
 */
export class Carro {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3();
  readonly giro = new Quaternion();
  readonly lugar: Lugar = { s: 0, u: 0 };
  rumo = 0;
  /** Radianos por segundo. */
  guinada = 0;
  /** Volante depois de amaciado, de -1 (esquerda) a 1. */
  volante = 0;
  acelerador = 0;
  freando = false;
  noAr = false;
  tempoNoAr = 0;
  derrapando = false;
  turbo = false;
  submerso = false;
  /** Se maior que zero, um empurrão leva o carro a esta velocidade, dentro ou fora da água. */
  jato = 0;
  combustivel = 21.5;
  marcha = 1;
  /** Milhares de rotações. */
  rotacao = 1;
  /** Ângulo das rodas, em radianos. */
  rodando = 0;

  aoPousar: (impacto: number, tempoNoAr: number) => void = () => undefined;
  aoRaspar: (toque: Toque) => void = () => undefined;
  aoMergulhar: (velocidade: number) => void = () => undefined;

  readonly #suspensao = new Mola(150, 13);
  readonly #arfar = new Mola(130, 11);
  readonly #rolar = new Mola(120, 11);
  /** Inclinação do chão sob o carro. */
  #ladeira = 0;
  #lado = 0;
  #solto = 0;
  /** Carroceria torta no ar, em radianos, e para que lado este salto torce. */
  #torcao = 0;
  #ladoDoSalto = 1;
  readonly #toque: Toque = { impacto: 0, ponto: new Vector3() };

  constructor(readonly pista: Percurso) {}

  get rapidez(): number {
    return this.velocidade.length();
  }
  /** Milhas por hora, como no painel. */
  get mph(): number {
    return this.rapidez * 2.237;
  }
  /** Ângulo entre para onde o carro aponta e para onde vai. Positivo: a traseira saiu para a direita. */
  get deriva(): number {
    const { x, z } = this.velocidade;
    const rapidez = Math.hypot(x, z);
    if (rapidez < 3) return 0;
    const angulo = giroCurto(Math.atan2(x, z), this.rumo);
    // De ré o carro também anda reto: o ângulo conta a partir da traseira.
    return rapidez < 10 && Math.abs(angulo) > Math.PI / 2 ? giroCurto(Math.PI, angulo) : angulo;
  }

  /** Segundos de voo que restam se o chão seguir com a inclinação de agora. */
  get faltaParaPousar(): number {
    const { s, u } = this.lugar;
    const chao = this.pista.chao(s, u);
    // Ladeira que foge embaixo do carro alonga o voo; um degrau adiante não conta.
    const foge = limitar((chao - this.pista.chao(s + 4, u)) / 4, -0.5, 0.5) * Math.hypot(this.velocidade.x, this.velocidade.z);
    const y = this.velocidade.y + foge;
    return (y + Math.sqrt(y * y + 2 * GRAVIDADE * Math.max(0, this.posicao.y - chao))) / GRAVIDADE;
  }

  por(s: number, u: number, velocidade: number): void {
    this.pista.ponto(s, u, this.posicao);
    this.lugar.s = s;
    this.lugar.u = u;
    this.rumo = this.pista.rumo(s);
    this.velocidade.set(Math.sin(this.rumo), 0, Math.cos(this.rumo)).multiplyScalar(velocidade);
    this.guinada = this.volante = this.#solto = this.tempoNoAr = this.#torcao = 0;
    this.noAr = this.derrapando = false;
    this.submerso = naAgua(s) && this.posicao.y < NIVEL_DO_RIO;
    this.#medirChao();
    this.velocidade.y = this.#ladeira * velocidade;
    for (const m of [this.#suspensao, this.#arfar, this.#rolar]) m.parar();
    this.#posar(1);
  }

  /** Altura do chão embaixo de um ponto do carro, em metros para a frente e para a direita. */
  #chaoEm(aFrente: number, paraDireita: number): number {
    const torto = giroCurto(this.pista.rumo(this.lugar.s), this.rumo);
    const [c, s] = [Math.cos(torto), Math.sin(torto)];
    return this.pista.chao(this.lugar.s + aFrente * c + paraDireita * s, this.lugar.u - aFrente * s + paraDireita * c);
  }

  #medirChao(): void {
    const { entreEixos, bitola } = CARRO;
    const meio = this.#chaoEm(0, 0);
    let f = this.#chaoEm(entreEixos / 2, 0);
    let t = this.#chaoEm(-entreEixos / 2, 0);
    // Na beira de um degrau vale a inclinação do lado que ainda apoia.
    if (Math.abs(f - meio) > 1) f = 2 * meio - t;
    if (Math.abs(t - meio) > 1) t = 2 * meio - f;
    this.#ladeira = limitar((f - t) / entreEixos, -0.7, 0.7);
    this.#lado = limitar((this.#chaoEm(0, bitola / 2) - this.#chaoEm(0, -bitola / 2)) / bitola, -0.4, 0.4);
  }

  passo(dt: number, c: Volante): void {
    const v = this.velocidade;
    const rapidez = Math.hypot(v.x, v.z);
    this.volante = aproximar(this.volante, c.x, Math.abs(c.x) > Math.abs(this.volante) ? 9 : 14, dt);
    this.turbo = c.turbo && this.combustivel > 0.05 && !this.submerso;
    const gas = this.turbo ? 1 : c.y;
    this.acelerador = aproximar(this.acelerador, Math.max(0, gas), 8, dt);
    this.combustivel = Math.max(0, this.combustivel - dt * (this.turbo ? 1.5 : 0.06 + 0.06 * this.acelerador));

    frente.set(Math.sin(this.rumo), 0, Math.cos(this.rumo));
    direita.set(-frente.z, 0, frente.x);
    let vF = v.x * frente.x + v.z * frente.z;
    let vL = v.x * direita.x + v.z * direita.z;
    const antesF = vF;
    this.freando = false;

    if (this.noAr) this.#voar(dt, c, rapidez);
    else {
      const topo = this.submerso ? 25 : this.turbo ? COM_TURBO : VELOCIDADE;
      if (gas > 0.02) {
        // Arranca forte e perde fôlego perto do máximo.
        const forca = (this.submerso ? 16 : this.turbo ? 27 : 17) * limitar(1.12 - vF / topo, 0, 1) ** 0.6;
        vF += gas * forca * dt;
        if (vF > topo) vF = aproximar(vF, topo, 0.7, dt);
      } else if (gas < -0.02) {
        this.freando = vF > 0.5;
        vF = vF > 0.5 ? Math.max(0, vF + gas * 34 * dt) : Math.max(-9, vF + gas * 9 * dt);
      } else vF = aproximar(vF, 0, 0.16, dt);
      vF -= this.#ladeira * GRAVIDADE * 0.42 * dt;
      if (this.jato) vF = aproximar(vF, this.jato, 6, dt);
      else if (this.submerso) {
        vF = aproximar(vF, limitar(vF, -7, 25), 2.6, dt);
        vL = aproximar(vL, 0, 1.4, dt);
      }

      // Freio de mão solta a traseira; ela volta a agarrar aos poucos, sem estalo.
      this.#solto = c.freioDeMao && rapidez > 8 ? Math.min(1, this.#solto + dt * 7) : Math.max(0, this.#solto - dt * 2.1);
      const solto = this.#solto;
      const curvaMaxima = (ADERENCIA * (1 + solto * 0.75)) / Math.max(9, Math.abs(vF));
      const manobra = Math.min(2.3, curvaMaxima) * degrau(0.3, 7, Math.abs(vF)) * Math.sign(vF || 1);
      const deriva = Math.atan2(vL, Math.max(4, Math.abs(vF)));
      let alvo = -this.volante * manobra;
      // Quanto mais atravessado, menos o volante ajuda a rodar: derrapa, mas não roda.
      if (alvo * deriva > 0) alvo *= limitar(1.15 - Math.abs(deriva) / 0.75, 0, 1);
      alvo += deriva * -1.5 * (1 - solto * 0.6) * Math.sign(vF || 1);
      this.guinada = aproximar(this.guinada, alvo, 9 - solto * 3, dt);
      if (Math.abs(c.x) < 0.08 && !c.freioDeMao && vF > 6) {
        // Mãos soltas: o carro se alinha com a pista, sem puxar para nenhum lado dela.
        const torto = giroCurto(this.rumo, this.pista.rumo(this.lugar.s));
        if (Math.abs(torto) < 0.5) this.guinada += (torto * 2.6 + vF * this.pista.curva(this.lugar.s) - this.guinada) * (1 - Math.exp(-5 * dt));
      }
      const agarra = this.submerso ? 3 : 10.5 - solto * 9;
      const perdido = Math.abs(vL);
      vL = aproximar(vL, 0, agarra, dt);
      // Parte do que escorregava vira velocidade de novo: derrapar não mata o embalo.
      if (vF > 5) vF += (perdido - Math.abs(vL)) * 0.32 * Math.min(1, Math.abs(deriva) * 2);
      if (c.freioDeMao) vF = aproximar(vF, 0, 0.34, dt);
      this.derrapando = Math.abs(deriva) > 0.13 && rapidez > 9;
      this.rumo += this.guinada * dt;
      v.x = frente.x * vF + direita.x * vL;
      v.z = frente.z * vF + direita.z * vL;
      this.#arfar.passo(limitar((antesF - vF) / dt / 34, -1, 1) * 0.052, dt);
      this.#rolar.passo(limitar((this.guinada * vF) / ADERENCIA, -1.3, 1.3) * 0.075, dt);
    }

    this.#andar(dt);
    this.#medirChao();
    this.#cambiar(vF, dt);
    this.#posar(dt);
  }

  #voar(dt: number, c: Volante, rapidez: number): void {
    const v = this.velocidade;
    this.tempoNoAr += dt;
    this.derrapando = false;
    // No ar o volante empurra de lado e aponta o carro de leve: dá para acertar o pouso.
    v.x += direita.x * this.volante * 9 * dt;
    v.z += direita.z * this.volante * 9 * dt;
    const alvo = Math.atan2(v.x, v.z);
    if (rapidez > 4) this.rumo += giroCurto(this.rumo, alvo) * (1 - Math.exp(-2.2 * dt));
    this.guinada = aproximar(this.guinada, 0, 4, dt);
    this.#rolar.passo(this.volante * 0.12, dt);
    this.#arfar.passo(limitar(c.y, -1, 1) * 0.07, dt);
  }

  #andar(dt: number): void {
    const { posicao: p, velocidade: v, lugar } = this;
    antes.copy(p);
    // O meio-fio levanta a roda, mas não joga o carro para cima.
    const semMeioFio = () => this.pista.chao(lugar.s, lugar.u) - this.pista.calcada(lugar.s, lugar.u);
    const chaoAntes = semMeioFio();
    p.x += v.x * dt;
    p.z += v.z * dt;
    const { s } = lugar;
    Object.assign(lugar, this.pista.achar(p.x, p.z, s));
    this.#barrar(s);
    this.#encostar();
    const chao = this.pista.chao(lugar.s, lugar.u);

    if (this.submerso && !this.jato) v.y = aproximar(v.y, limitar(v.y, -5, 7), 4, dt);
    v.y -= GRAVIDADE * (this.submerso ? 0.55 : 1) * dt;
    const y = p.y + v.y * dt;
    // Rapidez com que o chão sobe embaixo do carro; um degrau não vira catapulta.
    const sobe = limitar((semMeioFio() - chaoAntes) / dt, -30, 26);
    const folga = y - chao;
    const colado = !this.noAr && folga < 0.07 && v.y - sobe < 1.1;
    if (folga <= 0 || colado) {
      const impacto = sobe - v.y;
      p.y = chao;
      if (this.noAr) {
        this.noAr = false;
        // Afunda e baixa o bico: o para-choque quase encosta.
        this.#suspensao.velocidade -= Math.min(6.5, impacto * 0.36);
        this.#arfar.velocidade += Math.min(0.9, impacto * 0.05);
        const tempo = this.tempoNoAr;
        this.tempoNoAr = 0;
        v.y = sobe;
        this.aoPousar(impacto, tempo);
      } else {
        this.#suspensao.velocidade -= limitar(impacto - GRAVIDADE * dt, -1.5, 4) * 0.3;
        v.y = sobe;
      }
    } else {
      p.y = y;
      if (!this.noAr) {
        this.noAr = true;
        this.tempoNoAr = 0;
        this.#ladoDoSalto = Math.sign(this.volante) || Math.sign(lugar.u) || 1;
      }
    }
    const molhado = naAgua(lugar.s) && p.y < NIVEL_DO_RIO - 0.4;
    if (molhado && !this.submerso) {
      this.aoMergulhar(this.rapidez);
      v.multiplyScalar(0.55);
    }
    this.submerso = molhado;
  }

  /** De ré, para antes da largada e no pé dos degraus de onde pulou: não há volta para cima. */
  #barrar(antes: number): void {
    const { lugar, velocidade: v, posicao: p, pista } = this;
    const muro = DEGRAUS.find(d => antes >= d && lugar.s < d + CARRO.meioComprimento && p.y < pista.chao(d - 0.5, lugar.u) - 0.8);
    // Quem ainda está caindo rente ao degrau não é empurrado: só não anda para trás.
    const limite = muro === undefined ? COMECO : Math.min(antes, muro + CARRO.meioComprimento);
    if (lugar.s >= limite) return;
    lugar.s = limite;
    const { y } = p;
    pista.ponto(limite, lugar.u, p);
    p.y = y;
    const r = pista.rumo(limite);
    const paraTras = Math.min(0, v.x * Math.sin(r) + v.z * Math.cos(r));
    v.x -= Math.sin(r) * paraTras;
    v.z -= Math.cos(r) * paraTras;
  }

  /** Muretas e fachadas: o carro raspa, vira junto com a parede e segue. Nunca prende. */
  #encostar(): void {
    const { lugar, velocidade: v, posicao: p } = this;
    const torto = giroCurto(this.pista.rumo(lugar.s), this.rumo);
    // Atravessado, o carro ocupa mais largura.
    const corpo = CARRO.meiaLargura * Math.abs(Math.cos(torto)) + CARRO.meioComprimento * Math.abs(Math.sin(torto));
    const limite = this.pista.meia(lugar.s) - corpo;
    if (Math.abs(lugar.u) <= limite) return;
    const lado = Math.sign(lugar.u);
    const r = this.pista.rumo(lugar.s);
    lugar.u = lado * limite;
    const y = p.y;
    this.pista.ponto(lugar.s, lugar.u, p);
    p.y = y;
    // Normal da parede, para dentro da pista.
    eixo.set(Math.cos(r) * lado, 0, -Math.sin(r) * lado);
    const contra = -v.dot(eixo);
    if (contra <= 0) return;
    v.addScaledVector(eixo, contra * 1.22);
    v.x *= 1 - Math.min(0.16, contra * 0.012);
    v.z *= 1 - Math.min(0.16, contra * 0.012);
    const paraForaDaParede = torto * lado;
    // `torto` positivo aponta para a esquerda: contra a parede direita isso já é sair dela.
    if (paraForaDaParede < 0) {
      this.rumo -= torto * Math.min(1, 0.1 + contra * 0.03);
      this.guinada *= 0.4;
    }
    this.#toque.impacto = contra;
    this.#toque.ponto.copy(p).addScaledVector(eixo, -corpo);
    this.#toque.ponto.y += 0.45;
    this.aoRaspar(this.#toque);
  }

  #cambiar(vF: number, dt: number): void {
    const v = Math.abs(vF);
    const topos = [0, 9, 17, 26, 35, 45, 70];
    while (this.marcha < 6 && v > topos[this.marcha]!) this.marcha++;
    while (this.marcha > 1 && v < topos[this.marcha - 1]! * 0.82) this.marcha--;
    const [de, ate] = [topos[this.marcha - 1]! * 0.7, topos[this.marcha]!];
    const alvo = this.noAr ? 6.2 + this.acelerador : 1.2 + 5.2 * limitar((v - de) / (ate - de), 0, 1) + this.acelerador * 0.4;
    this.rotacao = aproximar(this.rotacao, alvo, this.noAr ? 6 : 10, dt);
    this.rodando += ((this.noAr ? vF + this.acelerador * 14 : vF) / CARRO.raio) * dt;
  }

  /** Corpo sobre as molas: o chão manda na base, as molas somam balanço. */
  #posar(dt: number): void {
    const { velocidade: v } = this;
    const plano = Math.hypot(v.x, v.z);
    // No ar o bico acompanha a trajetória, com preguiça.
    const arfagem = this.noAr ? limitar(Math.atan2(v.y, Math.max(plano, 12)), -0.42, 0.5) : Math.atan(this.#ladeira);
    const inclina = this.noAr ? 0 : -Math.atan(this.#lado);
    const taxa = this.noAr ? 2.6 : 17;
    this.#base.arfagem = dt >= 1 ? arfagem : aproximar(this.#base.arfagem, arfagem, taxa, dt);
    this.#base.rolagem = dt >= 1 ? inclina : aproximar(this.#base.rolagem, inclina, taxa, dt);
    this.#suspensao.passo(this.noAr ? 0.07 : 0, dt >= 1 ? 0 : dt);
    this.#suspensao.valor = limitar(this.#suspensao.valor, -0.2, 0.12);
    this.#torcao = dt >= 1 ? 0 : aproximar(this.#torcao, this.#torto(), 8, dt);
    this.giro.setFromAxisAngle(CIMA, this.rumo);
    this.giro.multiply(q.setFromAxisAngle(eixo.set(1, 0, 0), -this.#base.arfagem));
    this.giro.multiply(q.setFromAxisAngle(eixo.set(0, 0, 1), this.#base.rolagem + this.#torcao));
  }
  readonly #base = { arfagem: 0, rolagem: 0 };

  /** Uns 13 graus no meio do salto; volta a zero antes de as rodas chegarem ao chão. */
  #torto(): number {
    // Pela rosquinha ele passa reto, no meio do furo.
    if (!this.noAr || this.submerso || (this.lugar.s > SAIDA - 20 && this.lugar.s < COLINA)) return 0;
    return this.#ladoDoSalto * 0.25 * degrau(0.15, 0.5, this.tempoNoAr) * degrau(0.2, 0.55, this.faltaParaPousar);
  }

  /** Balanço da carroceria em cima das rodas: metros para cima e radianos. */
  get balanco(): { sobe: number; arfa: number; rola: number } {
    return { sobe: this.#suspensao.valor, arfa: this.#arfar.valor, rola: this.#rolar.valor };
  }

  /** Bateu em outro carro: `normal` aponta para fora dele. Devolve a pancada em m/s. */
  bater(normal: Vector3, contra: Vector3, massa: number): number {
    const v = this.velocidade;
    const chegada = -(v.x - contra.x) * normal.x - (v.z - contra.z) * normal.z;
    if (chegada <= 0) return 0;
    const troca = chegada * 1.15 * massa;
    v.x += normal.x * troca;
    v.z += normal.z * troca;
    // Desvia o bico para o lado livre.
    const cruza = Math.cos(this.rumo) * normal.x - Math.sin(this.rumo) * normal.z;
    this.guinada += limitar(cruza * chegada * 0.05, -1.4, 1.4);
    return chegada;
  }
}
