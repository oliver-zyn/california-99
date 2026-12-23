import { Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';
import type { Fundo } from './fundo';

export interface Vista {
  /** Ângulo em volta do jogador, a partir das costas. */
  volta: number;
  distancia: number;
  altura: number;
  /** Quanto o jogador sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
  /** Metros à frente do quadril, no rumo do corpo, em que a lente mira. */
  adiante?: number;
}

/** Eixo do corpo do tubarão, do rabo ao focinho. */
export interface Eixo {
  posicao: Vector3;
  frente: Vector3;
}

const CORPO_DO_TUBARAO = 1.7;
const RAIO_DA_LENTE = 0.42;
const MAIS_ALTO = -0.75;
const PERTO_DEMAIS = 0.12;
const LONGE_DA_PERNA = 0.85;
/** Radianos para cada lado em que a câmera procura a pedra que vem. */
const ESPIA = 0.35;
/** Radianos que ela sai das costas dele para contornar a pedra. */
const CONTORNO = 0.5;

const GRAU = Math.PI / 180;
/** Dentro d'água: menos que a pé, porque o corpo já vira para todo lado. */
export const OLHAR_NO_NADO: LimitesDoOlhar = { lado: 60 * GRAU, cima: 14 * GRAU, baixo: 22 * GRAU };
/** Na onda a parede fecha um lado e a espuma o outro. */
export const OLHAR_NA_ONDA: LimitesDoOlhar = { lado: 26 * GRAU, cima: 6 * GRAU, baixo: 12 * GRAU };
/** Somados a curva do corpo, a pedra e o olhar: abaixo de 90°, direita é sempre a direita da tela. */
const MAIOR_GIRO = 74 * GRAU;
/** Metros que podem faltar no lugar para onde o jogador gira a lente, até ela ter de girar menos. */
const APERTO_NO_GIRO = 1.1;

/** Câmera que nada atrás do jogador. Encurta a distância quando há pedra no caminho. */
export class Mergulhadora {
  readonly #vista: Required<Vista> = { volta: 0.5, distancia: 3.4, altura: 0.9, desvio: 0.5, campo: 60, adiante: 0 };
  #rumo = 0;
  #subida = 0;
  #rolagem = 0;
  /** Quanto da distância está livre, de 0 a 1. */
  #folga = 1;
  /** Metros que a lente está saindo de cima das pernas dele. */
  #aperto = 0;
  /** Quanto a lente deu a volta para fugir da pedra. */
  #contorno = 0;
  readonly posicao = new Vector3();
  readonly #olhar = new Vector3();
  /** Quanto a lente já saiu do caminho do tubarão. */
  readonly #desvio = new Vector3();
  /** Radianos que o jogador girou, sem passar para a frente dele. */
  #giro = 0;
  /** Quanto do olhar do jogador cabe entre as pedras, de 0 a 1. */
  #cabe = 1;

  constructor(
    private readonly fundo: Fundo,
    private readonly olhar?: Olhar,
  ) {}

  /** O próximo `mirar` já começa em `vista`, sem deslizar até ela. */
  cortar(rumo: number, subida = 0, vista?: Vista): void {
    if (vista) Object.assign(this.#vista, { adiante: 0 }, vista);
    this.#desvio.set(0, 0, 0);
    this.#rumo = rumo;
    this.#subida = subida;
    this.#rolagem = 0;
    this.#folga = 1;
    this.#aperto = this.#contorno = this.#giro = 0;
    this.#cabe = 1;
  }

  /** Onde a lente ficaria se nada atrapalhasse, `mais` radianos além da vista pedida. */
  #lugar(mais: number, alvo: Vector3, p: Vector3): Vector3 {
    const v = this.#vista;
    const a = this.#rumo + Math.PI + v.volta + mais;
    const plano = Math.cos(this.#subida * 0.8) * v.distancia;
    p.set(alvo.x + Math.sin(a) * plano, alvo.y + v.altura - Math.sin(this.#subida * 0.8) * v.distancia, alvo.z + Math.cos(a) * plano);
    if (this.olhar && this.#cabe > 0) {
      this.olhar.aplicar(girada.copy(p), alvo, alvo, this.#giro);
      p.lerp(girada, this.#cabe);
    }
    p.y = Math.min(p.y, MAIS_ALTO);
    return p;
  }

  /** O olhar do jogador, menos o que poria a lente na pedra ou de frente para ele. */
  #girar(alvo: Vector3, rumo: number, dt: number): void {
    const ja = giroCurto(rumo, this.#rumo) + this.#vista.volta + this.#contorno;
    const pedido = limitar(this.olhar?.volta ?? 0, Math.min(0, -MAIOR_GIRO - ja), Math.max(0, MAIOR_GIRO - ja));
    this.#giro = pedido;
    const foi = this.#cabe;
    let cabe = 1;
    for (; cabe > 0 && (pedido || this.olhar?.altura); cabe -= 0.25) {
      this.#cabe = cabe;
      const p = this.#lugar(this.#contorno, alvo, prova);
      if (this.fundo.alcance(alvo, p, RAIO_DA_LENTE) * p.distanceTo(alvo) > this.#vista.distancia - APERTO_NO_GIRO) break;
    }
    this.#cabe = aproximar(foi, cabe, cabe < foi ? 7 : 2.2, dt);
  }

  /** Quanto estaria livre se a lente estivesse `mais` radianos ao lado. Na fenda a parede é sempre rente: não conta. */
  #aoLado(mais: number, alvo: Vector3): number {
    return this.fundo.fecha(alvo.z) > 0 ? 1 : this.fundo.alcance(alvo, this.#lugar(this.#contorno + mais, alvo, prova), RAIO_DA_LENTE);
  }

  /** Com pedra chegando atrás da lente, para que lado dar a volta antes de precisar encurtar. */
  #desviar(alvo: Vector3): number {
    // Na fenda não há para onde ir, e a parede rente é o quadro.
    if (this.fundo.fecha(alvo.z) > 0) return 0;
    const cabe = (mais: number) => this.fundo.alcance(alvo, this.#lugar(mais, alvo, prova), RAIO_DA_LENTE + 0.3);
    let [melhor, quanto] = [0, cabe(0)];
    if (quanto > 0.95) return 0;
    for (const mais of this.#contorno < 0 ? [-CONTORNO, CONTORNO] : [CONTORNO, -CONTORNO]) {
      const k = cabe(mais);
      if (k > quanto + 0.15) [melhor, quanto] = [mais, k];
    }
    return melhor;
  }

  mirar(camera: CameraJogo, alvo: Vector3, rumo: number, subida: number, rolagem: number, vista: Vista, dt: number, tubarao?: Eixo): void {
    const v = this.#vista;
    for (const k of Object.keys(v) as (keyof Vista)[]) v[k] = aproximar(v[k], vista[k] ?? 0, 2.2, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-5 * dt));
    this.#subida = aproximar(this.#subida, subida, 3, dt);
    this.#rolagem = aproximar(this.#rolagem, rolagem, 4, dt);

    this.#contorno = aproximar(this.#contorno, this.#desviar(alvo), 2.2, dt);
    this.#girar(alvo, rumo, dt);
    const p = this.#lugar(this.#contorno, alvo, this.posicao);
    // Encurta antes de a pedra ao lado entrar na frente, estica devagar: nunca a atravessa nem fica pulando.
    const livre = this.fundo.alcance(alvo, p, RAIO_DA_LENTE);
    const logo = Math.min(livre, this.#aoLado(-ESPIA, alvo), this.#aoLado(ESPIA, alvo));
    this.#folga = Math.min(livre, aproximar(this.#folga, logo, logo < this.#folga ? 7 : 2.2, dt));
    // Colada no jogador, a lente ainda cabe na bola livre em volta dele.
    p.lerpVectors(alvo, p, Math.max(this.#folga, PERTO_DEMAIS / p.distanceTo(alvo)));
    // Encurtada, a lente iria parar entre as botas: sai para cima e para o lado das pernas esticadas.
    const deitado = Math.cos(subida);
    perna.set(-Math.sin(rumo) * deitado, -Math.sin(subida), -Math.cos(rumo) * deitado);
    sai.copy(p).sub(alvo);
    sai.addScaledVector(perna, -limitar(sai.dot(perna), 0, 1.25));
    sai.y += 0.25;
    const daPerna = sai.length();
    this.#aperto = aproximar(this.#aperto, Math.max(0, LONGE_DA_PERNA - daPerna), 14, dt);
    if (this.#aperto > 0.01) {
      p.addScaledVector(sai, this.#aperto / Math.max(daPerna, 0.1));
      p.y = Math.min(p.y, MAIS_ALTO);
      p.lerpVectors(alvo, p, this.fundo.alcance(alvo, p, RAIO_DA_LENTE));
    }

    // O tubarão que passa rente empurra a câmera para o lado, em vez de atravessá-la.
    sai.set(0, 0, 0);
    if (tubarao) {
      sai.copy(p).sub(tubarao.posicao);
      sai.addScaledVector(tubarao.frente, -limitar(sai.dot(tubarao.frente), -2.6, 2.6));
      const perto = sai.length();
      sai.multiplyScalar(perto < CORPO_DO_TUBARAO ? (CORPO_DO_TUBARAO - perto) / Math.max(perto, 0.1) : 0);
    }
    this.#desvio.lerp(sai, 1 - Math.exp(-(sai.lengthSq() > this.#desvio.lengthSq() ? 22 : 3) * dt));
    if (this.#desvio.lengthSq() > 1e-4) {
      p.add(this.#desvio);
      p.lerpVectors(alvo, p, this.fundo.alcance(alvo, p, RAIO_DA_LENTE));
    }

    // Girada, mirar longe à frente o tiraria do quadro.
    const adiante = v.adiante * Math.cos(this.#giro * this.#cabe * 1.3);
    const plano = Math.cos(this.#subida);
    this.#olhar.copy(alvo).add(perna.set(Math.sin(rumo) * plano, Math.sin(this.#subida), Math.cos(rumo) * plano).multiplyScalar(adiante));
    const [dx, dz] = [alvo.x - p.x, alvo.z - p.z];
    const d = Math.hypot(dx, dz) || 1;
    // De muito perto, o mesmo desvio viraria a câmera de lado.
    const desvio = v.desvio * limitar(d / 1.6, 0, 1);
    this.#olhar.x += (dz / d) * desvio;
    this.#olhar.z -= (dx / d) * desvio;
    camera.mirar({ posicao: p, olhar: this.#olhar, campo: v.campo, rolagem: this.#rolagem, taxa: Infinity }, dt);
  }
}

const sai = new Vector3();
const perna = new Vector3();
const prova = new Vector3();
const girada = new Vector3();
