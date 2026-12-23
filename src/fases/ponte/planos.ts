import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import { aproximar, limitar } from '../../motor/contas';
import type { LimitesDoOlhar, Olhar } from '../../motor/olhar';

/** Lugar da câmera em volta do jogador. Ângulos em radianos, o resto em metros. */
export interface Vista {
  /** 0 é atrás dele; cresce para o lado de fora da ponte, e PI é de frente. */
  volta: number;
  distancia: number;
  altura: number;
  /** Metros acima dos pés para onde a câmera olha. */
  mira: number;
  /** Quanto o jogador sai do centro da tela, em metros para a direita. */
  desvio: number;
  campo: number;
  /** Tombo da câmera. */
  rola: number;
}
const NOMES = ['volta', 'distancia', 'altura', 'mira', 'desvio', 'campo', 'rola'] as const;

const GRAU = Math.PI / 180;
export const OLHAR_NO_CABO: LimitesDoOlhar = { lado: 60 * GRAU, cima: 8 * GRAU, baixo: 20 * GRAU };
/** Somado ao que a câmera já tem de lado: abaixo de 90°, direita é sempre a direita da tela. */
const MAIOR_GIRO = 74 * GRAU;
/** Metros da lente ao aço, no mínimo. */
const FOLGA = 0.35;

/** Vistas com hora marcada: a câmera passa por todas sem parar em nenhuma. */
export type Trilho = readonly (readonly [tempo: number, vista: Vista])[];

/** Curva que passa pelos pontos com tempos desiguais e não passa do ponto quando um valor repete. */
function curva(trilho: Trilho, t: number, nome: (typeof NOMES)[number]): number {
  const ultimo = trilho.length - 1;
  if (t <= trilho[0]![0]) return trilho[0]![1][nome];
  if (t >= trilho[ultimo]![0]) return trilho[ultimo]![1][nome];
  let i = 0;
  while (t > trilho[i + 1]![0]) i++;
  const rampa = (k: number) => (trilho[k + 1]![1][nome] - trilho[k]![1][nome]) / (trilho[k + 1]![0] - trilho[k]![0]);
  const saida = (k: number) => {
    if (k <= 0 || k >= ultimo) return 0;
    const [a, b] = [rampa(k - 1), rampa(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [t0, t1] = [trilho[i]![0], trilho[i + 1]![0]];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const [y0, y1] = [trilho[i]![1][nome], trilho[i + 1]![1][nome]];
  return (
    y0 * (2 * u ** 3 - 3 * u ** 2 + 1) + saida(i) * h * (u ** 3 - 2 * u ** 2 + u) + y1 * (3 * u ** 2 - 2 * u ** 3) + saida(i + 1) * h * (u ** 3 - u ** 2)
  );
}

/** A câmera da fase: atrás do jogador, com o olhar dele por cima; na cinemática, segue um trilho. */
export class Filmadora {
  readonly vista: Vista = { volta: 0, distancia: 3.2, altura: 1.5, mira: 1, desvio: 0.7, campo: 58, rola: 0 };
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();
  #sobe = 0;
  #trilho: Trilho | null = null;
  #tempo = 0;

  constructor(private readonly olhar: Olhar) {}

  cortar(vista: Vista): void {
    Object.assign(this.vista, vista);
    this.#trilho = null;
    this.#sobe = 0;
  }

  /** Percorre `trilho` a partir de onde a câmera está. Com `corte`, começa direto na primeira vista dele. */
  percorrer(trilho: Trilho, corte = false): void {
    if (corte) this.cortar(trilho[0]![1]);
    this.#trilho = corte ? trilho : [[0, { ...this.vista }], ...trilho];
    this.#tempo = 0;
  }

  largar(): void {
    this.#trilho = null;
  }

  /**
   * `vista` só vale fora do trilho. `velocidadeY` põe a câmera acima da descida e abaixo da subida.
   * `aco` é a altura do que houver de aço embaixo de um ponto.
   */
  filmar(camera: CameraJogo, alvo: Vector3, vista: Vista, velocidadeY: number, aco: (x: number, z: number) => number, dt: number): void {
    const v = this.vista;
    if (this.#trilho) {
      this.#tempo += dt;
      for (const k of NOMES) v[k] = curva(this.#trilho, this.#tempo, k);
    } else for (const k of NOMES) v[k] = aproximar(v[k], vista[k], 3, dt);
    this.#sobe = aproximar(this.#sobe, this.#trilho ? 0 : limitar(-velocidadeY * 0.075, -0.7, 1.5), 4, dt);
    const a = Math.PI + v.volta;
    const p = this.#posicao;
    p.set(alvo.x + Math.sin(a) * v.distancia, alvo.y + v.altura + this.#sobe, alvo.z + Math.cos(a) * v.distancia);
    const o = this.#olhar.copy(alvo);
    o.y += v.mira;
    // Mirar à esquerda do jogador põe o jogador à direita.
    o.x += -Math.cos(a) * v.desvio;
    o.z += Math.sin(a) * v.desvio;
    if (!this.#trilho) {
      const ja = v.volta + v.desvio / v.distancia;
      this.olhar.aplicar(p, o, alvo, limitar(this.olhar.volta, -MAIOR_GIRO - ja, MAIOR_GIRO - ja));
      p.y = Math.max(p.y, aco(p.x, p.z) + FOLGA);
    }
    camera.mirar({ posicao: p, olhar: o, campo: v.campo, rolagem: v.rola, taxa: Infinity }, dt);
  }
}
