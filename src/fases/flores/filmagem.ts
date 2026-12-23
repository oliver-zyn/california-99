import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { degrau, limitar, misturar } from '../../motor/contas';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';
import { type Livre, Perseguidora, type Vista } from '../floresta/camera';
import { NEVOA } from './ceu';
import type { Lugar } from './mata';

export type Momento = 'abertura' | 'queda' | 'pouso' | 'corrida' | 'fim' | 'desmaio';

export const ABERTURA = 3.1;
/** Em que segundo a abertura troca de lugar. */
const CORTE_DA_ABERTURA = 1.75;
/** Metros por segundo: de braços abertos, solto e de cabeça. */
export const FREADA = 31;
export const QUEDA = 42;
export const MERGULHO = 62;
export const CORRER = 6.2;
export const DISPARAR = 9.3;
/** A cinemática do pouso, em segundos: os últimos metros no ar, deitado nas flores e se levantando. */
export const NO_AR = 1.1;
export const DEITADO = 0.8;
export const LEVANTA = 1.05;
export const POUSO = NO_AR + DEITADO + LEVANTA;
/** Já meio de pé: a câmera pula para as costas dele. */
const CORTE_DE_PE = 0.3;
/** Segundos com a última estrela na mão. */
export const NA_ESTRELA = 2.4;

const GRAU = Math.PI / 180;
/** Caindo, a câmera está quase em cima dele: girar mais que isto confundiria os lados. */
export const OLHAR_NA_QUEDA: LimitesDoOlhar = { lado: 35 * GRAU, cima: 10 * GRAU, baixo: 10 * GRAU };

/** Atrás de quem corre pela mata. */
export const ATRAS: Vista = { volta: 0, distancia: 2.3, altura: 1.5, mira: 1.14, desvio: 0.36, campo: 56 };

/** O que a câmera precisa saber da fase neste quadro. */
export interface Cena {
  momento: Momento;
  tempo: number;
  /** Centro do corpo no ar ou deitado; na corrida, o chão entre os pés. */
  corpo: Vector3;
  vel: Vector3;
  desce: number;
  rumo: number;
  ultima: Lugar;
  /** Tira a câmera de dentro do dirigível. */
  livrar(camera: Vector3): void;
  /** Até onde a câmera recua antes de um tronco. */
  livre: Livre;
  /** Tira a câmera de dentro do tronco em que ele encosta. */
  sairDoTronco(camera: Vector3): void;
}

/** Curva suave por valores marcados no tempo. */
function trilho(chaves: readonly (readonly [t: number, v: number])[], t: number): number {
  const ultima = chaves.length - 1;
  if (t <= chaves[0]![0]) return chaves[0]![1];
  if (t >= chaves[ultima]![0]) return chaves[ultima]![1];
  let i = 0;
  while (t > chaves[i + 1]![0]) i++;
  const [[t0, a], [t1, b]] = [chaves[i]!, chaves[i + 1]!];
  const rampa = (k: number) => {
    if (k === 0 || k === ultima) return 0;
    const [antes, depois] = [chaves[k - 1]!, chaves[k + 1]!];
    return (depois[1] - antes[1]) / (depois[0] - antes[0]);
  };
  const [h, u] = [t1 - t0, (t - t0) / (t1 - t0)];
  const [u2, u3] = [u * u, u * u * u];
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * rampa(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * rampa(i + 1);
}

/** Do alto até o peito, dali para trás da cabeça, rente às flores, e em volta até o lado. Tempo a partir da batida. */
const DISTANCIA = [[-1.1, 6], [-0.4, 4.2], [0, 2.7], [0.4, 1.6], [0.8, 1.5], [1.2, 1.9]] as const;
const SUBIDA = [[-1.1, 1.05], [0, 1.3], [0.35, 1.1], [0.7, 0.5], [1.1, 0.17]] as const;
const LADO = [[-1, 0], [0, 0.1], [0.5, 0.2], [0.8, 0.6], [1.2, 1.15]] as const;

/** De cima e de trás na queda, das costas na mata. Os outros ângulos são das cinemáticas. */
export class Filmagem {
  readonly #de = new Vector3();
  readonly #para = new Vector3();
  readonly #v = new Vector3();
  #plano = '';
  readonly #atras = new Perseguidora();
  readonly #vista: Vista = { ...ATRAS };
  /** Onde a câmera e o olhar estavam, a partir do corpo, quando o fim começou. */
  readonly #deAntes = new Vector3();
  readonly #paraAntes = new Vector3();
  #campo = 54;

  constructor(private readonly olhar: Olhar) {
    this.#atras.olhar = olhar;
  }

  /** Este plano começa agora: a câmera pula para ele. */
  #entrar(camera: CameraJogo, plano: string): void {
    if (this.#plano === plano) return;
    this.#plano = plano;
    camera.cortar();
  }

  filmar(camera: CameraJogo, c: Cena, dt: number): void {
    const { momento } = c;
    if (momento === 'abertura') return this.#abertura(camera, c, dt);
    if (momento === 'queda' || (momento === 'desmaio' && c.corpo.y > 4)) return this.#queda(camera, c, dt);
    if (momento === 'pouso') return this.#pouso(camera, c, dt);
    if (momento === 'fim') return this.#fim(camera, c, dt);
    this.#corrida(camera, c, dt);
  }

  #abertura(camera: CameraJogo, { corpo: { x, y, z }, tempo }: Cena, dt: number): void {
    if (tempo < CORTE_DA_ABERTURA) {
      // De baixo, contra o céu: o dirigível fica para trás e ele vem para a câmera.
      this.#entrar(camera, 'abertura');
      const k = degrau(-0.4, 3, tempo);
      const longe = misturar(23, 5, k);
      this.#de.set(x + 0.5 + k * 0.9, y - longe, z - 1.2 - k * 1.2);
      this.#para.set(x + 0.4, y, z + 0.4);
      return camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 58, rolagem: 0.5 - k * 0.9, taxa: Infinity }, dt);
    }
    // De lado, com o avião passando rente atrás dele.
    this.#entrar(camera, 'lado');
    const k = degrau(CORTE_DA_ABERTURA, ABERTURA + 0.4, tempo);
    this.#de.set(x + 1.5 - k * 0.5, y - 1.7 + k * 0.7, z + 2.3 - k * 0.4);
    this.#para.set(x - 0.3, y + 0.15, z);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 54, rolagem: 0.28 - k * 0.3, taxa: Infinity }, dt);
  }

  /** Atrás e acima dele: o corpo em cima e, embaixo, tudo o que ele vai encontrar. */
  #queda(camera: CameraJogo, c: Cena, dt: number): void {
    const { corpo: { x, y, z }, vel, desce, momento, tempo } = c;
    this.#entrar(camera, 'queda');
    const mergulha = degrau(QUEDA, MERGULHO, desce);
    // Quando o campo aparece ela recua devagar e mostra o que vem vindo.
    const longe = misturar(3.7, 5.2, degrau(NEVOA + 6, NEVOA - 90, y)) - mergulha * 0.3;
    this.#de.set(x - vel.x * 0.03, y + 0.83 * longe, z - 0.56 * longe - vel.z * 0.03);
    this.#para.set(x + 0.12 * longe - vel.x * 0.02, y - 0.08 * longe, z - 0.16 * longe - vel.z * 0.02);
    this.olhar.aplicar(this.#de, this.#para, c.corpo);
    if (momento === 'desmaio') this.#de.y += tempo * 5;
    c.livrar(this.#de);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 62 + mergulha * 13, rolagem: vel.x * 0.006, taxa: Infinity }, dt);
  }

  #pouso(camera: CameraJogo, { corpo: { x, y, z }, tempo }: Cena, dt: number): void {
    const t = tempo - NO_AR;
    const ergue = t - DEITADO;
    if (ergue < CORTE_DE_PE) {
      this.#entrar(camera, 'peito');
      const [longe, sobe, lado] = [trilho(DISTANCIA, t), trilho(SUBIDA, t), trilho(LADO, t)];
      // O peito dele fica no meio; quando se senta, o olhar sobe junto.
      const alto = 0.62 * degrau(0, 0.75, ergue);
      this.#para.set(x, y + 0.08 + alto + 0.18 * degrau(0.3, 0.8, t), z - 0.3 + 0.2 * degrau(0, 0.7, ergue));
      this.#de.copy(this.#para);
      this.#de.x += Math.cos(sobe) * Math.sin(lado) * longe;
      this.#de.y += Math.sin(sobe) * longe + alto * 0.3;
      this.#de.z -= Math.cos(sobe) * Math.cos(lado) * longe;
      // À esquerda do corpo, longe do painel.
      const foge = 0.09 * longe;
      this.#para.x += Math.cos(lado) * foge;
      this.#para.z += Math.sin(lado) * foge;
      return camera.mirar({ posicao: this.#de, olhar: this.#para, campo: misturar(62, 56, degrau(0, 0.8, t)), taxa: Infinity }, dt);
    }
    // Pelas costas, com a mata se fechando do outro lado. Acaba no lugar em que a câmera da corrida começa.
    this.#entrar(camera, 'de pe');
    const k = degrau(CORTE_DE_PE, LEVANTA, ergue);
    this.#de.set(x + 1.45 * (1 - k), misturar(1.05, ATRAS.altura, k), z - misturar(1.25, ATRAS.distancia, k));
    this.#para.set(x + misturar(0.2, ATRAS.desvio, k), misturar(0.85, ATRAS.mira, k), z);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: ATRAS.campo, taxa: Infinity }, dt);
  }

  #corrida(camera: CameraJogo, { corpo, vel, rumo, livre, sairDoTronco }: Cena, dt: number): void {
    const [atras, vista] = [this.#atras, this.#vista];
    if (this.#plano !== 'corrida') atras.cortar(corpo, rumo, ATRAS);
    this.#entrar(camera, 'corrida');
    const corre = degrau(CORRER, DISPARAR, Math.hypot(vel.x, vel.z));
    vista.distancia = ATRAS.distancia + 0.25 * corre;
    vista.campo = ATRAS.campo + 8 * corre;
    atras.mirar(camera, corpo, rumo, vista, { taxa: 3.5, taxaDoRumo: 5.5, taxaDaAltura: 6, livre, livrar: sairDoTronco, chao: () => 0 }, dt);
    this.#campo = atras.vista.campo;
    this.#deAntes.copy(atras.posicao).sub(corpo);
    this.#paraAntes.copy(atras.mira).sub(corpo);
  }

  #fim(camera: CameraJogo, { corpo, ultima, tempo }: Cena, dt: number): void {
    const { x, z } = corpo;
    // Sem corte: desliza das costas dele até a estrela caber ao lado.
    this.#plano = 'fim';
    const a = Math.atan2(ultima.x - x, ultima.z - z);
    // Bem de lado: a estrela é pequena e ficaria atrás da cabeça dele.
    this.#de.set(x - Math.sin(a) * 1.9 - Math.cos(a) * 1.15, 1.55, z - Math.cos(a) * 1.9 + Math.sin(a) * 1.15);
    this.#para.set(ultima.x + Math.cos(a) * 0.3, limitar(ultima.altura, 1, 1.4), ultima.z - Math.sin(a) * 0.3);
    const k = degrau(0, 0.9, tempo);
    this.#de.lerpVectors(this.#v.copy(this.#deAntes).add(corpo), this.#de, k);
    this.#para.lerpVectors(this.#v.copy(this.#paraAntes).add(corpo), this.#para, k);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: misturar(this.#campo, 52 - tempo * 3, k), taxa: Infinity }, dt);
  }
}
