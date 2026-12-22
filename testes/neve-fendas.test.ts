import { describe, expect, it } from 'vitest';
import { PLANOS } from '../src/fases/neve/camera';
import { sortearPercurso } from '../src/fases/neve/percurso';
import { FENDAS, PENHASCO, Relevo } from '../src/fases/neve/relevo';
import { Prancha } from '../src/fases/neve/prancha';
import { PASSO } from '../src/motor/laco';
import { correr, type Corrida } from './robo';

/** Mais fundo que isto, abaixo da beira de saída, é dentro da fenda. */
const noBuraco = (relevo: Relevo, trilha: Corrida['trilha']) =>
  trilha.filter(p => {
    const f = relevo.fendaEm(p.z);
    return f && p.y < f.beira - 2;
  });

describe('fendas da neve', () => {
  it.each([1, 2, 3, 4, 5, 6])('quem vem embalado passa voando pelas duas, na semente %i', async semente => {
    const { fim, trilha } = await correr('neve', semente);
    expect(fim).toBe('concluir');
    expect(noBuraco(new Relevo(semente), trilha)).toEqual([]);
  });

  it.each([1, 2, 3])('quem freia antes delas cai, perde vida e segue do outro lado, na semente %i', async semente => {
    const quedas: number[] = [];
    let vida = 1;
    const { fim, trilha } = await correr('neve', semente, (_, { fase, personagem, placar }) => {
      const { z } = personagem.raiz.position;
      const perto = FENDAS.find(f => z > f.z - 45 && z < f.z + f.vao);
      if (perto && placar.vida < vida) quedas.push(perto.z);
      vida = placar.vida;
      return perto ? { ...fase.piloto(), pular: false, y: -1 } : fase.piloto();
    });
    expect(fim).toBe('concluir');
    // No máximo uma vez em cada fenda: voltar do outro lado não pode virar laço.
    expect(quedas.length).toBeGreaterThan(0);
    expect(quedas).toEqual([...new Set(quedas)]);
    expect(noBuraco(new Relevo(semente), trilha).length).toBeGreaterThan(0);
  });
});

describe('planos de câmera da neve', () => {
  it('no chão a direita do comando continua sendo a direita da tela', () => {
    for (const p of PLANOS) if (!p.noAr) expect(Math.abs(p.vista.volta)).toBeLessThan(1.25);
  });

  it('nenhum plano do chão termina em cima de um obstáculo', () => {
    for (let semente = 1; semente <= 12; semente++) {
      const { obstaculos } = sortearPercurso(new Relevo(semente), semente);
      for (const p of PLANOS) {
        if (p.noAr || p.ate > PENHASCO) continue;
        // Meio segundo de pista à vista depois do corte de volta.
        const perto = obstaculos.filter(o => o.z > p.ate && o.z < p.ate + 10 && Math.abs(o.x - new Relevo(semente).centroEm(o.z)) < 3);
        expect(perto, `semente ${semente}, plano até ${p.ate}`).toEqual([]);
      }
    }
  });
});

describe('rampas da neve', () => {
  it.each([1, 4, 8])('lançam quem passa reto por elas, na semente %i', semente => {
    const relevo = new Relevo(semente);
    for (const r of relevo.rampas) {
      const prancha = new Prancha(relevo);
      const z = r.z - r.comprimento - 3;
      prancha.por(relevo.centroEm(z) + r.u, z, Math.atan2(relevo.centroEm(r.z) - relevo.centroEm(z), r.z - z), 20);
      let noAr = 0;
      for (let i = 0; i < 180; i++) {
        prancha.passo(PASSO, { x: 0, y: 0, pular: false, pegada: false, encolher: false });
        if (prancha.posicao.z > r.z - 1) noAr = Math.max(noAr, prancha.tempoNoAr);
      }
      expect(noAr, `rampa em ${r.z.toFixed(0)}`).toBeGreaterThan(0.6);
    }
  });
});
