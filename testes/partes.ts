import { type Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { FASES } from '../src/motor/fases';
import { correr, semTravar } from './robo';
import { sobras } from './sobras';

/** Em quantos arquivos `robo-N.test.ts` as corridas se dividem: o Vitest roda os arquivos ao mesmo tempo. */
export const PARTES = 8;
const SEMENTES = [1, 2, 3, 4, 5, 6];

/** Corridas em volta, para as fases demoradas caírem em partes diferentes. Fase nova entra sozinha. */
export const corridasDaParte = (parte: number) =>
  FASES.flatMap(f => SEMENTES.map(semente => ({ id: f.id, semente }))).filter((_, i) => i % PARTES === parte - 1);

/** O robô chega ao fim de cada fase em seis sementes, e uma das corridas confere o que sobrou na placa de vídeo. */
export function jogarParte(parte: number): void {
  describe('robô', () => {
    it.each(corridasDaParte(parte))('chega ao fim da fase $id na semente $semente sem ficar preso', async ({ id, semente }) => {
      let cena: Scene | undefined;
      const { fim, trilha } = await correr(id, semente, (_, partida) => {
        cena = partida.cena;
        return partida.fase.piloto();
      });
      expect(fim).toBe('concluir');
      semTravar(trilha);
      if (semente === SEMENTES[0]) expect(sobras(cena!), 'o que a fase deixou na placa de vídeo').toEqual([]);
    });
  });
}
