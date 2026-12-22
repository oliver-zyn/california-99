import type { Group, Scene } from 'three';
import { Sorteio } from '../../motor/sorteio';
import type { Corredor } from './corredor';
import { CRUZAMENTOS } from './mapa';

export const TOPO_DO_CARRO = 1.38;
const COMPRIMENTO = 4.5;
const LARGURA = 1.86;
/** Metros de rua, de ponta a ponta, em que os carros de um cruzamento existem. */
const TRECHO = 108;

interface Carro {
  objeto: Group | null;
  x: number;
  z: number;
  antes: number;
  sentido: 1 | -1;
  cruzamento: number;
  faseX: number;
  rapidez: number;
  buzinou: boolean;
}

/** Carros que cortam a calçada nos cruzamentos. Passam em intervalos certos: dá para esperar ou pular. */
export class Cruzamentos {
  readonly carros: Carro[] = [];

  constructor(semente: number) {
    const s = new Sorteio(semente * 17 + 3);
    CRUZAMENTOS.forEach((z, cruzamento) => {
      for (const sentido of [-1, 1] as const) {
        const rapidez = 8.5 + cruzamento * 0.8;
        const comeco = s.entre(0, TRECHO);
        const quantos = cruzamento < 2 ? 2 : 3;
        for (let k = 0; k < quantos; k++) {
          this.carros.push({
            objeto: null, x: 0, antes: 0, z: z + sentido * 3.1, sentido, cruzamento, rapidez, buzinou: false,
            faseX: comeco + (k * TRECHO) / quantos,
          });
        }
      }
    });
  }

  montar(cena: Scene, criar: (sorte: number) => Group | null): void {
    this.carros.forEach((c, i) => {
      c.objeto = criar((i * 0.377) % 1);
      if (!c.objeto) return;
      c.objeto.rotation.y = c.sentido > 0 ? Math.PI / 2 : -Math.PI / 2;
      cena.add(c.objeto);
    });
  }

  passo(tempo: number, jogador: Corredor, aoBuzinar: (perto: number) => void): Carro | null {
    let bateu: Carro | null = null;
    const { posicao: j } = jogador;
    for (const c of this.carros) {
      const novo = ((tempo * c.rapidez + c.faseX) % TRECHO) - TRECHO / 2;
      const x = novo * c.sentido;
      c.antes = Math.abs(x - c.x) > 5 ? x : c.x;
      c.x = x;
      const dz = Math.abs(j.z - c.z);
      if (dz > 40) continue;
      const falta = (j.x - x) * c.sentido;
      if (dz < 5 && falta > 3 && falta < 16) {
        if (!c.buzinou) aoBuzinar(1 - falta / 20);
        c.buzinou = true;
      } else if (falta < -4) c.buzinou = false;
      if (dz < LARGURA / 2 + 0.25 && Math.abs(j.x - x) < COMPRIMENTO / 2 + 0.25 && j.y < TOPO_DO_CARRO - 0.3) bateu = c;
    }
    return bateu;
  }

  /** Segundos até um carro ocupar o ponto (x, z), ou Infinity. Negativo não sai: o carro que está lá dá 0. */
  chegada(x: number, z: number): number {
    let menor = Infinity;
    for (const c of this.carros) {
      if (Math.abs(z - c.z) > LARGURA / 2 + 0.6) continue;
      const falta = (x - c.x) * c.sentido;
      if (falta < -COMPRIMENTO / 2 - 0.8) continue;
      menor = Math.min(menor, Math.max(0, (falta - COMPRIMENTO / 2 - 0.6) / c.rapidez));
    }
    return menor;
  }

  desenhar(alfa: number, z: number): void {
    for (const c of this.carros) {
      if (!c.objeto) continue;
      c.objeto.visible = Math.abs(c.z - z) < 90;
      c.objeto.position.set(c.antes + (c.x - c.antes) * alfa, -0.14, c.z);
    }
  }
}
