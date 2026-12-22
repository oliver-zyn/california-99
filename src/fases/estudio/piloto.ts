import { limitar } from '../../motor/contas';
import type { Comandos } from '../../motor/entrada';
import { CORRER, type Corredor } from '../calcada/corredor';
import type { Mundo } from '../calcada/mundo';
import type { Equipe } from './equipe';
import { BARRIL, type Trilho } from './mapa';
import type { Mecanismos } from './mecanismos';

/** Joga sozinho para o teste do robô: segue o trilho, desvia, pula o que é baixo e espera a grade subir. */
export class Piloto {
  #lado = 0;
  #pisca = false;
  #segurar = 0;
  #preso = 0;

  constructor(
    private readonly mundo: Mundo,
    private readonly trilho: Trilho,
    private readonly equipe: Equipe,
    private readonly mecanismos: Mecanismos,
  ) {}

  /** `s` é quanto do trilho já foi andado; `vista`, o rumo da câmera. */
  comandos(j: Corredor, s: number, vista: number): Partial<Comandos> {
    this.#pisca = !this.#pisca;
    if (j.estado === 'preso') return { pular: this.#pisca };
    const { x, z } = j.posicao;

    // Em que ponto do trilho, e com que desvio, o caminho está mais livre.
    let [melhor, menor] = [this.#lado, Infinity];
    for (let lado = -4; lado <= 4; lado += 0.4) {
      let custo = Math.abs(lado) * 0.5 + Math.abs(lado - this.#lado) * 0.7;
      let [ax, az] = [x, z];
      for (let d = 1; d <= 7; d += 0.5) {
        const [tx, tz] = this.trilho.ponto(s + d);
        const r = this.trilho.rumo(s + d);
        const k = Math.min(1, d / 2.6);
        const [px, pz] = [x + (tx + Math.cos(r) * lado - x) * k, z + (tz - Math.sin(r) * lado - z) * k];
        if (!this.mundo.livre(px, pz, 0.45)) custo += (this.#baixo(px, pz) ? 9 : 34) / (d + 0.5);
        for (const p of this.equipe.ativas) {
          if (p.fora || Math.hypot(p.posicao.x - px, p.posicao.z - pz) > (p.persegue ? 1.5 : 0.75)) continue;
          custo += (p.persegue ? 10 : 7) / (d + 0.5);
        }
        [ax, az] = [px, pz];
      }
      custo += Math.hypot(ax - x, az - z) < 0.5 ? 20 : 0;
      if (custo < menor) [melhor, menor] = [lado, custo];
    }
    this.#lado = melhor;
    const [tx, tz] = this.trilho.ponto(s + 2.6);
    const r = this.trilho.rumo(s + 2.6);
    const [dx, dz] = [tx + Math.cos(r) * melhor - x, tz - Math.sin(r) * melhor - z];
    const d = Math.hypot(dx, dz) || 1;
    const [ux, uz] = [dx / d, dz / d];
    // O controle é relativo à câmera: a direita da tela é o rumo dela menos um quarto de volta.
    const [sen, cos] = [Math.sin(vista), Math.cos(vista)];
    const anda = (forca = 1): Partial<Comandos> => ({ x: limitar(-(ux * cos - uz * sen) * forca, -1, 1), y: limitar((ux * sen + uz * cos) * forca, -1, 1) });
    if (j.noAr) return { ...anda(), pular: this.#segurar-- > 0 };

    this.#preso = j.rapidez < 0.8 ? this.#preso + 1 : 0;
    const pula = () => {
      this.#segurar = 34;
      this.#preso = 0;
      return { ...anda(), pular: true };
    };
    for (const g of this.mecanismos.grades) {
      const falta = (g.x - x) * Math.sign(ux);
      if (Math.abs(z - g.z) < 6 && falta > 0 && falta < 3.4 && (g.aberta < 0.99 || falta > 2.2) && g.aberta < 0.8) return anda(falta < 1.6 ? -0.4 : 0);
    }
    for (const l of this.mecanismos.lasers) {
      const falta = Math.abs(l.x - x);
      if ((l.x - x) * ux > 0 && falta < 1.5 && falta > 0.3 && l.falta < 0.45 && z > l.z0 && z < l.z1) return pula();
    }
    for (const b of this.mecanismos.barris) {
      const falta = b.x - x;
      if (falta > 0 && falta < 2.7 && Math.abs(b.z - z) < 1.1 && b.x > BARRIL.ate + 0.5) return pula();
    }
    const alcance = 0.95 + j.rapidez * 0.15;
    const frente = [0.55, alcance].some(a => this.#baixo(x + ux * a, z + uz * a));
    if (frente && (j.rapidez > 2.5 || this.#preso > 6)) return pula();
    if (this.#preso > 90) return pula();
    const perto = this.equipe.ativas.some(p => p.persegue && !p.fora && Math.hypot(p.posicao.x - x, p.posicao.z - z) < 1.7);
    return { ...anda(j.rapidez > CORRER * 2 ? 0.9 : 1), acao: perto };
  }

  /** Há algo aqui que dá para pular? */
  #baixo(x: number, z: number): boolean {
    let [sim, alto] = [false, false];
    this.mundo.perto(x, z, 0.35, q => {
      if (Math.abs(x - q.x) > q.hx + 0.35 || Math.abs(z - q.z) > q.hz + 0.35 || q.topo < 0.43 || (q.base ?? 0) > 1.7) return;
      if (q.topo < 1.3) sim = true;
      else alto = true;
    });
    return sim && !alto;
  }
}
