import { degrau } from '../../motor/contas';
import { escrever } from '../../motor/painel/fonte';
import type { Instrumento } from '../../motor/painel/instrumentos';

interface Linha {
  texto: string;
  /** Rótulo pequeno em cima de um grupo de nomes. */
  rotulo?: boolean;
}
const titulo = (texto: string): Linha => ({ texto, rotulo: true });
const nome = (texto: string): Linha => ({ texto });

/** Os créditos completos, com licenças e endereços, estão em CREDITOS.md. */
export const PAGINAS: readonly (readonly Linha[])[] = [
  [titulo('STARRING'), nome('RAY'), nome('MILO'), nome('BUCK'), nome('DUTCH')],
  [titulo('BODIES'), nome('MAKEHUMAN COMMUNITY'), titulo('MOVES'), nome('QUATERNIUS'), titulo('ROCK, BARK AND LEAVES'), nome('POLY HAVEN')],
  [titulo('BUILT WITH'), nome('THREE.JS'), nome('RAPIER'), titulo('PLAYED BY'), nome('YOU')],
];
export const SEGUNDOS_POR_PAGINA = 2.9;

/** Créditos por cima da cena: ocupam a tela, fora do quadro do painel. */
export class Creditos implements Instrumento {
  readonly semMoldura = true;
  tempo = 0;

  desenhar(g: CanvasRenderingContext2D): void {
    const qual = Math.floor(this.tempo / SEGUNDOS_POR_PAGINA);
    const pagina = PAGINAS[qual];
    if (!pagina) return;
    const t = this.tempo - qual * SEGUNDOS_POR_PAGINA;
    const alfa = degrau(0, 0.35, t) * degrau(SEGUNDOS_POR_PAGINA, SEGUNDOS_POR_PAGINA - 0.35, t);
    g.save();
    g.globalAlpha *= alfa;
    let y = -330 - (1 - degrau(0, 0.5, t)) * 24;
    for (const { texto, rotulo } of pagina) {
      if (rotulo) y += 26;
      escrever(g, texto, 0, y, rotulo
        ? { altura: 25, cor: '#d9ff1f', peso: 1.2, relevo: 'rgba(0,0,0,.7)' }
        : { altura: 44, cor: '#f4f6ff', peso: 1.35, relevo: 'rgba(0,0,0,.75)', brilho: 'rgba(120,90,255,.45)' });
      y += rotulo ? 46 : 66;
    }
    g.restore();
  }
}
