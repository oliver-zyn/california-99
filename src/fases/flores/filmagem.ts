import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { NEVOA, PLANOS } from './ceu';
import { type Lugar, SOSSEGO } from './mata';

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
/** Segundos deitado nas flores, e quanto leva para ficar de pé. */
export const DEITADO = 2.9;
export const LEVANTA = 1.55;
/** Já meio de pé: a câmera pula para as costas dele. */
const CORTE_DE_PE = 0.6;
/** Segundos de frente para ele quando começa a andar, e da volta até as costas. */
const DE_FRENTE = 2.1;
const VOLTA = 1.5;

/** Quanto a câmera está na frente dele neste segundo da corrida: 1 de frente, 0 às costas. */
const deFrente = (tempo: number) => 1 - degrau(DE_FRENTE, DE_FRENTE + VOLTA, tempo);
/** O lado direito da tela, visto por quem corre: -1 com a câmera na frente dele, 1 com ela às costas. */
export const ladoDaTela = (tempo: number): number => Math.cos(Math.PI * deFrente(tempo));

/** O que a câmera precisa saber da fase neste quadro. */
export interface Cena {
  momento: Momento;
  tempo: number;
  /** Centro do corpo no ar ou deitado; na corrida, o chão entre os pés. */
  corpo: Vector3;
  vel: Vector3;
  desce: number;
  /** Segundos até bater no chão, contados do começo do pouso. */
  dura: number;
  rumo: number;
  ultima: Lugar;
  /** Tira a câmera de dentro de dirigível ou tronco. */
  livrar(camera: Vector3): void;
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
const DISTANCIA = [[-2.6, 6.4], [-1.1, 5.2], [0, 2.9], [0.75, 1.5], [1.4, 1.4], [2, 1.5], [2.9, 1.9], [3.6, 2.3]] as const;
const SUBIDA = [[-2.6, 0.98], [-1.1, 1.25], [0, 1.32], [0.75, 1.12], [1.4, 0.6], [2, 0.17], [2.9, 0.14], [3.6, 0.16]] as const;
const LADO = [[-1, 0], [0, 0.1], [1.4, 0.16], [2, 0.3], [2.9, 1.15], [3.6, 1.45]] as const;

/** Corridas de lado e de frente em que a câmera sai das costas dele. */
const emSossego = (z: number) => degrau(SOSSEGO.de, SOSSEGO.de + 5, z) * (1 - degrau(SOSSEGO.ate - 1, SOSSEGO.ate + 6, z));

/** Todos os planos da fase. Cada corte acontece onde não há perigo por perto. */
export class Filmagem {
  readonly #de = new Vector3();
  readonly #para = new Vector3();
  readonly #v = new Vector3();
  #plano = '';
  #rumo = 0;
  /** Desvio dos troncos, que entra e sai devagar. */
  readonly #desvio = new Vector3();
  /** Onde a câmera e o olhar estavam, a partir do corpo, quando o fim começou. */
  readonly #deAntes = new Vector3();
  readonly #paraAntes = new Vector3();
  #campo = 54;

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
  #deCima({ corpo: { x, y, z }, vel }: Cena, longe: number, perigo: number): void {
    this.#de.set(x - vel.x * 0.03, y + 0.83 * longe, z - 0.56 * longe - vel.z * 0.03);
    this.#para.set(x + 0.12 * longe - vel.x * 0.02, y - 0.08 * longe * perigo, z - 0.16 * longe * perigo - vel.z * 0.02);
  }

  #queda(camera: CameraJogo, c: Cena, dt: number): void {
    const { corpo, vel, desce, momento, tempo } = c;
    const { x, y, z } = corpo;
    const mergulha = degrau(QUEDA, MERGULHO, desce);
    const rolagem = vel.x * 0.006;
    const { rosto, costas } = PLANOS;
    if (momento === 'queda' && y < rosto.de && y > rosto.ate) {
      this.#entrar(camera, 'rosto');
      const k = (rosto.de - y) / (rosto.de - rosto.ate);
      this.#de.set(x + 1.05 - k * 0.5, y - 1.25 + k * 0.5, z + 1.9 - k * 0.15);
      this.#para.set(x - 0.12, y + 0.12, z + 0.25);
      return camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 54, rolagem: rolagem - 0.2 + k * 0.3, taxa: Infinity }, dt);
    }
    if (momento === 'queda' && y < costas.de && y > costas.ate) {
      this.#entrar(camera, 'costas');
      const k = (costas.de - y) / (costas.de - costas.ate);
      this.#de.set(x - 0.25, y + 1.75 - k * 0.25, z - 0.3);
      this.#para.set(x - 0.2, y, z + 0.02);
      return camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 60, rolagem, taxa: Infinity }, dt);
    }
    const noChao = y < NEVOA;
    this.#entrar(camera, noChao ? 'chao' : 'alto');
    // Ao sair da névoa a câmera está no peito; dali ela se afasta e mostra o campo que vem vindo.
    const abre = noChao ? degrau(NEVOA + 6, NEVOA - 62, y) : 1;
    const longe = (noChao ? misturar(2.5, 6.4, abre) : 3.7) - mergulha * 0.3;
    this.#deCima(c, longe, abre);
    if (momento === 'desmaio') this.#de.y += tempo * 5;
    c.livrar(this.#de);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 62 + mergulha * 13, rolagem, taxa: Infinity }, dt);
  }

  #pouso(camera: CameraJogo, c: Cena, dt: number): void {
    const { corpo: { x, y, z }, tempo, dura } = c;
    const t = tempo - dura;
    const ergue = t - DEITADO;
    if (ergue < CORTE_DE_PE) {
      const [longe, sobe, lado] = [trilho(DISTANCIA, t), trilho(SUBIDA, t), trilho(LADO, t)];
      // O peito dele fica no meio; quando se senta, o olhar sobe junto.
      const alto = 0.62 * degrau(0, 1.1, ergue);
      this.#para.set(x, y + 0.08 + alto + 0.18 * degrau(1, 2, t), z - 0.3 + 0.2 * degrau(0, 1, ergue));
      this.#v.copy(this.#para);
      this.#v.x += Math.cos(sobe) * Math.sin(lado) * longe;
      this.#v.y += Math.sin(sobe) * longe + alto * 0.3;
      this.#v.z -= Math.cos(sobe) * Math.cos(lado) * longe;
      // À esquerda do corpo, longe do painel.
      const foge = 0.09 * longe;
      this.#para.x += Math.cos(lado) * foge;
      this.#para.z += Math.sin(lado) * foge;
      const solta = degrau(0, 0.9, tempo);
      if (solta < 1) {
        const [px, py, pz] = this.#para.toArray();
        this.#deCima(c, 6.4, 1);
        this.#v.lerpVectors(this.#de, this.#v, solta);
        this.#para.set(misturar(this.#para.x, px, solta), misturar(this.#para.y, py, solta), misturar(this.#para.z, pz, solta));
      }
      this.#entrar(camera, 'chao');
      return camera.mirar({ posicao: this.#v, olhar: this.#para, campo: misturar(62, 56, degrau(0, 1.4, t)), taxa: Infinity }, dt);
    }
    // Pelas costas, com a mata se fechando do outro lado.
    this.#entrar(camera, 'de pe');
    const k = degrau(CORTE_DE_PE, LEVANTA + 0.4, ergue);
    this.#de.set(x + 1.45 - k * 0.2, 1.05 + k * 0.3, z - 1.25 + k * 0.1);
    this.#para.set(x + 0.2, 0.85 + k * 0.32, z + 0.15);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: 54, taxa: Infinity }, dt);
  }

  #corrida(camera: CameraJogo, c: Cena, dt: number): void {
    const { corpo: { x, y, z }, tempo, vel, rumo, momento } = c;
    const comeco = this.#plano !== 'corrida';
    if (comeco) {
      this.#rumo = rumo;
      this.#desvio.set(0, 0, 0);
    }
    this.#entrar(camera, 'corrida');
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-5.5 * dt));
    // De frente enquanto ele começa a andar; depois a câmera dá a volta até as costas.
    const frente = momento === 'corrida' ? deFrente(tempo) : 0;
    const lado = emSossego(z) * (1 - frente);
    const corre = degrau(CORRER, DISPARAR, Math.hypot(vel.x, vel.z));
    const volta = misturar(0.14, Math.PI + 0.34, frente) + lado * 1.3;
    const longe = misturar(misturar(2.2, 2.45, corre), 1.75, Math.max(frente, lado * 0.8)) + 0.35 * Math.sin(Math.PI * frente);
    const altura = misturar(misturar(1.42, 1.5, corre), 1.2, Math.max(frente, lado));
    const mira = misturar(1.04, 1.2, Math.max(frente, lado));
    const a = this.#rumo + Math.PI + volta;
    this.#de.set(x + Math.sin(a) * longe, y * 0.6 + altura, z + Math.cos(a) * longe);
    this.#v.copy(this.#de);
    c.livrar(this.#v);
    this.#desvio.lerp(this.#v.sub(this.#de), 1 - Math.exp(-11 * dt));
    this.#de.add(this.#desvio);
    this.#para.set(x, y * 0.6 + mira, z);
    // Mirar à esquerda do jogador põe o jogador à direita, longe do painel.
    const [dx, dz] = [this.#para.x - this.#de.x, this.#para.z - this.#de.z];
    const d = Math.hypot(dx, dz) || 1;
    const desvio = misturar(0.42, 0.2, frente);
    this.#para.x += (dz / d) * desvio;
    this.#para.z -= (dx / d) * desvio;
    this.#campo = 54 + corre * 8;
    this.#deAntes.copy(this.#de).sub(c.corpo);
    this.#paraAntes.copy(this.#para).sub(c.corpo);
    camera.mirar({ posicao: this.#de, olhar: this.#para, campo: this.#campo, taxa: Infinity }, dt);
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
