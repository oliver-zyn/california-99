import { TAU, giroCurto } from '../../motor/contas';
import type { Sorteio } from '../../motor/sorteio';
import type { Andarilho } from './andar';
import { LONGE, type Mapa, RAIO_DA_CLAREIRA, ehMuro, ehTora } from './mapa';

export type EstadoDoLenhador = 'esperando' | 'cercando' | 'avisando' | 'investindo' | 'cansado' | 'fechando' | 'em_volta';

const ANDAR = 4.3;
/** Correndo para fechar a roda, quando a vaga ficou longe. */
const CORRER = 6.4;
const RAIO = 0.42;
/** Segundos com a motosserra no alto antes de investir. */
export const AVISO = 0.8;

export interface Lenhador {
  x: number;
  y: number;
  z: number;
  rumo: number;
  estado: EstadoDoLenhador;
  tempo: number;
  rapidez: number;
  /** Lugar dele na roda, em radianos: 0 é o lado da árvore. Bem atrás de quem joga, onde fica a câmera, não há ninguém. */
  vaga: number;
  acertou: boolean;
}

/** Quantos lenhadores fecham a roda. */
export const QUANTOS = 7;
/** Raio da roda quando se forma e quando as lâminas alcançam o meio. */
export const RODA = { abre: 3.9, fecha: 1.95 };

/** Saem de trás dos troncos, investem um de cada vez e, perto da árvore, fecham a roda. */
export class Turma {
  readonly todos: Lenhador[] = [];
  ativa = false;
  aoAvisar: (quem: Lenhador) => void = () => undefined;
  aoAcertar: (dx: number, dz: number) => void = () => undefined;
  #tempo = 0;
  #proximo = 1.2;
  /** A roda que se fecha em volta de quem joga. */
  roda: { x: number; z: number; raio: number } | null = null;
  aoFechar: () => void = () => undefined;
  readonly #centro: { x: number; z: number };

  constructor(
    private readonly mapa: Mapa,
    private readonly sorteio: Sorteio,
  ) {
    const z = mapa.saida.z + LONGE.clareira;
    this.#centro = { x: mapa.centro(z), z };
    for (let i = 0; i < QUANTOS; i++) {
      const a = [-2.2, -1.5, -0.95, -0.45, 0.6, 1.2, 1.9][i]! + sorteio.entre(-0.12, 0.12);
      const x = this.#centro.x + Math.sin(a) * (RAIO_DA_CLAREIRA + 0.5);
      const zz = z + Math.cos(a) * (RAIO_DA_CLAREIRA + 0.5);
      this.todos.push({
        x, z: zz, y: mapa.altura(x, zz), rumo: a + Math.PI, estado: 'esperando', tempo: 0, rapidez: 0, vaga: ((i - 3) / QUANTOS) * TAU, acertou: false,
      });
    }
  }

  /** Quando o jogador sobe na árvore, ficam em volta dela com a serra no alto. */
  rodear(): void {
    this.roda = null;
    for (const l of this.todos) this.#mudar(l, 'em_volta');
  }

  /** Fecham o círculo em volta do ponto dado. */
  cercar(x: number, z: number): void {
    this.roda = { x, z, raio: RODA.abre };
    this.ativa = true;
    for (const l of this.todos) this.#mudar(l, 'fechando');
  }

  recuar(): void {
    for (const l of this.todos) if (l.estado !== 'esperando') this.#mudar(l, 'cansado');
    this.#proximo = 2.4;
  }

  #mudar(l: Lenhador, estado: EstadoDoLenhador): void {
    l.estado = estado;
    l.tempo = 0;
    l.acertou = false;
  }

  passo(dt: number, alvo: Andarilho): void {
    const { x, z } = alvo.posicao;
    if (!this.ativa) {
      if (z < this.#centro.z - RAIO_DA_CLAREIRA + 1) return;
      this.ativa = true;
      for (const l of this.todos) this.#mudar(l, 'cercando');
    }
    this.#tempo += dt;
    if (this.roda) {
      // Só aperta depois que todos chegaram ao lugar.
      if (this.todos.every(l => l.tempo > 0.9)) this.roda.raio -= 0.62 * dt;
      if (this.roda.raio < RODA.fecha) {
        this.roda.raio = RODA.abre;
        this.aoFechar();
      }
    }
    this.#proximo -= dt;
    const ocupados = this.todos.filter(l => l.estado === 'avisando' || l.estado === 'investindo').length;
    if (!this.roda && this.#proximo <= 0 && alvo.firme && alvo.protegido <= 0 && ocupados < (this.#tempo > 5 ? 2 : 1)) {
      const perto = this.todos
        .filter(l => l.estado === 'cercando')
        .map(l => ({ l, d: Math.hypot(l.x - x, l.z - z) }))
        .filter(({ d }) => d < 7.5)
        .sort((a, b) => a.d - b.d)[0];
      if (perto) {
        this.#mudar(perto.l, 'avisando');
        this.aoAvisar(perto.l);
        this.#proximo = this.sorteio.entre(0.9, 1.5);
      }
    }
    for (const l of this.todos) this.#mover(l, dt, alvo);
  }

  #mover(l: Lenhador, dt: number, alvo: Andarilho): void {
    l.tempo += dt;
    const [dx, dz] = [alvo.posicao.x - l.x, alvo.posicao.z - l.z];
    const d = Math.hypot(dx, dz) || 0.01;
    let [ix, iz, querida, vira] = [dx, dz, 0, 6];
    switch (l.estado) {
      case 'esperando':
        return;
      case 'cercando': {
        const a = l.vaga + this.#tempo * 0.25;
        ix = alvo.posicao.x + Math.sin(a) * 3.8 - l.x;
        iz = alvo.posicao.z + Math.cos(a) * 3.8 - l.z;
        querida = Math.min(CORRER, Math.hypot(ix, iz) * 2);
        break;
      }
      case 'avisando':
        querida = 1.2;
        if (l.tempo > AVISO) this.#mudar(l, 'investindo');
        break;
      case 'investindo':
        querida = 9;
        vira = 0.6;
        [ix, iz] = [Math.sin(l.rumo), Math.cos(l.rumo)];
        if (!l.acertou && d < 1.3 && alvo.protegido <= 0 && alvo.estado !== 'rolando') {
          l.acertou = true;
          this.aoAcertar(dx / d, dz / d);
        }
        if (l.estado === 'investindo' && l.tempo > 0.55) this.#mudar(l, 'cansado');
        break;
      case 'cansado':
        if (l.tempo > 1.4) this.#mudar(l, 'cercando');
        break;
      case 'fechando': {
        const roda = this.roda!;
        ix = roda.x + Math.sin(l.vaga) * roda.raio - l.x;
        iz = roda.z + Math.cos(l.vaga) * roda.raio - l.z;
        querida = Math.min(9, Math.hypot(ix, iz) * 5);
        vira = 9;
        break;
      }
      case 'em_volta': {
        const { gigante } = this.mapa;
        ix = gigante.x + Math.sin(l.vaga) * 4.9 - l.x;
        iz = gigante.z + Math.cos(l.vaga) * 4.9 - l.z;
        querida = Math.min(ANDAR, Math.hypot(ix, iz) * 2);
        break;
      }
    }
    const longe = Math.hypot(ix, iz) || 0.01;
    l.rapidez += (querida - l.rapidez) * (1 - Math.exp(-7 * dt));
    if (l.rapidez > 0.05) {
      l.x += (ix / longe) * l.rapidez * dt;
      l.z += (iz / longe) * l.rapidez * dt;
    }
    // Anda olhando para o jogador; subindo a árvore, olha para o tronco.
    const olha = l.estado === 'em_volta' && querida < 1
      ? Math.atan2(this.mapa.gigante.x - l.x, this.mapa.gigante.z - l.z)
      : l.estado === 'cercando' && d > 9 ? Math.atan2(ix, iz) : Math.atan2(dx, dz);
    l.rumo += Math.max(-vira * dt, Math.min(vira * dt, giroCurto(l.rumo, olha)));

    for (const o of this.todos) if (o !== l) this.#empurrar(l, o.x, o.z, RAIO * 2 + 0.5);
    for (const c of this.mapa.perto(l.x, l.z)) if (!ehTora(c) && !ehMuro(c) && c.topo > 0.4) this.#empurrar(l, c.x, c.z, c.raio + RAIO);
    if (l.estado !== 'investindo' && l.estado !== 'fechando') this.#empurrar(l, alvo.posicao.x, alvo.posicao.z, 1.5);
    l.y += (this.mapa.altura(l.x, l.z) - l.y) * (1 - Math.exp(-14 * dt));
  }

  #empurrar(l: Lenhador, x: number, z: number, raio: number): void {
    const [dx, dz] = [l.x - x, l.z - z];
    const d = Math.hypot(dx, dz) || 0.01;
    if (d >= raio) return;
    l.x += (dx / d) * (raio - d);
    l.z += (dz / d) * (raio - d);
  }
}
