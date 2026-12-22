import { TAU } from '../../motor/contas';
import type { Corredor } from '../calcada/corredor';
import type { Mundo, Solido } from '../calcada/mundo';
import { BARRIL, type Barril, type Grade, type Laser, type Mapa, type Vaivem } from './mapa';

export const ALTO_DO_LASER = 0.55;
export const GRADE_ABERTA = 2.7;
const LIGADO = 1.5;

export interface LaserVivo extends Laser {
  ligado: boolean;
  /** Segundos até acender; 0 quando aceso. */
  falta: number;
}

export interface GradeViva extends Grade {
  solido: Solido;
  aberta: number;
}

export interface VaivemVivo extends Vaivem {
  solido: Solido;
  /** Posição e sentido (-1 a 1) deste passo e a posição do anterior. */
  x: number;
  z: number;
  antesX: number;
  antesZ: number;
  indo: number;
}

export interface BarrilVivo extends Barril {
  x: number;
  antes: number;
  /** Já derrubou nesta volta. */
  bateu: boolean;
}

export interface AvisosDoCenario {
  laser(): void;
  barril(sentido: number): void;
  /** Uma grade bateu no chão. */
  grade(x: number, z: number): void;
}

/** Quanto a grade está levantada no instante `t` do ciclo: aberta, cai de uma vez, espera e sobe. */
export function abertura(t: number, periodo: number): number {
  const [cai, fechada, sobe] = [0.35, 1.0, 1.1];
  const aberta = periodo - cai - fechada - sobe;
  if (t < aberta) return 1;
  if (t < aberta + cai) return 1 - ((t - aberta) / cai) ** 2;
  if (t < aberta + cai + fechada) return 0;
  return (t - aberta - cai - fechada) / sobe;
}

/** O que se mexe sozinho nos cenários, sempre no mesmo ritmo: dá para olhar, esperar e passar. */
export class Mecanismos {
  readonly lasers: LaserVivo[];
  readonly grades: GradeViva[];
  readonly vaivens: VaivemVivo[];
  readonly barris: BarrilVivo[];

  constructor(
    mapa: Mapa,
    private readonly mundo: Mundo,
    private readonly avisos: AvisosDoCenario,
  ) {
    this.lasers = mapa.lasers.map(l => ({ ...l, ligado: false, falta: 1 }));
    this.grades = mapa.grades.map(g => ({ ...g, aberta: 1, solido: { x: g.x, z: g.z, hx: 0.1, hz: g.hz, topo: 6, base: GRADE_ABERTA } }));
    this.vaivens = mapa.vaivens.map(v => ({
      ...v, x: v.de[0], z: v.de[1], antesX: v.de[0], antesZ: v.de[1], indo: 1,
      solido: { x: v.de[0], z: v.de[1], hx: v.hx, hz: v.hz, topo: v.topo, base: v.base },
    }));
    this.barris = mapa.barris.map(b => ({ ...b, x: BARRIL.de, antes: BARRIL.de, bateu: false }));
    mundo.moveis.push(...this.grades.map(g => g.solido), ...this.vaivens.map(v => v.solido));
  }

  passo(tempo: number, jogador: Corredor): void {
    const { posicao: p } = jogador;
    const solto = jogador.estado === 'livre' && jogador.protegido <= 0;
    for (const l of this.lasers) {
      const t = (tempo + l.fase) % l.periodo;
      l.ligado = t < LIGADO;
      l.falta = l.ligado ? 0 : l.periodo - t;
      if (l.ligado && solto && Math.abs(p.x - l.x) < 0.24 && p.z > l.z0 && p.z < l.z1 && p.y < ALTO_DO_LASER) this.avisos.laser();
    }
    for (const g of this.grades) {
      const antes = g.aberta;
      g.aberta = abertura((tempo + g.fase) % g.periodo, g.periodo);
      if (antes > 0 && g.aberta === 0) this.avisos.grade(g.x, g.z);
      // Quem está bem embaixo segura a grade: ela nunca esmaga.
      const embaixo = Math.abs(p.x - g.x) < 0.5 && Math.abs(p.z - g.z) < g.hz && p.y < 1;
      g.solido.base = embaixo ? GRADE_ABERTA : g.aberta * GRADE_ABERTA;
      if (embaixo) g.aberta = Math.max(g.aberta, 0.75);
    }
    for (const v of this.vaivens) {
      const a = ((tempo + v.fase) / v.periodo) * TAU;
      const k = 0.5 - Math.cos(a) * 0.5;
      [v.antesX, v.antesZ] = [v.x, v.z];
      v.solido.x = v.x = v.de[0] + (v.ate[0] - v.de[0]) * k;
      v.solido.z = v.z = v.de[1] + (v.ate[1] - v.de[1]) * k;
      v.indo = Math.sin(a);
    }
    const trecho = BARRIL.de - BARRIL.ate;
    for (const b of this.barris) {
      b.antes = b.x;
      b.x = BARRIL.de - Math.min(trecho, ((tempo + b.fase) % BARRIL.periodo) * BARRIL.rapidez);
      if (b.x > b.antes) {
        b.antes = b.x;
        b.bateu = false;
      }
      if (b.bateu || !solto || b.x <= BARRIL.ate) continue;
      if (Math.hypot(p.x - b.x, p.z - b.z) < BARRIL.raio + 0.26 && p.y < BARRIL.raio * 1.5) {
        b.bateu = true;
        this.avisos.barril(-1);
      }
    }
  }

  liberar(): void {
    this.mundo.moveis.length = 0;
  }
}
