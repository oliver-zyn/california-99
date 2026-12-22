import { Vector3 } from 'three';
import { aproximar, giroCurto, limitar } from '../../motor/contas';
import type { Personagem } from '../../motor/personagem';
import { type Mapa, ehMuro, ehTora, maisPerto } from './mapa';

const GRAVIDADE = 17;
const IMPULSO = 6.1;
const CORRIDA = 7.4;
const RAIO_DO_CORPO = 0.36;
const DURACAO_DO_ROLAMENTO = 0.72;
/** O que tem até esta altura se sobe andando. */
const DEGRAU = 0.24;

export interface ComandosAPe {
  /** Direção no mundo, com força de 0 a 1. */
  x: number;
  z: number;
  pular: boolean;
  rolar: boolean;
}

type Estado = 'solto' | 'rolando' | 'tropeco' | 'caido' | 'levantando';

/** Corrida a pé: anda, pula, rola, tropeça e cai. Não sabe nada de urso nem de lenhador. */
export class Andarilho {
  readonly posicao = new Vector3();
  readonly velocidade = new Vector3();
  rumo = 0;
  noAr = false;
  estado: Estado = 'solto';
  /** Segundos em que nada o acerta. */
  protegido = 0;
  /** Multiplica a corrida: a trilha perto da moradora pede calma. */
  ritmo = 1;
  aoPousar: (forca: number) => void = () => undefined;
  aoPular: () => void = () => undefined;
  aoRolar: () => void = () => undefined;
  aoTropecar: () => void = () => undefined;
  #tempo = 0;
  #tempoNoAr = 0;
  #pediuPulo = 0;
  #inclina = 0;
  #rumoAntes = 0;

  constructor(
    private readonly mapa: Mapa,
    private readonly personagem: Personagem,
  ) {}

  get rapidez(): number {
    return Math.hypot(this.velocidade.x, this.velocidade.z);
  }

  /** Livre para receber comando. */
  get firme(): boolean {
    return this.estado === 'solto' || this.estado === 'rolando';
  }

  /** Tombo do corpo para dentro da curva, em radianos. */
  get inclina(): number {
    return this.#inclina;
  }

  por(x: number, z: number, rumo: number, rapidez = 0): void {
    this.posicao.set(x, this.mapa.altura(x, z), z);
    this.velocidade.set(Math.sin(rumo) * rapidez, 0, Math.cos(rumo) * rapidez);
    this.rumo = this.#rumoAntes = rumo;
    this.noAr = false;
    this.estado = 'solto';
    this.#tempo = this.#inclina = 0;
  }

  /** Vai ao chão, empurrado na direção dada. Levanta sozinho. */
  derrubar(dx: number, dz: number, forca = 6): void {
    this.estado = 'caido';
    this.#tempo = 0;
    this.protegido = 3.4;
    this.velocidade.set(dx * forca, 2.6, dz * forca);
    this.noAr = true;
    this.rumo = Math.atan2(-dx, -dz);
    this.personagem.tocar('caido', { transicao: 0.12 });
  }

  passo(dt: number, c: ComandosAPe): void {
    const { posicao: p, velocidade: v, personagem } = this;
    this.#tempo += dt;
    this.protegido = Math.max(0, this.protegido - dt);
    this.#pediuPulo = c.pular ? 0.13 : Math.max(0, this.#pediuPulo - dt);
    const forca = Math.min(1, Math.hypot(c.x, c.z));

    if (this.estado === 'solto') {
      const maxima = CORRIDA * this.ritmo * forca;
      const pressa = this.noAr ? 2.2 : forca > 0.1 ? 8 : 10;
      v.x = aproximar(v.x, forca ? (c.x / forca) * maxima : 0, pressa, dt);
      v.z = aproximar(v.z, forca ? (c.z / forca) * maxima : 0, pressa, dt);
      if (this.rapidez > 0.5) this.rumo += giroCurto(this.rumo, Math.atan2(v.x, v.z)) * (1 - Math.exp(-12 * dt));
      if (c.rolar && !this.noAr && this.rapidez > 1.5) {
        this.estado = 'rolando';
        this.#tempo = 0;
        const k = 8.6 / this.rapidez;
        v.x *= k;
        v.z *= k;
        this.rumo = Math.atan2(v.x, v.z);
        personagem.tocar('rolar', { transicao: 0.08, velocidade: 1.42 });
        this.aoRolar();
      } else if (this.#pediuPulo > 0 && !this.noAr) {
        this.#pediuPulo = 0;
        v.y = IMPULSO;
        this.noAr = true;
        this.#tempoNoAr = 0;
        this.aoPular();
      }
    } else if (this.estado === 'rolando') {
      if (this.#tempo > DURACAO_DO_ROLAMENTO) this.estado = 'solto';
    } else if (!this.noAr) {
      const freio = Math.exp(-(this.estado === 'tropeco' ? 2.4 : 4.5) * dt);
      v.x *= freio;
      v.z *= freio;
      if (this.estado === 'tropeco' && this.#tempo > 0.8) this.estado = 'solto';
      else if (this.estado === 'caido' && this.#tempo > 0.75) {
        this.estado = 'levantando';
        this.#tempo = 0;
        personagem.tocar('levantar', { transicao: 0.15, velocidade: 1.5 });
      } else if (this.estado === 'levantando' && this.#tempo > 0.95) this.estado = 'solto';
    }

    p.x += v.x * dt;
    p.z += v.z * dt;
    this.#desviar();
    this.#manterNaTrilha(dt);

    const chao = this.#chao();
    if (this.noAr) {
      this.#tempoNoAr += dt;
      v.y -= GRAVIDADE * dt;
      p.y += v.y * dt;
      if (p.y <= chao && v.y <= 0) {
        p.y = chao;
        this.noAr = false;
        this.aoPousar(limitar(-v.y / 9, 0, 1));
        v.y = 0;
      }
    } else if (p.y - chao > 0.45) {
      this.noAr = true;
      this.#tempoNoAr = 0;
      v.y = 0;
    } else p.y = aproximar(p.y, chao, 22, dt);

    const vira = giroCurto(this.#rumoAntes, this.rumo) / dt;
    this.#rumoAntes = this.rumo;
    this.#inclina = aproximar(this.#inclina, limitar(-vira * this.rapidez * 0.012, -0.22, 0.22), 7, dt);
    this.#animar();
  }

  #animar(): void {
    const { personagem, rapidez } = this;
    if (this.estado === 'solto') {
      if (this.noAr && this.#tempoNoAr > 0.03) {
        if (this.velocidade.y > 0) personagem.tocar('pular', { transicao: 0.08 });
        else personagem.tocar('ar', { transicao: 0.2 });
      } else if (rapidez < 0.4) personagem.misturar({ parado: 1 }, 0.18);
      else {
        // Do andar à corrida, os clipes se misturam pela velocidade.
        const corre = limitar((rapidez - 1.4) / 2.4, 0, 1);
        const voa = limitar((rapidez - 6.4) / 2.6, 0, 1);
        personagem.misturar({ andar: 1 - corre, correr: corre * (1 - voa) + 0.001, correr_rapido: corre * voa }, 0.15);
      }
    }
    personagem.acompanhar(rapidez);
  }

  /** Altura do chão sob os pés, com pedra baixa e tora em que se pode pisar. */
  #chao(): number {
    const { posicao: p, mapa } = this;
    let alto = mapa.altura(p.x, p.z);
    const base = alto;
    for (const c of mapa.perto(p.x, p.z)) {
      if (ehMuro(c)) continue;
      if (ehTora(c)) {
        const [x, z] = maisPerto(p.x, p.z, c);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < c.raio) alto = Math.max(alto, base + c.raio * 0.85 + Math.sqrt(c.raio * c.raio - d * d));
      } else if (c.topo < 3) {
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d < c.raio) alto = Math.max(alto, base + c.topo * Math.sqrt(1 - (d / c.raio) ** 2));
      }
    }
    // Só pisa no que já está abaixo dos pés: por baixo ou de lado, bate.
    return alto - base < DEGRAU || p.y > alto - DEGRAU ? alto : base;
  }

  #desviar(): void {
    const { posicao: p, velocidade: v, mapa } = this;
    const base = mapa.altura(p.x, p.z);
    const pes = p.y - base;
    for (const c of mapa.perto(p.x, p.z)) {
      const tora = ehTora(c);
      const muro = ehMuro(c);
      const [x, z] = tora || muro ? maisPerto(p.x, p.z, c) : [c.x, c.z];
      const [dx, dz] = [p.x - x, p.z - z];
      const d = Math.hypot(dx, dz) || 0.001;
      const falta = c.raio * (tora ? 0.92 : 1) + RAIO_DO_CORPO - d;
      if (falta <= 0) continue;
      const topo = tora ? c.raio * 1.7 : muro ? c.topo : c.topo * Math.sqrt(Math.max(0, 1 - (d / (c.raio + RAIO_DO_CORPO)) ** 2));
      if (pes > topo - DEGRAU) continue;
      const [nx, nz] = [dx / d, dz / d];
      const bate = -(v.x * nx + v.z * nz);
      p.x += nx * falta;
      p.z += nz * falta;
      if (bate <= 0) continue;
      v.x += nx * bate;
      v.z += nz * bate;
      // De frente na tora, tropeça por cima dela.
      if (tora && bate > 4 && this.estado !== 'caido' && this.estado !== 'levantando') {
        this.estado = 'tropeco';
        this.#tempo = 0;
        this.personagem.tocar('tropecar', { transicao: 0.08, velocidade: 1.25 });
        p.x -= nx * (falta + c.raio * 2 + 0.5);
        p.z -= nz * (falta + c.raio * 2 + 0.5);
        p.y = Math.max(p.y, base + c.raio * 1.2);
        this.noAr = true;
        v.set(-nx * 4.2, 1.6, -nz * 4.2);
        this.aoTropecar();
        return;
      }
    }
  }

  /** Ninguém sai do mapa: na borda, o mato vai segurando até parar. */
  #manterNaTrilha(dt: number): void {
    const { posicao: p, velocidade: v, mapa } = this;
    const z = limitar(p.z, ...mapa.limites(p.z));
    if (z !== p.z) {
      p.z = z;
      v.z = 0;
    }
    const u = mapa.desvio(p.x, p.z);
    const sobra = Math.abs(u) - mapa.largura(p.z);
    if (sobra <= 0) return;
    const lado = Math.sign(u);
    if (v.x * lado > 0) v.x *= Math.exp(-9 * dt);
    p.x -= lado * Math.min(sobra, (1.2 + sobra * 6) * dt);
    if (sobra > 1.5) p.x -= lado * (sobra - 1.5);
  }
}
