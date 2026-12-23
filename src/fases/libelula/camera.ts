import { Vector3 } from 'three';
import { aproximar, Deslize, giroCurto, limitar, misturar } from '../../motor/contas';
import type { CameraJogo } from '../../motor/camera';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';

/** Onde a câmera fica em volta da libélula, em relação ao rumo dela. */
export interface Vista {
  /** Ângulo a partir das costas: 0 atrás, PI de frente, positivo passa pela direita de quem voa. */
  volta: number;
  distancia: number;
  /** Metros acima do lombo. */
  altura: number;
  /** Altura do ponto olhado. */
  mira: number;
  /** Metros que a libélula sai do centro da tela, para a direita. */
  desvio: number;
  campo: number;
  /** Quanto o horizonte acompanha a inclinação do voo. */
  gira: number;
  /** Câmera torta de propósito, em radianos. */
  torta: number;
}

export const DE_COSTAS: Vista = { volta: 0, distancia: 3.95, altura: 1.6, mira: 1.06, desvio: 0, campo: 56, gira: 0.45, torta: 0 };

const GRAU = Math.PI / 180;
/** Somado ao que a câmera e o corpo já viram na curva, ainda fica abaixo de 90°: direita é sempre a direita da tela. */
export const OLHAR_NO_VOO: LimitesDoOlhar = { lado: 60 * GRAU, cima: 14 * GRAU, baixo: 22 * GRAU };

/** Metros até a parede em que a lente já encosta. */
const RENTE = 0.55;
/** Metros à frente em que o giro procura parede: a 40 m/s, menos que isto não dá tempo de recolher. */
const ADIANTE = [0, 7, 14] as const;

/** Metros livres em volta de um ponto que está `adiante` de quem voa. */
export type Livre = (p: Vector3, adiante: number) => number;

export class CameraDeVoo {
  readonly vista: Vista = { ...DE_COSTAS };
  #rumo = 0;
  #rolagem = 0;
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();
  readonly #raio = new Vector3();
  readonly #prova = new Vector3();
  readonly #deLado = new Vector3();
  readonly #miraDeLado = new Vector3();
  #aperto = 1;
  /** Quanto do giro do jogador cabe entre as paredes, de 0 a 1. */
  readonly #cede = new Deslize(1);
  /** Depois do corte, o primeiro quadro já nasce no lugar certo, sem deslizar. */
  #cortou = true;

  cortar(rumo: number, vista: Vista = DE_COSTAS): void {
    Object.assign(this.vista, vista);
    this.#rumo = rumo;
    this.#cortou = true;
    this.#cede.parar(1);
  }

  /** Quanto do braço cabe antes de encostar numa parede. */
  #cabe(alvo: Vector3, raio: Vector3, livre: Livre, adiante = 0): number {
    const p = this.#prova;
    const [x, z] = [Math.sin(this.#rumo) * adiante, Math.cos(this.#rumo) * adiante];
    for (let k = 0.3; k <= 1.001; k += 0.1) {
      p.copy(alvo).addScaledVector(raio, k);
      p.x += x;
      p.z += z;
      if (livre(p, adiante) <= RENTE) return Math.max(0.3, k - 0.1);
    }
    return 1;
  }

  /** De 0 a 1, quanto do giro deixa a câmera longe dele, contando com a parede que vem. */
  #quantoGira(olhar: Olhar, alvo: Vector3, livre: Livre): number {
    const [olho, mira] = [this.#deLado, this.#miraDeLado];
    for (let parte = 1; parte > 0; parte -= 0.25) {
      olho.copy(alvo).add(this.#raio);
      olhar.aplicar(olho, mira.copy(this.#olhar), alvo, olhar.volta * parte);
      olho.sub(alvo);
      if (ADIANTE.every(adiante => this.#cabe(alvo, olho, livre, adiante) > 0.75)) return parte;
    }
    return 0;
  }

  mirar(
    camera: CameraJogo,
    alvo: Vector3,
    rumo: number,
    rolagem: number,
    vista: Vista,
    { taxa = 3.2, livre, olhar }: { taxa?: number; livre?: Livre; olhar?: Olhar },
    dt: number,
  ): void {
    const v = this.vista;
    for (const k of ['distancia', 'altura', 'mira', 'desvio', 'campo', 'gira', 'torta'] as const) v[k] = aproximar(v[k], vista[k], taxa, dt);
    v.volta = aproximar(v.volta, vista.volta, taxa * 0.8, dt);
    this.#rumo += giroCurto(this.#rumo, rumo) * (1 - Math.exp(-6.5 * dt));
    const vira = -rolagem * v.gira * Math.cos(v.volta);
    this.#rolagem = this.#cortou ? vira : aproximar(this.#rolagem, vira, 7, dt);

    const a = this.#rumo + Math.PI + v.volta;
    const raio = this.#raio.set(Math.sin(a) * v.distancia, v.altura, Math.cos(a) * v.distancia);
    const mira = this.#olhar.copy(alvo);
    mira.y += v.mira;
    mira.x -= Math.cos(a) * v.desvio;
    mira.z += Math.sin(a) * v.desvio;
    const p = this.#posicao.copy(alvo).add(raio);
    if (olhar && (olhar.volta || olhar.altura)) {
      const gira = livre ? this.#quantoGira(olhar, alvo, livre) : 1;
      olhar.aplicar(p, mira, alvo, olhar.volta * this.#cede.passo(gira, gira < this.#cede.valor ? 6 : 2, dt));
      raio.subVectors(p, alvo);
    }
    // Parede entre a câmera e a libélula: chega mais perto em vez de atravessar.
    const cabe = livre ? this.#cabe(alvo, raio, livre) : 1;
    this.#aperto = this.#cortou ? cabe : aproximar(this.#aperto, cabe, cabe < this.#aperto ? 22 : 2.5, dt);
    this.#cortou = false;
    p.copy(alvo).addScaledVector(raio, this.#aperto);
    camera.mirar({ posicao: p, olhar: mira, campo: misturar(v.campo + 6, v.campo, limitar(this.#aperto, 0, 1)), rolagem: this.#rolagem + v.torta, taxa: Infinity }, dt);
  }
}
