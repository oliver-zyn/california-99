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
import type { Comandos } from '../src/motor/entrada';
import type { Contexto, Fase } from '../src/motor/tipos';
import { EntradaDoRobo, montarPecas } from './robo';

/** Em quantos arquivos `taxa-N.test.ts` as fases se dividem. */
export const PARTES_DA_TAXA = 4;
/** Nestes instantes, 12 por segundo, os quadros de 60, 144 e 240 Hz caem juntos. */
const JUNTOS = 12;

/** A fase carregada e ligada ao laço do jogo, como no navegador. `comandos` diz o que o jogador aperta a cada passo. */
export async function montarFase(id: string, semente: number, comandos: (fase: Fase) => Partial<Comandos>) {
  await prepararFisica();
  const fisica = new Fisica();
  const entrada = new EntradaDoRobo();
  const placar = new Placar();
  const pecas = montarPecas(id, entrada, placar);
  const { olhar, cinema, controles } = pecas;
  const camera = new CameraJogo();
  const personagem = new Personagem('buck');
  const estado = { fim: '', passos: 0 };
  const contexto: Contexto = {
    cena: new Scene(), camera, fisica, ...pecas, personagem, placar, semente,
    painel: PAINEL_NULO, som: SOM_MUDO, sorteio: new Sorteio(semente), quieto: false,
    congelar: s => laco.congelar(s),
    concluir: () => (estado.fim ||= 'concluir'),
    falhar: () => (estado.fim ||= 'falhar'),
  };
  const fase = (await carregarCodigo(id))(contexto);
  const laco = new Laco(
    dt => {
      if (estado.fim) return;
      estado.passos++;
      entrada.ler(comandos(fase));
      fisica.passo();
      cinema.passo(dt);
      fase.passo(dt);
      if (!cinema.ativa) controles.passo(dt);
      if (placar.passo(dt)) estado.fim ||= 'falhar';
    },
    (alfa, dt) => {
      olhar.atualizar(dt);
      fase.desenhar(alfa, dt);
    },
  );
  await fase.carregar(() => undefined);
  fase.iniciar();
  const encerrar = () => {
    fase.encerrar();
    fisica.liberar();
  };
  return { cena: contexto.cena, laco, olhar, cinema, controles, camera, personagem, placar, estado, encerrar };
}

/** Joga a fase com o piloto, como num monitor de `hz` quadros por segundo. */
export async function jogarNaTaxa(id: string, hz: number, semente = 3) {
  const { laco, personagem, placar, estado, encerrar } = await montarFase(id, semente, fase => fase.piloto());
  const fotos: Vector3[] = [];
  for (let quadro = 1; quadro < hz * 240 && !estado.fim; quadro++) {
    laco.quadro(1 / hz);
    if (quadro % (hz / JUNTOS) === 0) fotos.push(personagem.raiz.position.clone());
  }
  encerrar();
  const { pontos, vida, tempo, estrelas } = placar;
  return { ...estado, placar: { pontos, vida, tempo, estrelas }, fotos };
}

export function compararTaxas(parte: number): void {
  const ids = FASES.map(f => f.id).filter((_, i) => i % PARTES_DA_TAXA === parte - 1);
  describe('taxa do monitor', () => {
    it.each(ids)('a partida da fase %s é a mesma a 60, 144 e 240 Hz', async id => {
      const base = await jogarNaTaxa(id, 60);
      expect(base.fim).toBe('concluir');
      for (const hz of [144, 240]) {
        const outra = await jogarNaTaxa(id, hz);
        // O fim pode cair bem no instante de uma foto: a última conta ou não conforme o arredondamento.
        const fotos = Math.min(base.fotos.length, outra.fotos.length);
        expect(Math.max(base.fotos.length, outra.fotos.length) - fotos).toBeLessThanOrEqual(1);
        expect({ ...outra, fotos }, `${hz} Hz`).toEqual({ ...base, fotos });
        // Também entre dois passos e parado numa batida, ele aparece no mesmo lugar.
        expect(Math.max(...base.fotos.slice(0, fotos).map((onde, i) => onde.distanceTo(outra.fotos[i]!))), `metros, a ${hz} Hz`).toBeLessThan(0.01);
      }
    }, 120_000);
  });
}
