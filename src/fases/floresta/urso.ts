import { giroCurto } from '../../motor/contas';
import type { Andarilho } from './andar';
import { CACADOR, type Mapa, URSO, ehMuro, ehTora } from './mapa';

export type EstadoDoUrso = 'pastando' | 'erguendo' | 'correndo' | 'avisando' | 'bote' | 'parando' | 'desistiu';

const VELOCIDADE = 8.7;
const RAIO = 0.95;
/** Segundos de aviso: em pé antes da corrida e recuando antes do bote. */
export const ERGUER = 1.7;
export const AVISO_DO_BOTE = 0.6;

/** O urso pasta, se ergue e ruge, persegue e dá o bote. Sempre avisa antes. */
export class Urso {
  x: number;
  z: number;
  y = 0;
  rumo: number;
  estado: EstadoDoUrso = 'pastando';
  tempo = 0;
  rapidez = 0;
  /** Chamado uma vez ao começar cada estado. */
  aoMudar: (estado: EstadoDoUrso) => void = () => undefined;
  aoAcertar: (dx: number, dz: number) => void = () => undefined;
  #acertou = false;

  constructor(private readonly mapa: Mapa) {
    this.x = mapa.urso.x;
    this.z = mapa.urso.z;
    this.y = mapa.altura(this.x, this.z);
    this.rumo = Math.PI + mapa.urso.lado * 1.15;
  }

  mudar(estado: EstadoDoUrso): void {
    this.estado = estado;
    this.tempo = 0;
    this.#acertou = false;
    this.aoMudar(estado);
  }

  passo(dt: number, alvo: Andarilho): void {
    this.tempo += dt;
    const { x, z } = alvo.posicao;
    const [dx, dz] = [x - this.x, z - this.z];
    const d = Math.hypot(dx, dz) || 0.01;
    const para = Math.atan2(dx, dz);
    let querida = 0;
    let vira = 0;
    switch (this.estado) {
      case 'pastando':
        if (z > URSO.gatilho) this.mudar('erguendo');
        break;
      case 'erguendo':
        vira = 3.4;
        if (this.tempo > ERGUER) this.mudar('correndo');
        break;
      case 'correndo':
        // De longe corre um pouco mais: a perseguição nunca esfria.
        querida = VELOCIDADE + Math.min(3, Math.max(0, d - 9) * 0.35);
        vira = 3.1;
        if (d < 4.4 && alvo.firme && alvo.protegido <= 0) this.mudar('avisando');
        else if (d < 3) querida = alvo.rapidez * 0.8;
        break;
      case 'avisando':
        // De frente, finca as patas e espera; por trás, continua correndo.
        querida = alvo.velocidade.x * dx + alvo.velocidade.z * dz < 0 ? 1.5 : 7;
        vira = 3.6;
        if (this.tempo > AVISO_DO_BOTE) this.mudar('bote');
        break;
      case 'bote':
        querida = 12;
        vira = 0.5;
        if (!this.#acertou && d < 1.8 && alvo.protegido <= 0 && alvo.estado !== 'rolando') {
          this.#acertou = true;
          this.aoAcertar(dx / d, dz / d);
          this.mudar('erguendo');
          this.tempo = -0.9;
        } else if (this.tempo > 0.5) this.mudar('parando');
        break;
      case 'parando':
        if (this.tempo > 1.25) this.mudar('correndo');
        break;
      case 'desistiu':
        vira = 2;
        break;
    }
    this.rapidez += (querida - this.rapidez) * (1 - Math.exp(-(querida > this.rapidez ? 4 : 3.2) * dt));
    this.rumo += Math.max(-vira * dt, Math.min(vira * dt, giroCurto(this.rumo, para)));
    this.x += Math.sin(this.rumo) * this.rapidez * dt;
    this.z += Math.cos(this.rumo) * this.rapidez * dt;
    for (const c of this.mapa.perto(this.x, this.z)) {
      if (ehTora(c) || ehMuro(c) || c.topo < 0.7) continue;
      const [ex, ez] = [this.x - c.x, this.z - c.z];
      const longe = Math.hypot(ex, ez) || 0.01;
      const falta = c.raio + RAIO - longe;
      if (falta <= 0) continue;
      this.x += (ex / longe) * falta;
      this.z += (ez / longe) * falta;
    }
    // Não pisa em quem está caído.
    if (this.estado !== 'bote' && d < 1.7) {
      this.x -= (dx / d) * (1.7 - d) * Math.min(1, 8 * dt);
      this.z -= (dz / d) * (1.7 - d) * Math.min(1, 8 * dt);
    }
    // Dali em diante quem manda é o caçador.
    this.z = Math.min(this.z, CACADOR.z - 12);
    this.y += (this.mapa.altura(this.x, this.z) - this.y) * (1 - Math.exp(-14 * dt));
  }
}
