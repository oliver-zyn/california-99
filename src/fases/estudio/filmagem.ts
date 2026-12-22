import { Vector3 } from 'three';
import type { CameraJogo } from '../../motor/camera';
import type { Plano } from '../calcada/camera';
import type { Corredor } from '../calcada/corredor';
import { BARRIL, CANCELA, type IdSala } from './mapa';

/** Corta no joelho, como no clipe. Correndo, a câmera ainda atrasa meio metro. */
export const PERTO: Plano = { distancia: 1.62, altura: 1.5, mira: 1.2, desvio: 0.24, volta: 0, campo: 56 };

/** Plano de cada trecho do caminho, até tantos metros do trilho. A câmera desliza de um para o outro. */
const TRECHOS: readonly (readonly [ate: number, plano: Partial<Plano>])[] = [
  [40, { altura: 1.3, mira: 1.24, desvio: 0.05 }],
  [56, { distancia: 1.75, altura: 0.85, mira: 1.22 }],
  [70, { altura: 1.7, volta: -0.3, desvio: 0.3 }],
  // Alta até passar da barreira de obra: a câmera vem atrás e cruza por cima dela.
  [88, { distancia: 1.55, altura: 1.5, mira: 1.26, desvio: 0.3 }],
  [99, { distancia: 1.8, altura: 0.8, volta: 0.3, mira: 1.25 }],
  [113, { altura: 1.55, volta: -0.12, desvio: 0.34 }],
  [128, { altura: 1.42, desvio: 0.3 }],
  [142, { distancia: 1.7, altura: 1.05, mira: 1.3, volta: 0.18 }],
  [152, { distancia: 1.55, altura: 1.55, volta: -0.2 }],
  [168, { distancia: 1.75, altura: 0.9, mira: 1.3 }],
  [184, { altura: 1.5, desvio: 0.3 }],
  [201, { distancia: 1.6, altura: 1.25, volta: 0.2, mira: 1.25 }],
  [216, { distancia: 1.75, altura: 1.0, mira: 1.3 }],
  [230, { altura: 1.75, volta: 0.25, mira: 1.15 }],
  [246, { distancia: 1.75, altura: 0.9, volta: -0.22, mira: 1.3 }],
  [259, { altura: 1.5 }],
  [Infinity, { distancia: 1.7, altura: 1.4, mira: 1.25, desvio: 0.3 }],
];

export function planoDoTrecho(s: number, plano: Plano): Plano {
  return Object.assign(plano, PERTO, TRECHOS.find(([ate]) => s < ate)![1]);
}

/** Metros até o mais perto dos `lugares` que não ficou para trás de quem está em (x, z). */
export function maisPertoAdiante(x: number, z: number, rumo: number, lugares: Iterable<readonly [x: number, z: number]>): number {
  const [sen, cos] = [Math.sin(rumo), Math.cos(rumo)];
  let perto = Infinity;
  for (const [px, pz] of lugares) {
    const [dx, dz] = [px - x, pz - z];
    if (dx * sen + dz * cos > -0.5) perto = Math.min(perto, Math.hypot(dx, dz));
  }
  return perto;
}

/** O que a câmera precisa saber para decidir um corte. */
export interface Cena {
  jogador: Corredor;
  /** Onde ele é desenhado neste quadro. */
  visto: Vector3;
  sala: IdSala;
  /** Metros até o perigo mais perto que está à frente. */
  perigo: number;
}

interface Tomada {
  nome: string;
  dura: number;
  /** Metros livres que ela pede à frente. */
  livre: number;
  comeca(c: Cena, antes: Vector3): boolean;
  /** Preenche posição e alvo e devolve o ângulo da lente. */
  mirar(c: Cena, t: number, posicao: Vector3, olhar: Vector3): number;
}

/** Segundos atrás do jogador entre duas tomadas que não se emendam. */
const RESPIRO = 0.6;
/** Quem chega a menos disso da lente encerra a tomada. */
const COLADO = 1.3;

const passou = (de: number, ate: number, linha: number) => de < linha && ate >= linha;

/** Cortes curtos do clipe, só com o caminho livre. Cada um acontece uma vez, e o comando não muda de lado. */
export const TOMADAS: readonly Tomada[] = [
  {
    // Por cima da cancela, com a placa enorme na frente da lente.
    nome: 'placa', dura: 0.85, livre: 7,
    comeca: ({ visto }, antes) => visto.z < CANCELA + 4 && passou(antes.z, visto.z, CANCELA + 0.7),
    mirar({ visto }, t, posicao, olhar) {
      posicao.set(-0.25 - t * 0.12, 1.16 + t * 0.1, CANCELA - 1.25);
      // Acompanha metade do salto: a placa e a cabeça cabem no mesmo quadro.
      olhar.set(visto.x * 0.6, 1.02 + visto.y * 0.5, CANCELA + 3.4);
      return 60;
    },
  },
  {
    // Fica na rua e o vê entrar no escuro, em silhueta contra o palco.
    nome: 'porta', dura: 0.75, livre: 3,
    comeca: ({ visto, sala }, antes) => sala === 'espaco' && visto.x > -8 && passou(-antes.x, -visto.x, 5.6),
    mirar({ visto }, t, posicao, olhar) {
      posicao.set(-1.1 - t * 2.2, 0.5, 107.2);
      olhar.set(visto.x - 2, 1.35, visto.z - 0.2);
      return 40;
    },
  },
  {
    // Rente à toalha, com ele voando por cima da mesa.
    nome: 'mesa', dura: 0.6, livre: 2.5,
    comeca: ({ visto, sala, jogador }) => sala === 'cozinha' && jogador.noAr && visto.y > 0.35 && visto.z > 124.6 && visto.z < 126.6 && Math.abs(visto.x + 28.6) < 3.6,
    mirar({ visto }, t, posicao, olhar) {
      // Do lado direito da sala há prateleira e cadeira.
      posicao.set(Math.min(visto.x + 1.9, -22.4), 1.08, 124.7 + t * 0.5);
      olhar.set(visto.x - 0.2, visto.y + 0.75, visto.z + 0.5);
      return 62;
    },
  },
  {
    // Do chão, vendo-o passar de lado até a porta. Só depois de onde nascem os barris.
    nome: 'castelo', dura: 1.4, livre: 3,
    comeca: ({ visto, sala }, antes) => sala === 'castelo' && visto.z > 144.8 && passou(antes.x, visto.x, BARRIL.de - 0.6),
    mirar({ visto }, t, posicao, olhar) {
      // Corre junto, à esquerda dele e um pouco atrás: a direita do comando não vira esquerda na tela.
      posicao.set(Math.min(visto.x - 0.7 - t * 0.5, 37.3), 0.45 + t * 0.15, Math.max(visto.z - 3.3, 143.2));
      olhar.set(visto.x + 0.35, 1.15, visto.z);
      return 50;
    },
  },
  {
    nome: 'porta do ateliê', dura: 0.75, livre: 3,
    comeca: ({ visto, sala }, antes) => sala === 'atelie' && visto.z < 155 && passou(antes.z, visto.z, 152.7),
    mirar({ visto }, t, posicao, olhar) {
      posicao.set(33.4, 0.7 + t * 0.15, 150.2 + t * 2.4);
      olhar.set(visto.x + 0.5, 1.45, visto.z + 2);
      return 52;
    },
  },
];

/** Dirige os cortes: escolhe a tomada, segura o tempo dela e avisa a hora de voltar. */
export class Filmagem {
  #agora: Tomada | null = null;
  #tempo = 0;
  /** Segundos desde a última tomada. */
  #fora = Infinity;
  readonly #feitas = new Set<string>();
  readonly #antes = new Vector3();
  readonly #posicao = new Vector3();
  readonly #olhar = new Vector3();

  get cortando(): string | null {
    return this.#agora?.nome ?? null;
  }

  /** Esquece a tomada em curso: a câmera volta para trás do jogador. */
  parar(visto: Vector3): void {
    this.#agora = null;
    this.#antes.copy(visto);
  }

  /** Devolve `true` quando uma tomada mandou na câmera neste quadro, e `'volta'` no primeiro depois dela. */
  filmar(camera: CameraJogo, cena: Cena, dt: number): boolean | 'volta' {
    const antes = this.#agora;
    this.#fora += dt;
    if (antes) {
      this.#fora = 0;
      this.#tempo += dt;
      const { estado } = cena.jogador;
      if (this.#tempo >= antes.dura || cena.perigo < antes.livre * 0.5 || (estado !== 'livre' && estado !== 'tropeco') || this.#posicao.distanceTo(cena.visto) < COLADO) this.#agora = null;
    }
    // Uma tomada emenda na outra ou espera: voltar às costas por poucos quadros pareceria defeito.
    const nova = TOMADAS.find(t => !this.#feitas.has(t.nome) && t.comeca(cena, this.#antes));
    if (nova) {
      this.#feitas.add(nova.nome);
      const emenda = this.#agora !== null || this.#fora > RESPIRO;
      if (emenda && cena.perigo >= nova.livre && cena.jogador.estado === 'livre') [this.#agora, this.#tempo] = [nova, 0];
    }
    this.#antes.copy(cena.visto);
    if (!this.#agora) return antes ? 'volta' : false;
    const campo = this.#agora.mirar(cena, this.#tempo / this.#agora.dura, this.#posicao, this.#olhar);
    camera.mirar({ posicao: this.#posicao, olhar: this.#olhar, campo, taxa: Infinity }, 0);
    return true;
  }
}
