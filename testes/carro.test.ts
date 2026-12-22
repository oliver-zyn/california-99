import { readFileSync } from 'node:fs';
import { InstancedMesh, Matrix4, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FURO, sortearEstrelas } from '../src/fases/carro/alvos';
import { Perseguidora, vistaDeCorrida } from '../src/fases/carro/camera';
import { Carro, CARRO } from '../src/fases/carro/carro';
import { terreno } from '../src/fases/carro/cenario/colina';
import { COLINA, MIRANTE, naAgua, NIVEL_DO_RIO, Percurso, RIO, SAIDA, SALTO } from '../src/fases/carro/percurso';
import { Frota } from '../src/fases/carro/frota';
import { Piloto } from '../src/fases/carro/piloto';
import { TIPOS, Transito, type Tipo } from '../src/fases/carro/transito';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Sorteio } from '../src/motor/sorteio';
import { correr, vigiarTremida } from './robo';

const pista = new Percurso();

/** Lugar na pista de cada ponto da trilha. */
function lugares(trilha: readonly { x: number; y: number; z: number }[]) {
  let s = 0;
  return trilha.map(p => {
    const l = pista.achar(p.x, p.z, s);
    s = l.s;
    return { ...l, y: p.y };
  });
}

function naPista(trilha: readonly { x: number; y: number; z: number }[]): void {
  for (const { s, u, y } of lugares(trilha)) {
    if (s > MIRANTE) continue;
    expect(Math.abs(u), `lado em s=${s.toFixed(0)}`).toBeLessThan(pista.meia(s) + 0.3);
    // O banco fica um palmo acima do chão; no salto do viaduto o chão some de uma vez.
    if (Math.abs(s - SALTO) > 3 && Math.abs(s - SAIDA) > 3) expect(y, `altura em s=${s.toFixed(0)}`).toBeGreaterThan(pista.chao(s, u) - 0.45);
  }
}

/** Comandos trocados a cada fração de segundo, com vontade de andar para a frente. */
function dedos(semente: number, frente: number) {
  const s = new Sorteio(semente * 101);
  let c: Partial<Comandos> = {};
  return (passo: number): Partial<Comandos> => {
    if (passo % 24 === 0) c = { x: s.escolher([-1, 0, 0, 1]), y: s.chance(frente) ? 1 : s.escolher([-1, 0]), pular: s.chance(0.15), especial: s.chance(0.2), acao: s.chance(0.004) };
    return c;
  };
}

describe('carro: a fase inteira', () => {
  it.each([1, 2, 3])('dura entre 1 e 2 minutos, dentro da pista, na semente %i', async semente => {
    const avisos: string[] = [];
    const { fim, segundos, trilha, placar } = await correr('carro', semente, undefined, { painel: { ...PAINEL_NULO, bonus: t => avisos.push(t ?? '') } });
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(avisos).toContain('DONUT +1000');
    expect(avisos.filter(a => a.startsWith('JUMP')).length).toBeGreaterThanOrEqual(4);
    naPista(trilha);
  });

  it.each([1, 2, 3, 4, 5, 6])('aguenta comandos sorteados na semente %i', async semente => {
    const { trilha } = await correr('carro', semente, dedos(semente, 0.75));
    naPista(trilha);
    // Mesmo sem jeito, quem acelera avança: nenhum canto prende o carro.
    const l = lugares(trilha);
    for (let i = 300; i < l.length; i++) expect(Math.abs(l[i]!.s - l[i - 300]!.s) + Math.abs(l[i]!.u - l[i - 300]!.u), `parado em s=${l[i]!.s.toFixed(0)}`).toBeGreaterThan(1.5);
  });

  it.each([-1, 1])('segurar a curva para o lado %i com o pé embaixo não prende na parede', async x => {
    const { trilha } = await correr('carro', 3, () => ({ x, y: 1 }));
    naPista(trilha);
    expect(lugares(trilha).at(-1)!.s).toBeGreaterThan(MIRANTE - 200);
  });

  it('a tecla de voltar põe o carro de frente, na pista', async () => {
    // Vira contra a parede da ponte, para e pede para voltar.
    const { trilha } = await correr('carro', 2, passo => (passo < 240 ? { x: 1, y: 1 } : passo < 420 ? { x: 1, y: -1 } : passo < 424 ? { acao: true } : { y: 1 }));
    const l = lugares(trilha);
    expect(l[90]!.s).toBeGreaterThan(l[72]!.s + 15);
    naPista(trilha);
  });
});

describe('carro: física e câmera', () => {
  it('voa nos cruzamentos e pousa sem capotar', () => {
    const carro = new Carro(pista);
    const voos: number[] = [];
    carro.aoPousar = (_, t) => t > 0.6 && voos.push(t);
    carro.por(SALTO - 100, 0, 40);
    const volante = new Piloto(pista, { perto: [] } as unknown as Transito);
    for (let i = 0; i < 60 * 30 && carro.lugar.s < RIO - 40; i++) carro.passo(1 / 60, volante.guiar(carro));
    expect(voos.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...voos)).toBeLessThan(3);
  });

  it('mergulha, atravessa o rio por baixo e sai voando na altura do furo', () => {
    const carro = new Carro(pista);
    carro.por(RIO - 60, 0, 36);
    let mergulhou = false;
    for (let i = 0; i < 60 * 30 && carro.lugar.s < SAIDA - 60; i++) {
      carro.passo(1 / 60, { x: 0, y: 1, freioDeMao: false, turbo: false });
      mergulhou ||= carro.submerso;
      if (naAgua(carro.lugar.s) && carro.lugar.s > RIO + 70) expect(carro.posicao.y).toBeLessThan(NIVEL_DO_RIO);
    }
    expect(mergulhou).toBe(true);
    expect(FURO).toBeGreaterThan(CARRO.meiaLargura * 2);
  });

  it.each([1, 2, 3, 4])('a câmera fica entre as muretas e acima do chão, com direção sorteada %i', semente => {
    const carro = new Carro(pista);
    const camera = new CameraJogo();
    const tela = new Perseguidora(pista);
    const mandar = dedos(semente + 40, 0.8);
    for (const de of [20, 660, 1420, 1640, COLINA + 30, COLINA + 420]) {
      carro.por(de, 0, 36);
      tela.cortar(carro, vistaDeCorrida(carro));
      camera.cortar();
      let s = de;
      for (let i = 0; i < 60 * 12 && carro.lugar.s < MIRANTE - 5; i++) {
        const c = mandar(i);
        carro.passo(1 / 60, { x: c.x ?? 0, y: c.y ?? 0, freioDeMao: !!c.pular, turbo: !!c.especial });
        tela.mirar(camera, carro.posicao, carro, vistaDeCorrida(carro), 4, 1 / 60);
        const { x, y, z } = camera.three.position;
        const l = pista.achar(x, z, s);
        s = l.s;
        expect(Math.abs(l.u), `lado da câmera em s=${s.toFixed(0)}`).toBeLessThan(pista.meia(s) + 0.05);
        expect(y, `altura da câmera em s=${s.toFixed(0)}`).toBeGreaterThan(pista.chao(s, l.u) + 0.4);
      }
    }
  });
});

describe('carro: trânsito e cenário', () => {
  it('os carros andam sem atravessar uns aos outros', () => {
    for (const semente of [1, 2, 3]) {
      const transito = new Transito(pista, semente);
      const carro = new Carro(pista);
      const guia = new Piloto(pista, transito);
      carro.por(8, 5.65, 40);
      let [juntos, vistos] = [0, 0];
      for (let i = 0; i < 60 * 60 && carro.lugar.s < RIO; i++) {
        carro.passo(1 / 60, guia.guiar(carro));
        transito.passo(1 / 60, carro, true);
        if (i % 20) continue;
        const lista = transito.perto.filter(v => v.estado === 'anda' || v.estado === 'estacionado');
        vistos += lista.length;
        lista.forEach((a, k) => {
          for (const b of lista.slice(k + 1)) {
            const [ta, tb] = [TIPOS[a.tipo], TIPOS[b.tipo]];
            if (Math.abs(a.s - b.s) < (ta.comprimento + tb.comprimento) / 2 - 0.3 && Math.abs(a.u - b.u) < (ta.largura + tb.largura) / 2 - 0.15) juntos++;
          }
        });
      }
      expect(vistos).toBeGreaterThan(500);
      expect(juntos / vistos, `semente ${semente}`).toBeLessThan(0.004);
    }
  });

  it('quem vem na contramão foge do jogador', () => {
    let [encontros, fugiram] = [0, 0];
    for (const semente of [1, 2, 3, 4]) {
      const transito = new Transito(pista, semente);
      const carro = new Carro(pista);
      const marcados = new Map<(typeof transito.veiculos)[number], number>();
      carro.por(8, -2.05, 34);
      for (let i = 0; i < 60 * 16; i++) {
        carro.passo(1 / 60, { x: 0, y: 0.5, freioDeMao: false, turbo: false });
        transito.passo(1 / 60, carro, true);
        for (const v of transito.perto) {
          const d = v.s - carro.lugar.s;
          if (Math.cos(v.rumo) < 0 && d > 60 && d < 78 && Math.abs(v.u - carro.lugar.u) < 1.5) marcados.set(v, v.u);
          if (marcados.has(v) && Math.abs(d) < 2) {
            encontros++;
            if (Math.abs(v.u - carro.lugar.u) > 1.9) fugiram++;
            marcados.delete(v);
          }
        }
      }
    }
    expect(encontros).toBeGreaterThan(4);
    expect(fugiram / encontros).toBeGreaterThan(0.8);
  });

  it('tem vários modelos e cores, em toda semente', () => {
    for (const semente of [1, 2, 3, 4, 5, 6]) {
      const { veiculos } = new Transito(pista, semente);
      expect(new Set(veiculos.map(v => v.tipo)).size).toBeGreaterThanOrEqual(8);
      expect(new Set(veiculos.map(v => Math.floor(v.cor * 14))).size).toBeGreaterThanOrEqual(10);
      expect(veiculos.filter(v => v.s < 60 && Math.abs(v.u - 5.65) < 2)).toEqual([]);
    }
  });

  it('as seis estrelas ficam ao alcance do carro', () => {
    for (let semente = 1; semente <= 20; semente++) {
      const estrelas = sortearEstrelas(pista, semente);
      expect(estrelas).toHaveLength(6);
      for (const e of estrelas) {
        // As estrelas ficam longe umas das outras: acha primeiro o trecho.
        let [perto, menor] = [0, Infinity];
        for (let s = 0; s < MIRANTE; s += 10) {
          const p = pista.ponto(s, 0, new Vector3());
          const d = Math.hypot(p.x - e.x, p.z - e.z);
          if (d < menor) [perto, menor] = [s, d];
        }
        const l = pista.achar(e.x, e.z, perto);
        expect(Math.abs(l.u)).toBeLessThan(pista.meia(l.s));
      }
    }
  });

  it('o barranco da colina nunca invade a pista', () => {
    for (let s = COLINA - 10; s < MIRANTE; s += 3) {
      for (const lado of [-1, 1]) {
        const u = lado * Math.min(pista.meia(s), 6.4);
        expect(terreno(pista, s, u), `s=${s} lado ${lado}`).toBeLessThan(pista.chao(s, u) + 0.25);
      }
    }
  });
});

/** Caixa de cada nó da raiz de um GLB, lida dos limites dos acessórios. */
function medidas(arquivo: string): Map<string, Vector3> {
  const dados = readFileSync(arquivo);
  const json = JSON.parse(dados.subarray(20, 20 + dados.readUInt32LE(12)).toString()) as {
    nodes: { name: string; mesh?: number }[];
    meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    accessors: { min: number[]; max: number[] }[];
  };
  return new Map(
    json.nodes.filter(n => n.mesh !== undefined).map(n => {
      const caixas = json.meshes[n.mesh!]!.primitives.map(p => json.accessors[p.attributes.POSITION]!);
      const eixo = (i: number) => Math.max(...caixas.map(c => c.max[i]!)) - Math.min(...caixas.map(c => c.min[i]!));
      return [n.name, new Vector3(eixo(0), eixo(1), eixo(2))] as const;
    }),
  );
}

describe('carro: modelos', () => {
  it('o conversível tem o tamanho que a física usa', () => {
    const m = medidas('public/modelos/carro/conversivel.glb');
    expect(m.get('corpo')!.z).toBeCloseTo(CARRO.meioComprimento * 2, 0);
    expect(Math.abs(m.get('corpo')!.x - CARRO.meiaLargura * 2)).toBeLessThan(0.45);
    expect(m.get('roda')!.y / 2).toBeCloseTo(CARRO.raio, 1);
  });

  it.each(Object.keys(TIPOS) as Tipo[])('%s: modelo e batida têm o mesmo tamanho', tipo => {
    const m = medidas('public/modelos/carro/transito.glb');
    const [pintura, detalhe] = [m.get(`${tipo}_pintura`)!, m.get(`${tipo}_detalhe`)!];
    const { comprimento, largura, altura } = TIPOS[tipo];
    expect(Math.abs(Math.max(pintura.z, detalhe.z) - comprimento)).toBeLessThan(0.5);
    expect(Math.abs(Math.max(pintura.x, detalhe.x) - largura)).toBeLessThan(0.5);
    expect(Math.abs(Math.max(pintura.y, detalhe.y) - altura)).toBeLessThan(0.75);
  });
});

describe('carro: desenho entre dois passos', () => {
  it('nada em cena treme num monitor rápido', async () => {
    const vigia = vigiarTremida();
    await correr('carro', 1, (_, partida) => (vigia.olhar(partida), partida.fase.piloto()));
    expect(vigia.tremidas).toBe(0);
  });

  it('carro, rodas e mancha do trânsito começam o passo de onde o anterior os deixou', async () => {
    const transito = new Transito(pista, 2);
    const frota = new Frota(transito, pista);
    await frota.montar(new Object3D() as never);
    const carro = new Carro(pista);
    const piloto = new Piloto(pista, transito);
    transito.abrir(8, 5.65);
    carro.por(8, 5.65, 40);
    const m = new Matrix4();
    const onde = () => frota.children.flatMap(o => {
      const malha = o as InstancedMesh;
      return Array.from({ length: malha.count }, (_, i) => (malha.getMatrixAt(i, m), new Vector3().setFromMatrixPosition(m)));
    });
    const mostrar = (alfa: number) => (frota.desenhar(alfa, { s: 0, u: 0, rumo: 0, alto: 9 }), onde());
    let comparados = 0;
    for (let passo = 0; passo < 60 * 20; passo++) {
      const [antes, perto] = [mostrar(1), [...transito.perto]];
      carro.passo(1 / 60, piloto.guiar(carro));
      transito.passo(1 / 60, carro);
      frota.guardar(1 / 60);
      if (perto.length !== transito.perto.length || perto.some((v, i) => v !== transito.perto[i])) continue;
      mostrar(0).forEach((p, i) => {
        comparados++;
        expect(p.distanceTo(antes[i]!), `peça ${i} no passo ${passo}`).toBeLessThan(1e-4);
      });
    }
    expect(comparados).toBeGreaterThan(10_000);
  });
});
