import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';
import { ruido } from '../../motor/sorteio';
import { ALTURA_DA_ROSQUINHA, FURO, GOMO } from './alvos';
import type { Carro } from './carro';
import { COLINA, LADEIRAS, type Lugar, MEIO_FIO, naAgua, naRua, NIVEL_DO_RIO, PEDRAS_DO_LEITO, type Percurso, PILARES, RIO, ROSQUINHA, SAIDA, SALTO, SEM_SAIDA } from './percurso';
import { TIPOS, type Transito } from './transito';

export interface Vista {
  /** Ângulo em volta do carro, a partir de trás. Positivo mostra o lado direito dele. */
  volta: number;
  distancia: number;
  altura: number;
  /** Metros acima do chão do carro para onde a câmera olha. */
  mira: number;
  /** Quantos metros à frente do carro fica o ponto para onde ela olha. */
  adiante: number;
  /** Quanto o carro sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
}

const CEM_MPH = 44.7;

const GRAU = Math.PI / 180;
export const OLHAR_AO_VOLANTE: LimitesDoOlhar = { lado: 60 * GRAU, cima: 8 * GRAU, baixo: 20 * GRAU };
/** Somado à curva e à derrapagem: abaixo de 90°, direita é sempre a direita da tela. */
const MAIOR_GIRO = 74 * GRAU;

/** Colada na traseira, como no clipe: o carro enche metade de uma tela 4:3. Abre a lente com a velocidade. */
export function vistaDeCorrida(carro: Carro): Vista {
  const v = limitar((carro.rapidez - 12) / 38, 0, 1.25);
  return {
    volta: 0,
    distancia: misturar(4.35, 4.6, v),
    altura: misturar(2.2, 1.98, v),
    mira: misturar(0.82, 0.98, v),
    adiante: 0,
    desvio: 0.42,
    campo: misturar(49, 55, v) + (carro.turbo ? 5 : 0),
  };
}

/** Um pouco alta: as pedras do leito aparecem antes de chegar nelas. */
const NO_FUNDO: Vista = { volta: 0, distancia: 5.3, altura: 1.95, mira: 1.35, adiante: 0, desvio: 0.75, campo: 58 };
/** Recua para o furo inteiro caber na tela por cima do carro. */
const NA_ROSQUINHA: Vista = { volta: 0, distancia: 6.4, altura: 1.6, mira: 1.7, adiante: 0, desvio: 0.3, campo: 62 };

/** Sempre atrás do carro. Só desliza: recua no salto e, na queda, sobe para mostrar o pouso. */
export function vistaDoJogo(carro: Carro): { vista: Vista; taxa: number } {
  const { noAr, submerso, tempoNoAr, velocidade, posicao, lugar: { s } } = carro;
  const corrida = vistaDeCorrida(carro);
  // Enquanto o carro está raso a lente fica mais baixa, para a superfície não cortar o quadro.
  if (submerso) return { vista: { ...NO_FUNDO, altura: limitar(NIVEL_DO_RIO - 0.75 - posicao.y, 0.7, NO_FUNDO.altura) }, taxa: 4 };
  if (noAr && s >= SAIDA - 4 && s < COLINA) return { vista: NA_ROSQUINHA, taxa: 4 };
  if (noAr && tempoNoAr > 0.12) {
    const cai = degrau(1, -9, velocidade.y);
    return { vista: { ...corrida, distancia: corrida.distancia + 0.5, altura: misturar(corrida.altura, 2.7, cai), mira: misturar(corrida.mira, 0.35, cai) }, taxa: 4 };
  }
  return { vista: corrida, taxa: s > SALTO && s < LADEIRAS + 600 ? 4.6 : 3.4 };
}

/** A cena do mergulho: segundos antes da beira do rio em que ela começa, e quanto dura. */
export const CENA_DO_RIO = { antes: 1.2, dura: 2.6 };
/** Passados os cavaletes, a rua do parque não tem mais nada no caminho. */
export const comecaACena = ({ lugar: { s }, rapidez }: Carro): boolean => s > SEM_SAIDA + 9 && s > RIO - rapidez * CENA_DO_RIO.antes && s < RIO;
/** Rente ao asfalto, ao lado da roda de trás. */
export const RODA: Vista = { volta: 0.44, distancia: 3.9, altura: 0.66, mira: 0.74, adiante: 1, desvio: 0, campo: 58 };
/** De lado e na altura da água, sem afundar: o carro cai, espirra e some até a borda das portas. */
export const NA_AGUA: Vista = { volta: 0.8, distancia: 5, altura: 0.75, mira: 0.7, adiante: 0.8, desvio: 0, campo: 54 };
export const SECA = NIVEL_DO_RIO + 0.5;

/** Se a lente girada cabe ali: na pista, longe da calçada, dos pilares, da massa da rosquinha e dos outros carros, contando os que vêm vindo. */
export function cabeNoTransito(pista: Percurso, transito: Pick<Transito, 'perto'>) {
  return ({ s, u }: Lugar, y: number, carro: Carro): boolean => {
    if (Math.abs(u) > (naRua(s) ? MEIO_FIO - 0.3 : pista.meia(s) - 0.45)) return false;
    const daqui = ROSQUINHA - s;
    if (daqui > -GOMO - 1 && daqui < 6 + carro.rapidez * 0.45 && Math.hypot(u, y - ALTURA_DA_ROSQUINHA) > FURO - 0.7) return false;
    if (PILARES.some(p => Math.abs(p.u - u) < 1.4 && p.s > s - 2 && p.s < s + 2 + carro.rapidez * 0.35)) return false;
    return !transito.perto.some(o => {
      const { comprimento, largura, altura } = TIPOS[o.tipo];
      if (y > o.y + altura + 0.35) return false;
      const [seno, cosseno] = [Math.sin(o.rumo), Math.cos(o.rumo)];
      const [ds, du] = [s - o.s, u - o.u];
      const chega = Math.abs(o.v * cosseno - carro.rapidez) * 0.35;
      return Math.abs(ds * cosseno + du * seno) < comprimento / 2 + 0.8 + chega && Math.abs(du * cosseno - ds * seno) < largura / 2 + 0.6;
    });
  };
}

/** Persegue por ângulos, então não fica para trás por mais rápido que o carro ande. */
export class Perseguidora {
  readonly #vista: Vista = { volta: 0, distancia: 6, altura: 2.2, mira: 0.9, adiante: 0, desvio: 0.5, campo: 56 };
  #rumo = 0;
  #y = 0;
  #rola = 0;
  #puxa = 0;
  #antes = 0;
  #livre = 0;
  #s = 0;
  #tempo = 0;
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();

  /** Quanto do giro do jogador passaria do limite. */
  #sobra = 0;
  /** Quanto do giro do jogador cabe entre os carros e a mureta, de 0 a 1. */
  #cabe = 1;

  constructor(
    private readonly pista: Percurso,
    private readonly olhar?: Olhar,
    private readonly livre: (lugar: Lugar, y: number, carro: Carro) => boolean = () => true,
  ) {}

  cortar(carro: Carro, vista?: Vista): void {
    this.#rumo = carro.rumo;
    this.#y = carro.posicao.y;
    this.#rola = this.#puxa = this.#livre = this.#sobra = 0;
    this.#cabe = 1;
    this.#antes = carro.rapidez;
    this.#s = carro.lugar.s;
    if (vista) Object.assign(this.#vista, vista);
  }

  /** `alvo` e `rapidez` são os do carro desenhado neste quadro; abaixo de `piso` a câmera não desce. */
  mirar(camera: CameraJogo, alvo: Vector3, carro: Carro, vista: Vista, taxa: number, dt: number, piso = -Infinity, rapidez = carro.rapidez): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k], taxa, dt);
    // Fica entre o bico e a viagem: na derrapagem a lateral do carro aparece.
    const rumo = carro.rumo - carro.deriva * 0.62;
    // Vira depois do carro: na curva ele sai do centro e mostra o lado.
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-4.6 * dt));
    this.#y = aproximar(this.#y, alvo.y, carro.noAr ? 5 : 13, dt);
    // Numa queda a mola não pode deixar o carro sair do quadro.
    this.#y = limitar(this.#y, alvo.y - 1.15, alvo.y + 1.7);
    // O horizonte entorta com a curva: uns 4 graus no viaduto, 6 na esquina.
    this.#rola = aproximar(this.#rola, carro.noAr ? 0 : 0.105 * Math.tanh((carro.guinada * carro.rapidez) / 8), 3.6, dt);
    // Arrancada afasta a câmera; freada aproxima.
    if (dt > 0) {
      const empurra = limitar((rapidez - this.#antes) / dt / 30, -1, 1);
      this.#antes = rapidez;
      this.#puxa = aproximar(this.#puxa, empurra * 0.45, 3.2, dt);
    }

    const d = v.distancia + this.#puxa * limitar(v.distancia / 4, 0, 1);
    const a = this.#rumo + Math.PI + v.volta;
    const p = this.#posicao;
    const por = (giro: number) => p.set(alvo.x + Math.sin(a + giro) * d, this.#y + v.altura, alvo.z + Math.cos(a + giro) * d);
    por(this.#pedido(carro, d, por, dt));
    this.olhar?.aplicar(p, this.#olhar.copy(alvo).setY(this.#y + v.mira), alvo, 0);
    this.#caber(p, carro, dt);
    p.y = Math.max(p.y, piso);
    const o = this.#olhar.copy(alvo);
    o.x += Math.sin(this.#rumo) * v.adiante;
    o.z += Math.cos(this.#rumo) * v.adiante;
    o.y = misturar(this.#y, alvo.y, 0.6) + v.mira;
    const [dx, dz] = [o.x - p.x, o.z - p.z];
    const longe = Math.hypot(dx, dz) || 1;
    o.x += (dz / longe) * v.desvio;
    o.z -= (dx / longe) * v.desvio;
    // Acima de 100 mph o asfalto chega na lente.
    this.#tempo += dt;
    const treme = carro.noAr || carro.submerso ? 0 : 0.035 * degrau(CEM_MPH * 0.94, CEM_MPH * 1.35, carro.rapidez) * camera.intensidade;
    o.y += treme * ruido(this.#tempo * 13, 3.1);
    o.x += treme * 0.6 * ruido(this.#tempo * 11, 8.7);
    camera.mirar({ posicao: p, olhar: o, campo: v.campo, rolagem: this.#rola, taxa: Infinity }, dt);
  }

  /** Quanto o jogador gira a câmera, até onde a direita dele ainda é a da tela e não há nada no lugar da lente. */
  #pedido(carro: Carro, distancia: number, por: (giro: number) => Vector3, dt: number): number {
    const volta = this.olhar?.volta ?? 0;
    // O desvio também vira a lente: a conta é até para onde ela olha.
    const ja = giroCurto(carro.rumo, this.#rumo) + this.#vista.volta + this.#vista.desvio / distancia;
    const sobra = volta - limitar(volta, Math.min(0, -MAIOR_GIRO - ja), Math.max(0, MAIOR_GIRO - ja));
    // Aos poucos: a batida vira o carro de uma vez, e a lente não pode ir junto.
    this.#sobra = limitar(aproximar(this.#sobra, sobra, 9, dt), Math.min(0, volta), Math.max(0, volta));
    const pedido = volta - this.#sobra;
    let cabe = 1;
    for (; cabe > 0 && pedido; cabe -= 0.25) {
      const p = por(pedido * cabe);
      if (this.livre(this.pista.achar(p.x, p.z, carro.lugar.s), p.y, carro)) break;
    }
    this.#cabe = aproximar(this.#cabe, cabe, cabe < this.#cabe ? 7 : 1.5, dt);
    return pedido * this.#cabe;
  }

  /** Dentro das muretas e acima do chão e das pedras do rio. */
  #caber(p: Vector3, carro: Carro, dt: number): void {
    const { pista } = this;
    const lugar = pista.achar(p.x, p.z, Math.abs(this.#s - carro.lugar.s) > 40 ? carro.lugar.s : this.#s);
    this.#s = lugar.s;
    const limite = pista.meia(lugar.s) - 0.45;
    if (Math.abs(lugar.u) > limite) {
      const { y } = p;
      pista.ponto(lugar.s, Math.sign(lugar.u) * limite, p);
      p.y = y;
      lugar.u = Math.sign(lugar.u) * limite;
    }
    // Lombada entre a câmera e o carro também conta, para o chão não tampar.
    const noMeio = (lugar.s + carro.lugar.s) / 2;
    let chao = Math.max(pista.chao(lugar.s, lugar.u) + 0.55, pista.chao(noMeio, carro.lugar.u) + 0.45);
    if (naAgua(lugar.s)) {
      for (const { s, u, raio, alto } of PEDRAS_DO_LEITO) {
        // Em rampa, começando antes da pedra: a prumo, a lente daria um pulo.
        const perto = degrau(raio + 3.2, raio + 1, Math.hypot(lugar.s - s, lugar.u - u));
        chao = Math.max(chao, pista.chao(s, u) + (alto + 0.2) * perto);
      }
    }
    const falta = Math.max(0, chao - p.y);
    this.#livre = falta > this.#livre ? falta : aproximar(this.#livre, falta, 5, dt);
    p.y += this.#livre;
  }
}
