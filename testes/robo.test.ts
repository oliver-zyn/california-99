import { Scene } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CameraJogo } from '../src/motor/camera';
import type { Acao, Comandos, Entrada } from '../src/motor/entrada';
import { carregarCodigo, FASES } from '../src/motor/fases';
import { Fisica, prepararFisica } from '../src/motor/fisica';
import { PASSO } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { SOM_MUDO } from '../src/motor/som';
import { Sorteio } from '../src/motor/sorteio';
import type { Contexto, Fase } from '../src/motor/tipos';

/** Entrada movida pelo piloto da fase, com os mesmos "apertou" e "soltou" do jogo. */
class EntradaDoRobo implements Entrada {
  mover = { x: 0, y: 0 };
  #agora: Partial<Comandos> = {};
  #antes: Partial<Comandos> = {};
  ler(comandos: Partial<Comandos>): void {
    this.#antes = this.#agora;
    this.#agora = comandos;
    this.mover = { x: comandos.x ?? 0, y: comandos.y ?? 0 };
  }
  #vale = (c: Partial<Comandos>, acao: Acao) => acao !== 'pausar' && !!c[acao];
  segurando = (acao: Acao) => this.#vale(this.#agora, acao);
  apertou = (acao: Acao) => this.#vale(this.#agora, acao) && !this.#vale(this.#antes, acao);
  soltou = (acao: Acao) => !this.#vale(this.#agora, acao) && this.#vale(this.#antes, acao);
  vibrar(): void {}
}

export interface Corrida {
  fim: 'concluir' | 'falhar' | 'tempo';
  segundos: number;
  placar: Placar;
  /** Posição do personagem a cada décimo de segundo. */
  trilha: { x: number; y: number; z: number }[];
}

async function correr(id: string, semente: number): Promise<Corrida> {
  const fisica = new Fisica();
  const entrada = new EntradaDoRobo();
  const placar = new Placar();
  const camera = new CameraJogo();
  const personagem = new Personagem('buck');
  let fim: Corrida['fim'] = 'tempo';
  const contexto: Contexto = {
    cena: new Scene(), camera, fisica, entrada, personagem, placar, semente,
    painel: PAINEL_NULO, som: SOM_MUDO, sorteio: new Sorteio(semente), quieto: true,
    congelar() {},
    concluir: () => (fim = 'concluir'),
    falhar: () => (fim = 'falhar'),
  };
  const fase: Fase = (await carregarCodigo(id))(contexto);
  await fase.carregar(() => undefined);
  fase.iniciar();
  const trilha: Corrida['trilha'] = [];
  let passos = 0;
  for (; passos < 60 * 240 && fim === 'tempo'; passos++) {
    entrada.ler(fase.piloto());
    fisica.passo();
    fase.passo(PASSO);
    if (placar.passo(PASSO)) fim = 'falhar';
    if (passos % 6) continue;
    fase.desenhar(1, PASSO * 6);
    const { x, y, z } = personagem.raiz.position;
    trilha.push({ x, y, z });
  }
  fase.encerrar();
  fisica.liberar();
  return { fim, segundos: passos * PASSO, placar, trilha };
}

beforeAll(prepararFisica);

describe.each(FASES.map(f => f.id))('robô na fase %s', id => {
  it.each([1, 2, 3, 4, 5, 6])('chega ao fim na semente %i sem sair do mapa nem ficar preso', async semente => {
    const { fim, segundos, placar, trilha } = await correr(id, semente);
    console.log(id, semente, fim, segundos.toFixed(1), placar.pontos, placar.vida.toFixed(2), placar.estrelas);
    expect(fim).toBe('concluir');
    for (const p of trilha) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    // Nunca mais de 6 s no mesmo lugar.
    for (let i = 60; i < trilha.length; i++) {
      const [a, b] = [trilha[i - 60]!, trilha[i]!];
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(1);
    }
  });
});
