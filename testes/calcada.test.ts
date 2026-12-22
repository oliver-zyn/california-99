import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Corredor, PARADO } from '../src/fases/calcada/corredor';
import { Gentes } from '../src/fases/calcada/gente';
import { CRUZAMENTOS, FIM, LADO_DIREITO, LADO_ESQUERDO, paredesDaRua, RUA, sortearMapa } from '../src/fases/calcada/mapa';
import { type Avisos, Multidao, type Pessoa } from '../src/fases/calcada/multidao';
import { Mundo } from '../src/fases/calcada/mundo';
import { PASSO } from '../src/motor/laco';
import { correr, semTravar, vigiarTremida } from './robo';

const mudo: Avisos = { esbarrou() {}, agarrou() {}, soltou() {}, derrubou() {}, saltou() {}, quicou() {} };

describe('corrida na calçada', () => {
  it.each([11, 12, 13])('dura de 60 a 120 s na semente %i e não sai da calçada', async semente => {
    const { fim, segundos, placar, trilha } = await correr('calcada', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.pontos).toBeGreaterThan(1000);
    semTravar(trilha);
    for (const { x, y } of trilha) {
      expect(x).toBeGreaterThan(LADO_DIREITO - 0.01);
      expect(x).toBeLessThan(LADO_ESQUERDO + 0.01);
      expect(y).toBeGreaterThan(-0.3);
      expect(y).toBeLessThan(9);
    }
  });

  it.each([1, 2, 3])('esbarrar em todo mundo, na semente %i, tira tempo e não vida', async semente => {
    // Para antes da primeira rua, onde há carros: até ali só dá para esbarrar.
    const parada = CRUZAMENTOS[0]! - RUA / 2 - 4;
    const { placar, segundos } = await correr('calcada', semente, (_, { personagem }) => ({ y: personagem.raiz.position.z < parada ? 1 : 0 }));
    expect(placar.tempo).toBeLessThan(300 - segundos - 1);
    expect(placar.vida).toBe(1);
  });

  it('ninguém treme entre um passo e outro, do começo ao quadro final', async () => {
    const vigia = vigiarTremida();
    await correr('calcada', 1, (_, partida) => (vigia.olhar(partida), partida.fase.piloto()));
    expect(vigia.tremidas).toBe(0);
  });

  it('o mapa muda com a semente e guarda sempre de 3 a 6 estrelas', () => {
    const mapas = [1, 2, 3, 4].map(sortearMapa);
    expect(new Set(mapas.map(m => JSON.stringify(m.gente))).size).toBe(4);
    for (const m of mapas) {
      expect(m.estrelas.length).toBeGreaterThanOrEqual(3);
      expect(m.estrelas.length).toBeLessThanOrEqual(6);
      for (const { z } of m.estrelas) expect(z).toBeLessThan(FIM + 1);
    }
  });
});

describe('gente na calçada', () => {
  const povoar = (semente: number) => {
    const mapa = sortearMapa(semente);
    const mundo = new Mundo();
    mundo.por(...paredesDaRua(), ...mapa.solidos);
    const multidao = new Multidao(mundo, mudo, semente);
    multidao.povoar(new Scene(), new Gentes(), mapa.gente);
    return { mundo, multidao };
  };

  it.each([1, 2, 3, 4, 5])('pedestres vizinhos nunca usam o mesmo modelo, na semente %i', semente => {
    const { multidao } = povoar(semente);
    const comuns = multidao.pessoas.filter(p => p.papel === 'passante' || p.papel === 'parado');
    expect(new Set(comuns.map(p => p.figura.modelo)).size).toBeGreaterThan(6);
    const porZ = [...comuns].sort((a, b) => a.posicao.z - b.posicao.z);
    const iguais = porZ.filter((p: Pessoa, i) => {
      const q = porZ[i + 1];
      return q && q.figura.modelo === p.figura.modelo && Math.hypot(p.posicao.x - q.posicao.x, p.posicao.z - q.posicao.z) < 4;
    });
    expect(iguais).toHaveLength(0);
  });

  it('ninguém entra nas lojas nem anda no meio da avenida', () => {
    const { mundo, multidao } = povoar(3);
    const jogador = new Corredor(mundo);
    jogador.por(0, 0, 40, 0);
    for (let i = 0; i < 60 * 20; i++) {
      jogador.passo(PASSO, { ...PARADO, y: 1 }, 0);
      multidao.passo(PASSO, i * PASSO, jogador, false);
    }
    for (const p of multidao.pessoas) {
      expect(p.posicao.x).toBeGreaterThan(LADO_DIREITO - 0.5);
      expect(p.posicao.x).toBeLessThan(LADO_ESQUERDO + 1.5);
    }
  });
});

describe('quem corre a pé', () => {
  const saltar = (passosSegurando: number) => {
    const c = new Corredor(new Mundo());
    let alto = 0;
    for (let i = 0; i < 90; i++) {
      c.passo(PASSO, { ...PARADO, pular: i === 0, segurandoPulo: i < passosSegurando }, 0);
      alto = Math.max(alto, c.posicao.y);
    }
    expect(c.noAr).toBe(false);
    return alto;
  };

  it('pula mais alto quando segura o botão', () => {
    expect(saltar(40)).toBeGreaterThan(saltar(2) + 0.4);
  });

  it('pula o botão apertado um instante antes de pousar', () => {
    const c = new Corredor(new Mundo());
    let pulos = 0;
    c.aoPular = () => pulos++;
    let antes = new Vector3();
    for (let i = 0; i < 120; i++) {
      const pertoDoChao = c.noAr && c.velocidade.y < 0 && c.posicao.y < 0.35 && antes.y >= 0.35;
      antes = c.posicao.clone();
      c.passo(PASSO, { ...PARADO, pular: i === 0 || pertoDoChao, segurandoPulo: false }, 0);
    }
    expect(pulos).toBeGreaterThanOrEqual(2);
  });

  it('não atravessa parede nem empurrando com tudo', () => {
    const mundo = new Mundo();
    mundo.por({ x: 0, z: 5, hx: 4, hz: 0.1, topo: 3 });
    const c = new Corredor(mundo);
    for (let i = 0; i < 180; i++) c.passo(PASSO, { ...PARADO, y: 1, empurrar: i % 60 === 0, disparar: true }, 0);
    expect(c.posicao.z).toBeLessThan(5);
  });
});
