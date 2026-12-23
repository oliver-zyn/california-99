import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { ruido } from '../../motor/sorteio';
import type { Carro } from './carro';
import { COLINA, CRUZAMENTO, CRUZAMENTOS, LADEIRAS, NIVEL_DO_RIO, PARQUE, type Percurso, RIO, SAIDA, SALTO, SEM_SAIDA } from './percurso';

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

/**
 * Logo atrás do carro e abaixo dele: a traseira inteira voa no alto do quadro, com a rua lá embaixo. Mais à frente que isto a
 * lente fica debaixo do assoalho, e só aparecem os pneus no preto.
 */
const POR_BAIXO: Vista = { volta: 0, distancia: 4.2, altura: -0.6, mira: 0.35, adiante: 1, desvio: 0.5, campo: 64 };
/** Rente ao asfalto, ao lado da roda de trás. */
const RODA: Vista = { volta: 0.44, distancia: 3.9, altura: 0.66, mira: 0.74, adiante: 1, desvio: 0, campo: 58 };
/** De lado e na altura da água: o carro cai, espirra e some até a borda das portas. */
const NA_AGUA: Vista = { volta: 0.8, distancia: 5, altura: 0.75, mira: 0.7, adiante: 0.8, desvio: 0, campo: 54 };
/** Quase de trás e um pouco alta: as pedras do leito aparecem antes de chegar nelas. */
const NO_FUNDO: Vista = { volta: 0.3, distancia: 5.3, altura: 1.95, mira: 1.35, adiante: 0, desvio: 0.75, campo: 58 };
/** Enquanto o carro está raso a lente fica mais baixa, para a superfície não cortar o quadro. */
const noFundo = (carro: Carro): Vista => ({ ...NO_FUNDO, altura: limitar(NIVEL_DO_RIO - 0.75 - carro.posicao.y, 0.7, NO_FUNDO.altura) });
/** De baixo, contra o céu, com a rosquinha na frente. */
const NA_ROSQUINHA: Vista = { volta: 0, distancia: 7.6, altura: 0.7, mira: 1.7, adiante: 0, desvio: 0.2, campo: 62 };

export type Plano = 'corrida' | 'salto' | 'roda' | 'agua' | 'fundo';
/** Do cruzamento de onde o carro salta por cima da câmera. */
const SALTO_DA_LADEIRA = CRUZAMENTOS[3]! + CRUZAMENTO;
/** Folga embaixo do carro para a câmera caber ali. */
const CABE = 1.75;

/** Escolhe de onde filmar. Só corta com a pista livre adiante, sempre olhando para onde o carro vai. */
export class Planos {
  atual: Plano = 'corrida';
  /** Segundos desde o último corte. */
  tempo = 9;
  readonly #feitos = new Set<string>();
  /** Pressa do plano do salto: num voo curto a câmera recua antes. */
  #pressa = 1;

  constructor(private readonly pista: Percurso) {}

  /** O jogador voltou para a pista ou a corrida começou: câmera de corrida. */
  voltar(): void {
    this.atual = 'corrida';
    this.tempo = 9;
  }

  /** Devolve a vista de agora e se este quadro começa um plano novo. */
  escolher(carro: Carro, dt: number): { vista: Vista; taxa: number; corte: Vista | null; piso: number } {
    this.tempo += dt;
    const antes = this.atual;
    const corte = this.#decidir(carro);
    if (this.atual !== antes) this.tempo = 0;
    const { vista, taxa } = this.#vista(carro);
    // A água só engole a lente no corte para o fundo.
    return { vista, taxa, corte, piso: this.atual === 'agua' ? NIVEL_DO_RIO + 0.5 : -Infinity };
  }

  #uma(nome: string): boolean {
    if (this.#feitos.has(nome)) return false;
    this.#feitos.add(nome);
    return true;
  }

  #decidir(carro: Carro): Vista | null {
    const { noAr, submerso, rapidez, lugar: { s } } = carro;
    const por = (plano: Plano, vista: Vista): Vista => {
      this.atual = plano;
      return vista;
    };
    switch (this.atual) {
      case 'corrida': {
        if (submerso) return por('fundo', noFundo(carro));
        if (noAr && s > RIO - 6 && s < RIO + 12) return por('agua', NA_AGUA);
        // Logo atrás do carro o chão já tem de ter acabado; mais para trás, onde fica a lente, `#caber` a levanta.
        const folga = carro.posicao.y - Math.max(this.pista.chao(s - 1, carro.lugar.u), this.pista.chao(s - 2.6, carro.lugar.u));
        const reto = Math.abs(giroCurto(this.pista.rumo(s), carro.rumo)) < 0.3;
        // O voo precisa durar o bastante para a câmera recuar e subir.
        if (noAr && folga > CABE && rapidez > 24 && reto && carro.faltaParaPousar > 0.95) {
          const onde = s > SALTO && s < SALTO + 16 ? 'viaduto' : s > SALTO_DA_LADEIRA && s < SALTO_DA_LADEIRA + 18 ? 'ladeira' : null;
          if (onde && this.#uma(onde)) {
            this.#pressa = Math.max(1, 1.75 / carro.faltaParaPousar);
            return por('salto', POR_BAIXO);
          }
        }
        // Passados os cavaletes, a rua do parque não tem mais nada no caminho.
        if (!noAr && s > SEM_SAIDA + 9 && s < SEM_SAIDA + 27 && rapidez > 20 && reto && this.#uma('roda')) return por('roda', RODA);
        return null;
      }
      case 'salto':
        // Emenda na câmera de corrida deslizando, sem outro corte.
        if (!noAr) this.atual = 'corrida';
        return null;
      case 'roda':
        if (noAr && s > RIO - 6) return por('agua', NA_AGUA);
        if (submerso) return por('fundo', noFundo(carro));
        // Quem freia ou bate ali volta a ver a rua de cima.
        if (this.tempo > 0.8 && rapidez < 14) this.atual = 'corrida';
        return null;
      case 'agua':
        // O carro some na água antes de a lente ir atrás dele.
        if (this.tempo > 0.75 && submerso && carro.posicao.y < NIVEL_DO_RIO - 1.9) return por('fundo', noFundo(carro));
        if (this.tempo > 0.75 && !noAr && !submerso) this.atual = 'corrida';
        return null;
      case 'fundo':
        if (!submerso) this.atual = 'corrida';
        return null;
    }
  }

  #vista(carro: Carro): { vista: Vista; taxa: number } {
    const { noAr, tempoNoAr, velocidade, lugar: { s } } = carro;
    const corrida = vistaDeCorrida(carro);
    switch (this.atual) {
      case 'fundo': return { vista: noFundo(carro), taxa: 4 };
      case 'agua': return { vista: NA_AGUA, taxa: 4 };
      case 'roda': return { vista: RODA, taxa: 4 };
      case 'salto': {
        // Primeiro recua por baixo, depois sobe: a lente nunca atravessa a carroceria.
        const t = this.tempo * this.#pressa;
        const [recua, sobe] = [degrau(0.3, 0.85, t), degrau(0.68, 1.3, t)];
        const { distancia, altura, mira, adiante, desvio, campo } = POR_BAIXO;
        return {
          vista: {
            volta: 0, distancia: misturar(distancia, 4.8, recua), altura: misturar(altura, 2.3, sobe), mira: misturar(mira, 0.4, sobe),
            adiante: misturar(adiante, 0, sobe), desvio: misturar(desvio, corrida.desvio, sobe), campo: misturar(campo, corrida.campo, sobe),
          },
          taxa: 60,
        };
      }
      case 'corrida':
    }
    if (noAr && s >= SAIDA - 4 && s < COLINA) return { vista: NA_ROSQUINHA, taxa: 7 };
    if (noAr && tempoNoAr > 0.12) {
      // Sobe rente ao chão; na queda, a câmera sobe e mostra onde o carro vai pousar.
      const cai = degrau(1, -9, velocidade.y);
      return { vista: { ...corrida, distancia: corrida.distancia + 0.4, altura: misturar(0.55, 2.7, cai), mira: misturar(1, 0.35, cai) }, taxa: 5 };
    }
    if (s > PARQUE + 20 && s < RIO) corrida.volta = 0.3;
    // Na subida ela balança para os lados e mostra a lateral.
    else if (s > COLINA + 40) corrida.volta = 0.2 * Math.sin((s - COLINA) / 70);
    return { vista: corrida, taxa: s > SALTO && s < LADEIRAS + 600 ? 4.6 : 3.4 };
  }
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

  constructor(private readonly pista: Percurso) {}

  cortar(carro: Carro, vista?: Vista): void {
    this.#rumo = carro.rumo;
    this.#y = carro.posicao.y;
    this.#rola = this.#puxa = this.#livre = 0;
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

    const a = this.#rumo + Math.PI + v.volta;
    const d = v.distancia + this.#puxa * limitar(v.distancia / 4, 0, 1);
    const p = this.#posicao.set(alvo.x + Math.sin(a) * d, this.#y + v.altura, alvo.z + Math.cos(a) * d);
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

  /** Dentro das muretas e acima do chão. */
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
    const chao = Math.max(pista.chao(lugar.s, lugar.u) + 0.55, pista.chao(noMeio, carro.lugar.u) + 0.45);
    const falta = Math.max(0, chao - p.y);
    this.#livre = falta > this.#livre ? falta : aproximar(this.#livre, falta, 5, dt);
    p.y += this.#livre;
  }
}
