import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { corredorEm, sortearPercurso } from '../src/fases/neve/percurso';
import { FENDAS, PENHASCO, Relevo } from '../src/fases/neve/relevo';
import { Prancha } from '../src/fases/neve/prancha';
import { limitar } from '../src/motor/contas';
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
    // E cai mesmo, bem abaixo da beira de onde saiu.
    const relevo = new Relevo(semente);
    const fundo = trilha.filter(p => FENDAS.some(f => p.z > f.z && p.z < f.z + f.vao && p.y < relevo.altura(p.x, f.z - 1.5) - 4));
    expect(fundo.length).toBeGreaterThan(0);
  });
});

describe('descida fora da pista', () => {
  it.each([[1, 1], [3, 1], [6, 1], [2, -1], [3, -1], [4, -1]])('com a direção presa cai no máximo uma vez em cada fenda e chega ao fim, na semente %i, lado %i', async (semente, x) => {
    const quedas: number[] = [];
    let vida = 1;
    const { fim } = await correr('neve', semente, (_, { personagem, placar }) => {
      const { z } = personagem.raiz.position;
      const fenda = FENDAS.find(f => z > f.z - 2 && z < f.z + f.vao + 8);
      if (fenda && placar.vida < vida - 0.1) quedas.push(fenda.z);
      vida = placar.vida;
      return { x };
    });
    expect(fim).toBe('concluir');
    expect(quedas).toEqual([...new Set(quedas)]);
  });
});

describe('volta depois do tombo', () => {
  it.each([5, 8, 12])('põe quem bateu no começo do primeiro bosque no corredor livre, e não no meio da pista (semente %i)', async semente => {
    const relevo = new Relevo(semente);
    const alvo = sortearPercurso(relevo, semente).obstaculos.find(o => o.z > 61 && o.z < 71 && Math.abs(relevo.uEm(o.x, o.z)) < 9)!;
    const voltas: { z: number; desvio: number }[] = [];
    let anterior = 0;
    let vida = 1;
    await correr('neve', semente, (_, { fase, personagem, placar }) => {
      const { x, z } = personagem.raiz.position;
      if (anterior - z > 5 && z > 40) voltas.push({ z, desvio: Math.abs(relevo.uEm(x, z) - corredorEm(z, semente, relevo.larguraEm(z))) });
      anterior = z;
      vida = placar.vida;
      const frente = new Vector3(0, 0, 1).applyQuaternion(personagem.raiz.quaternion);
      const rumo = Math.atan2(frente.x, frente.z);
      // Até perto dele vai pelo corredor: há pedras na beira antes.
      return z > alvo.z - 24 && z < alvo.z && vida === 1 ? { x: limitar((rumo - Math.atan2(alvo.x - x, alvo.z - z)) * 3, -1, 1) } : fase.piloto();
    });
    expect(voltas.length).toBeGreaterThan(0);
    for (const v of voltas) expect(v.desvio, `voltou em z ${v.z.toFixed(0)}`).toBeLessThan(1);
  });
});

describe('rampas da neve', () => {
  it.each([8, 22, 29])('quem voa reto onde a pista faz curva é trazido de volta, na semente %i', async semente => {
    const relevo = new Relevo(semente);
    let fora = 0;
    await correr('neve', semente, (_, { fase, personagem }) => {
      const { x, y, z } = personagem.raiz.position;
      if (z < PENHASCO - 10) fora = Math.max(fora, Math.abs(relevo.uEm(x, z)) - relevo.larguraEm(z));
      const piloto = fase.piloto();
      const rampa = relevo.rampas.find(r => z > r.z - 130 && z < r.z + 70);
      if (!rampa) return piloto;
      if (z > rampa.z - 24 && z < rampa.z - 0.6) {
        return { x: limitar(-((relevo.centroEm(z + 10) + rampa.u - x) / 10) * 1.5, -1, 1), y: 1, pular: true };
      }
      return { ...piloto, x: y - relevo.altura(x, z) > 0.4 ? 0 : piloto.x!, y: 1, pular: false };
    });
    expect(fora).toBeLessThan(20);
  });

  it('nem o salto mais embalado acaba dentro da fenda', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const relevo = new Relevo(semente);
      for (const r of relevo.rampas) {
        const fenda = FENDAS.find(f => f.z > r.z);
        if (!fenda) continue;
        const prancha = new Prancha(relevo);
        const z = r.z - 22;
        prancha.por(relevo.centroEm(z) + r.u, z, Math.atan2(relevo.centroEm(r.z) - relevo.centroEm(z), r.z - z), 31);
        while (!prancha.noAr) prancha.passo(PASSO, { x: 0, y: 0, pular: prancha.posicao.z < r.z - 1, pegada: false, encolher: true });
        while (prancha.noAr) prancha.passo(PASSO, { x: 0, y: 0, pular: false, pegada: false, encolher: true });
        expect(prancha.posicao.z, `semente ${semente}, rampa em ${r.z.toFixed(0)}`).toBeLessThan(fenda.z - 4);
      }
    }
  });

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
