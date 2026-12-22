import { Scene, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraJogo } from '../src/motor/camera';
import { carregarCodigo, FASES } from '../src/motor/fases';
import { Fisica, prepararFisica } from '../src/motor/fisica';
import { Laco } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { SOM_MUDO } from '../src/motor/som';
import { Sorteio } from '../src/motor/sorteio';
import type { Contexto } from '../src/motor/tipos';
import { EntradaDoRobo } from './robo';

/** Em quantos arquivos `taxa-N.test.ts` as fases se dividem. */
export const PARTES_DA_TAXA = 4;
/** Nestes instantes, 12 por segundo, os quadros de 60, 144 e 240 Hz caem juntos. */
const JUNTOS = 12;

/** Joga a fase com o piloto e o laço do jogo, como num monitor de `hz` quadros por segundo. */
export async function jogarNaTaxa(id: string, hz: number, semente = 3) {
  await prepararFisica();
  const fisica = new Fisica();
  const entrada = new EntradaDoRobo();
  const placar = new Placar();
  const personagem = new Personagem('buck');
  let fim = '';
  let passos = 0;
  const contexto: Contexto = {
    cena: new Scene(), camera: new CameraJogo(), fisica, entrada, personagem, placar, semente,
    painel: PAINEL_NULO, som: SOM_MUDO, sorteio: new Sorteio(semente), quieto: false,
    congelar: s => laco.congelar(s),
    concluir: () => (fim ||= 'concluir'),
    falhar: () => (fim ||= 'falhar'),
  };
  const fase = (await carregarCodigo(id))(contexto);
  const laco = new Laco(
    dt => {
      if (fim) return;
      passos++;
      entrada.ler(fase.piloto());
      fisica.passo();
      fase.passo(dt);
      if (placar.passo(dt)) fim ||= 'falhar';
    },
    (alfa, dt) => fase.desenhar(alfa, dt),
  );
  await fase.carregar(() => undefined);
  fase.iniciar();
  const fotos: Vector3[] = [];
  for (let quadro = 1; quadro < hz * 240 && !fim; quadro++) {
    laco.quadro(1 / hz);
    if (quadro % (hz / JUNTOS) === 0) fotos.push(personagem.raiz.position.clone());
  }
  fase.encerrar();
  fisica.liberar();
  const { pontos, vida, tempo, estrelas } = placar;
  return { fim, passos, placar: { pontos, vida, tempo, estrelas }, fotos };
}

export function compararTaxas(parte: number): void {
  const ids = FASES.map(f => f.id).filter((_, i) => i % PARTES_DA_TAXA === parte - 1);
  describe('taxa do monitor', () => {
    it.each(ids)('a partida da fase %s é a mesma a 60, 144 e 240 Hz', async id => {
      const base = await jogarNaTaxa(id, 60);
      expect(base.fim).toBe('concluir');
      for (const hz of [144, 240]) {
        const outra = await jogarNaTaxa(id, hz);
        expect({ ...outra, fotos: outra.fotos.length }, `${hz} Hz`).toEqual({ ...base, fotos: base.fotos.length });
        // Também entre dois passos e parado numa batida, ele aparece no mesmo lugar.
        expect(Math.max(...base.fotos.map((onde, i) => onde.distanceTo(outra.fotos[i]!))), `metros, a ${hz} Hz`).toBeLessThan(0.01);
      }
    }, 120_000);
  });
}
