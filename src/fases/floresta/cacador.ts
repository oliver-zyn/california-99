import { giroCurto } from '../../motor/contas';
import type { Andarilho } from './andar';
import { CACADOR, type Mapa, ehMuro, ehTora } from './mapa';

export type EstadoDoCacador = 'escondido' | 'saindo' | 'mirando' | 'recarregando' | 'voando' | 'caido' | 'passou';

/** Segundos com o cano apontado antes do tiro. */
export const MIRA = 1.5;
const CORRE = 4.6;
/** Até onde o chute no ar alcança, em metros. */
const CHUTE = 2.3;
const GRAVIDADE = 15;
/** Metros em que ele enxerga: chegando a `de` aponta, passando de `ate` baixa a arma. */
const VISAO = { de: 16, ate: 19 };

/** Sai de trás do tronco, fecha a trilha e aponta. Um salto na hora certa vira chute e o joga longe. */
export class Cacador {
  x: number;
  z: number;
  y: number;
  rumo: number;
  estado: EstadoDoCacador = 'escondido';
  tempo = 0;
  rapidez = 0;
  /** Giro do corpo enquanto voa, em radianos. */
  tomba = 0;
  aoMudar: (estado: EstadoDoCacador) => void = () => undefined;
  aoAtirar: (acertou: boolean, dx: number, dz: number) => void = () => undefined;
  /** Quem joga está ao alcance da vista. */
  #ve = true;
  readonly #vai = { x: 0, y: 0, z: 0 };

  constructor(private readonly mapa: Mapa) {
    ({ x: this.x, z: this.z } = mapa.cacador);
    this.y = mapa.altura(this.x, this.z);
    this.rumo = -mapa.cacador.lado * 1.57;
  }

  /** Está na trilha, de frente para quem chega. */
  get ameaca(): boolean {
    return this.#ve && (this.estado === 'saindo' || this.estado === 'mirando' || this.estado === 'recarregando');
  }

  mudar(estado: EstadoDoCacador): void {
    this.estado = estado;
    this.tempo = 0;
    this.aoMudar(estado);
  }

  passo(dt: number, alvo: Andarilho): void {
    this.tempo += dt;
    const { x, z } = alvo.posicao;
    const [dx, dz] = [x - this.x, z - this.z];
    const d = Math.hypot(dx, dz) || 0.01;
    if (this.estado === 'escondido') {
      if (z > CACADOR.gatilho) this.mudar('saindo');
      return;
    }
    if (this.estado === 'voando') return this.#voar(dt);
    if (this.estado === 'caido' || this.estado === 'passou') return;

    if (alvo.noAr && alvo.estado === 'solto' && d < CHUTE && z < this.z + 0.6) return this.#levar(-dx / d, -dz / d);
    // Quem deu a volta por ele já não é problema.
    if (z > this.z + 2.5) return this.mudar('passou');

    this.rumo += Math.max(-7 * dt, Math.min(7 * dt, giroCurto(this.rumo, Math.atan2(dx, dz))));
    if (this.estado === 'saindo') {
      const falta = this.mapa.centro(this.z) - this.x;
      this.rapidez = Math.min(CORRE, Math.abs(falta) * 5);
      this.x += Math.sign(falta) * this.rapidez * dt;
      if (Math.abs(falta) < 0.25) this.mudar('mirando');
    } else {
      this.rapidez = 0;
      const via = this.#ve;
      this.#ve = d < (via ? VISAO.ate : VISAO.de);
      if (!this.#ve) return;
      // Voltou a aparecer: aponta de novo, com o aviso inteiro.
      if (!via) this.mudar('mirando');
      else if (this.estado === 'mirando' && this.tempo > MIRA) {
        const acertou = alvo.estado !== 'rolando' && alvo.protegido <= 0 && !this.#tapado(x, z);
        this.mudar('recarregando');
        this.aoAtirar(acertou, dx / d, dz / d);
      } else if (this.estado === 'recarregando' && this.tempo > 1.9 && alvo.firme) this.mudar('mirando');
    }
    this.y = this.mapa.altura(this.x, this.z);
    // O corpo dele fecha a passagem.
    if (d < 0.85) {
      alvo.posicao.x += (dx / d) * (0.85 - d);
      alvo.posicao.z += (dz / d) * (0.85 - d);
    }
  }

  /** Há um tronco entre o cano e o ponto dado? */
  #tapado(x: number, z: number): boolean {
    const passos = Math.ceil(Math.hypot(x - this.x, z - this.z) / 0.4);
    for (let i = 1; i < passos; i++) {
      const [px, pz] = [this.x + ((x - this.x) * i) / passos, this.z + ((z - this.z) * i) / passos];
      for (const c of this.mapa.perto(px, pz)) {
        if (!ehTora(c) && !ehMuro(c) && c.topo > 1.5 && Math.hypot(px - c.x, pz - c.z) < c.raio) return true;
      }
    }
    return false;
  }

  #levar(dx: number, dz: number): void {
    Object.assign(this.#vai, { x: dx * 6.4, y: 5.4, z: dz * 6.4 });
    this.mudar('voando');
  }

  #voar(dt: number): void {
    const v = this.#vai;
    v.y -= GRAVIDADE * dt;
    this.x += v.x * dt;
    this.y += v.y * dt;
    this.z += v.z * dt;
    this.tomba = Math.min(1.45, this.tomba + 3.4 * dt);
    const chao = this.mapa.altura(this.x, this.z);
    if (this.y > chao || v.y > 0) return;
    this.y = chao;
    this.mudar('caido');
  }
}
