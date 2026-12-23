import { readFileSync } from 'node:fs';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FURO, sortearEstrelas } from '../src/fases/carro/alvos';
import { Perseguidora, vistaDeCorrida } from '../src/fases/carro/camera';
import { Carro, CARRO } from '../src/fases/carro/carro';
import { terreno } from '../src/fases/carro/cenario/colina';
import { CANCELAS, COLINA, CRUZAMENTO, CRUZAMENTOS, MIRANTE, naAgua, NIVEL_DO_RIO, PEDRAS_DO_LEITO, Percurso, PILARES, RIO, SAIDA, SALTO, SEM_SAIDA } from '../src/fases/carro/percurso';
import { Frota } from '../src/fases/carro/frota';
import { abrirModelo } from '../src/fases/carro/modelos';
import { Piloto } from '../src/fases/carro/piloto';
import { abertura, TIPOS, Transito, TRAVESSA, type Tipo } from '../src/fases/carro/transito';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { Velocimetro } from '../src/motor/painel/instrumentos';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';
import { Sorteio } from '../src/motor/sorteio';
import { correr, type Partida, vigiarTremida } from './robo';

vi.mock('../src/fases/carro/modelos', async original => {
  const m = await original<typeof import('../src/fases/carro/modelos')>();
  return { ...m, abrirModelo: vi.fn(m.abrirModelo) };
});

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
    // Raspando a fase inteira a vida acabaria antes: aqui só importa se o carro anda.
    const placar = new Placar();
    const { trilha } = await correr('carro', 3, () => ((placar.vida = 1), { x, y: 1 }), { placar });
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
      expect(veiculos.filter(v => v.s > -10 && v.s < 60 && Math.abs(v.u - 5.65) < 2)).toEqual([]);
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

  it.each(Object.keys(TIPOS) as Tipo[])('%s: o modelo diz onde vão as rodas', tipo => {
    const dados = readFileSync('public/modelos/carro/transito.glb');
    const { nodes } = JSON.parse(dados.subarray(20, 20 + dados.readUInt32LE(12)).toString()) as { nodes: { name: string; extras?: { eixos: number[]; raio: number; bitola: number } }[] };
    const notas = nodes.find(n => n.name === `${tipo}_pintura`)?.extras;
    // Sem elas a frota chuta pelas medidas da batida, e a roda sai do vão da lataria.
    expect(notas).toEqual({ eixos: [expect.any(Number), expect.any(Number)], raio: expect.any(Number), bitola: expect.any(Number) });
    const { eixos: [tras, frente], raio, bitola } = notas as { eixos: [number, number]; raio: number; bitola: number };
    const { comprimento, largura } = TIPOS[tipo];
    expect(tras).toBeLessThan(-comprimento / 5);
    expect(frente).toBeGreaterThan(comprimento / 5);
    expect(Math.max(-tras, frente) + raio).toBeLessThan(comprimento / 2);
    expect(raio).toBeGreaterThan(0.28);
    expect(raio).toBeLessThan(0.55);
    expect(Math.abs(bitola - largura * 0.86)).toBeLessThan(0.16);
  });
});

describe('carro: desenho entre dois passos', () => {
  it('as rodas vão para onde o modelo diz', async () => {
    const notas = { eixos: [-1.11, 1.77], raio: 0.41, bitola: 1.22 };
    const modelo = new Group();
    for (const tipo of Object.keys(TIPOS)) {
      const lataria = new Mesh(new BoxGeometry(), undefined);
      lataria.name = `${tipo}_pintura`;
      lataria.userData = notas;
      modelo.add(lataria);
    }
    vi.mocked(abrirModelo).mockResolvedValueOnce(modelo);
    const transito = new Transito(pista, 2);
    const frota = new Frota(transito, pista);
    await frota.montar(new Object3D() as never);
    transito.abrir(8, 5.65);
    transito.passo(1 / 60, new Carro(pista));
    frota.guardar(1 / 60);
    frota.desenhar(1, { s: 0, u: 0, rumo: 0, alto: 9 });
    const malhas = frota.children as InstancedMesh[];
    const [rodas] = malhas.slice(-2);
    const [m, carro, roda] = [new Matrix4(), new Matrix4(), new Vector3()];
    malhas.find(o => o.count)!.getMatrixAt(0, carro);
    carro.invert();
    const lugares: string[] = [];
    for (let i = 0; i < rodas!.count; i++) {
      rodas!.getMatrixAt(i, m);
      roda.setFromMatrixPosition(m).applyMatrix4(carro);
      lugares.push(roda.toArray().map(n => n.toFixed(2)).join());
    }
    for (const z of notas.eixos) for (const lado of [1, -1]) expect(lugares).toContain([(lado * notas.bitola) / 2, notas.raio, z].map(n => n.toFixed(2)).join());
  });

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

/** Lugar do jogador na pista a cada passo, achado a partir do passo anterior. */
function seguir() {
  let s = 0;
  return ({ personagem: { raiz: { position: p } } }: Partida) => {
    const l = pista.achar(p.x, p.z, s);
    s = l.s;
    return l;
  };
}

describe('carro: voltar e dar ré', () => {
  it.each([[8, 'o começo da ponte'], [SALTO + 40, 'o pé do viaduto'], [SAIDA + 40, 'o pé da rampa do rio']])('de ré a partir de %i, para em %s', de => {
    const carro = new Carro(pista);
    carro.por(de, 0, 0);
    let antes = carro.posicao.y;
    for (let i = 0; i < 60 * 40; i++) {
      carro.passo(1 / 60, { x: 0, y: -1, freioDeMao: false, turbo: false });
      expect(Math.abs(carro.posicao.y - antes), `degrau em s=${carro.lugar.s.toFixed(1)}`).toBeLessThan(0.5);
      antes = carro.posicao.y;
    }
    const l = pista.achar(carro.posicao.x, carro.posicao.z, carro.lugar.s);
    const { x, z } = pista.ponto(l.s, l.u, new Vector3());
    expect(Math.hypot(carro.posicao.x - x, carro.posicao.z - z)).toBeLessThan(0.1);
    expect(l.s).toBeGreaterThan(de === 8 ? -40 : de - 41);
    expect(carro.rapidez).toBeLessThan(0.5);
  });

  it('de ré, a câmera continua atrás e o carro não gira sozinho', () => {
    const carro = new Carro(pista);
    const camera = new CameraJogo();
    const tela = new Perseguidora(pista);
    carro.por(300, 0, 0);
    carro.rumo += 0.12;
    tela.cortar(carro, vistaDeCorrida(carro));
    for (let i = 0; i < 60 * 5; i++) {
      carro.passo(1 / 60, { x: 0, y: -1, freioDeMao: false, turbo: false });
      tela.mirar(camera, carro.posicao, carro, vistaDeCorrida(carro), 4, 1 / 60);
      const { x, z } = camera.three.position;
      const atras = Math.cos(Math.atan2(carro.posicao.x - x, carro.posicao.z - z) - carro.rumo);
      expect(atras, `câmera no passo ${i}`).toBeGreaterThan(0.9);
      expect(Math.abs(carro.rumo - pista.rumo(carro.lugar.s)), `rumo no passo ${i}`).toBeLessThan(0.3);
    }
    expect(carro.lugar.s).toBeLessThan(280);
  });

  it.each([690, 705, 714.6, 730, 741, 750])('voltar no pedágio em s=%d deixa o caminho livre', async onde => {
    const lugar = seguir();
    let [volta, depois, livre] = [-1, 0, true];
    await correr('carro', 1, (passo, partida) => {
      partida.fase.desenhar(1, 0);
      const { s, u } = lugar(partida);
      if (volta < 0) return s < onde ? partida.fase.piloto() : ((volta = passo), { acao: true });
      if (passo === volta + 1) livre = PILARES.every(p => Math.hypot(p.s - s, p.u - u) > p.raio + CARRO.meiaLargura);
      if (passo === volta + 90) depois = s - onde;
      return passo > volta + 90 ? partida.fase.piloto() : { y: 1 };
    });
    expect(livre).toBe(true);
    expect(depois).toBeGreaterThan(12);
  });

  it.each([[-1, 'inteira'], [60, 'pulada']])('voltar logo depois da abertura não perde a ponte (%i, %s)', async pula => {
    const lugar = seguir();
    let [agora, go, antes, recuo] = [0, Infinity, 0, NaN];
    await correr('carro', 1, (passo, partida) => {
      agora = passo;
      partida.fase.desenhar(1, 0);
      const { s } = lugar(partida);
      if (passo === go + 20) return (antes = s), { acao: true };
      if (passo === go + 22) recuo = antes - s;
      return passo === pula ? { pular: true } : partida.fase.piloto();
    }, { quieto: false, painel: { ...PAINEL_NULO, aviso: t => void (t === 'GO!' && (go = agora)) } });
    expect(recuo).toBeGreaterThan(5);
    expect(recuo).toBeLessThan(40);
  });

  it('voltar na rampa do rio ainda dá embalo para a rosquinha', async () => {
    const lugar = seguir();
    const ganhos: string[] = [];
    let voltou = false;
    await correr('carro', 1, (_, partida) => {
      partida.fase.desenhar(1, 0);
      if (!voltou && lugar(partida).s > SAIDA - 3) return (voltou = true), { acao: true };
      return partida.fase.piloto();
    }, { painel: { ...PAINEL_NULO, bonus: t => ganhos.push(t ?? '') } });
    expect(voltou).toBe(true);
    expect(ganhos).toContain('DONUT +1000');
  });
});

describe('carro: trânsito no lugar dele', () => {
  const sementes = [1, 2, 3, 4, 5, 6, 19, 23];

  it('na cidade, só sai da rua por uma travessa', () => {
    const travessas = [...CRUZAMENTOS, TRAVESSA];
    for (const semente of sementes) {
      const transito = new Transito(pista, semente);
      const carro = new Carro(pista);
      for (let s = SALTO + 60; s < COLINA; s += 0.4) {
        carro.lugar.s = s;
        transito.passo(1 / 60, carro, true);
        for (const v of transito.perto) {
          if (v.estado !== 'vira' || v.s < 0 || Math.abs(v.u) < 9) continue;
          expect(travessas.some(t => v.s > t - 1 && v.s < t + CRUZAMENTO + 1), `semente ${semente}, s=${v.s.toFixed(0)}`).toBe(true);
        }
      }
    }
  });

  it('no pedágio, foge do jogador sem atravessar parede nem pilar', () => {
    let vistos = 0;
    for (const semente of sementes) {
      for (const faixa of [-9.25, -5.65, -2.05]) {
        const transito = new Transito(pista, semente);
        const carro = new Carro(pista);
        for (let i = 0; i < 60 * 8; i++) {
          const s = 500 + i * 0.7;
          carro.por(s, faixa * abertura(pista, s), 25);
          transito.passo(1 / 60, carro, true);
          for (const v of transito.perto) {
            if (v.estado !== 'anda' || v.s < 560 || v.s > 860) continue;
            vistos++;
            const { largura, comprimento } = TIPOS[v.tipo];
            const quem = `semente ${semente}, ${v.tipo} em s=${v.s.toFixed(1)} u=${v.u.toFixed(1)}`;
            expect(Math.abs(v.u) + largura / 2, quem).toBeLessThan(pista.meia(v.s));
            for (const p of PILARES) if (Math.abs(p.s - v.s) < comprimento / 2) expect(Math.abs(p.u - v.u), quem).toBeGreaterThan(largura / 2 + p.raio - 0.1);
          }
        }
      }
    }
    expect(vistos).toBeGreaterThan(10_000);
  });

  it('nas alças, ninguém atravessa a mureta de fora', () => {
    for (let semente = 1; semente <= 30; semente++) {
      const { veiculos } = new Transito(pista, semente);
      for (const v of veiculos) if (v.estado === 'anda' && v.s < SALTO) expect(Math.abs(v.faixa), `semente ${semente}, s=${v.s.toFixed(0)}`).toBeLessThan(9.3);
    }
  });

  it('já está na tela no primeiro quadro, antes do primeiro passo', async () => {
    let desenhados = 0;
    await correr('carro', 1, (passo, { cena, fase }) => {
      if (!passo) {
        fase.desenhar(1, 0);
        cena.traverse(o => {
          if (o.parent instanceof Frota && o.visible) desenhados += (o as InstancedMesh).count;
        });
      }
      return fase.piloto();
    });
    expect(desenhados).toBeGreaterThan(20);
  });
});

describe('carro: regras da fase', () => {
  /** Mão firme até `faixa`: vira para lá e desfaz a curva conforme o carro chega. */
  const pelaFaixa = (faixa: number, especial: boolean) => {
    let antes = NaN;
    return (u: number): Partial<Comandos> => {
      const paraOLado = Number.isNaN(antes) ? 0 : (u - antes) * 60;
      antes = u;
      return { x: Math.max(-0.5, Math.min(0.5, (faixa - u) * 0.12 - paraOLado * 0.08)), y: 1, especial };
    };
  };

  it.each([[false, 0.6, true], [true, 0.6, true], [true, 2.4, true], [false, 5, false], [true, 5, false]])('no rio, com turbo %s e pela faixa %f, bater na pedra: %s, e nunca por cima dela', async (especial, faixa, bate) => {
    const placar = new Placar();
    const lugar = seguir();
    const mao = pelaFaixa(faixa, especial);
    let [antesDela, naPedra] = [1, 1];
    await correr('carro', 1, (_, partida) => {
      const { s, u } = lugar(partida);
      if (s < SEM_SAIDA) {
        placar.vida = 1;
        return partida.fase.piloto();
      }
      // Fora da água o piloto termina a corrida; dentro dela, cada trecho começa com a vida cheia.
      if (s < RIO + 40) placar.vida = 1;
      else if (s < PEDRAS_DO_LEITO[0].s - 6) antesDela = Math.min(antesDela, placar.vida);
      else if (s < PEDRAS_DO_LEITO[0].s + 6) naPedra = Math.min(naPedra, placar.vida);
      return s < RIO + 132 ? mao(u) : partida.fase.piloto();
    }, { placar });
    expect(antesDela).toBe(1);
    if (bate) expect(naPedra).toBeLessThan(0.99);
    else expect(naPedra).toBe(1);
  });

  it('quem passa voando por cima de uma pedra do rio não bate nela', async () => {
    // Nenhum voo alcança as pedras onde elas estão: aqui a primeira vem para baixo de quem entra com turbo.
    const pedra = PEDRAS_DO_LEITO[0] as { s: number; u: number };
    const { s: ondeFica, u: lado } = pedra;
    Object.assign(pedra, { s: RIO + 74, u: 2.4 });
    const placar = new Placar();
    const lugar = seguir();
    const mao = pelaFaixa(2.4, true);
    let [menor, perto] = [1, Infinity];
    try {
      await correr('carro', 1, (_, partida) => {
        const { s, u } = lugar(partida);
        if (s < RIO + 40 || s > RIO + 84) placar.vida = 1;
        else {
          menor = Math.min(menor, placar.vida);
          if (Math.abs(s - pedra.s) < 2) perto = Math.min(perto, Math.abs(u - pedra.u));
        }
        return s > SEM_SAIDA && s < RIO + 100 ? mao(u) : partida.fase.piloto();
      }, { placar });
    } finally {
      Object.assign(pedra, { s: ondeFica, u: lado });
    }
    expect(perto).toBeLessThan(1.5);
    expect(menor).toBe(1);
  });

  it.each([60, 90, 112, 120, 130])('voltar para a pista em RIO+%i não põe ninguém de frente para uma pedra', async onde => {
    const lugar = seguir();
    let [apertou, passou] = [false, false];
    /** Menor distância para o lado entre o carro e uma pedra, ao passar por ela. */
    let folga = Infinity;
    await correr('carro', 1, (_, partida) => {
      const { s, u } = lugar(partida);
      if (!apertou) {
        apertou = s > RIO + onde;
        return apertou ? { acao: true } : partida.fase.piloto();
      }
      passou ||= s > PEDRAS_DO_LEITO[1].s + 6;
      // O banco fica 38 cm à esquerda do meio do carro.
      for (const p of PEDRAS_DO_LEITO) if (Math.abs(s - p.s) < 3) folga = Math.min(folga, Math.abs(u + 0.38 - p.u) - p.raio - CARRO.meiaLargura);
      // Sem mexer no volante: ele volta protegido, mas já com o caminho livre.
      return passou ? partida.fase.piloto() : { y: 1 };
    });
    expect(passou).toBe(true);
    expect(folga).toBeGreaterThan(0.5);
  });

  it('o piloto passa o rio inteiro sem encostar nas pedras', async () => {
    for (const semente of [1, 2, 3, 7]) {
      const placar = new Placar();
      const lugar = seguir();
      let menor = 1;
      await correr('carro', semente, (_, partida) => {
        const { s } = lugar(partida);
        if (s < RIO + 40) placar.vida = 1;
        else if (s < SAIDA - 45) menor = Math.min(menor, placar.vida);
        return partida.fase.piloto();
      }, { placar });
      expect(menor, `semente ${semente}`).toBe(1);
    }
  });

  it('a fase corta de câmera no viaduto, na roda, na água e no fundo', async () => {
    const cortar = vi.spyOn(CameraJogo.prototype, 'cortar');
    const lugar = seguir();
    const onde: number[] = [];
    await correr('carro', 7, (_, partida) => {
      const { s } = lugar(partida);
      while (onde.length < cortar.mock.calls.length) onde.push(s);
      return partida.fase.piloto();
    });
    cortar.mockRestore();
    const entre = (de: number, ate: number) => onde.filter(s => s > de && s < ate).length;
    expect(entre(SALTO, SALTO + 24), 'viaduto').toBe(1);
    expect(entre(SEM_SAIDA + 8, SEM_SAIDA + 36), 'roda').toBe(1);
    expect(entre(RIO - 6, RIO + 100), 'água e fundo').toBe(2);
  });

  it('voltar para a pista no meio do plano da roda devolve a câmera de corrida', async () => {
    const mirar = vi.spyOn(CameraJogo.prototype, 'mirar');
    const lugar = seguir();
    let [apertou, alta] = [0, 0];
    await correr('carro', 7, (passo, partida) => {
      const { s } = lugar(partida);
      partida.fase.desenhar(1, 1 / 60);
      const altura = () => (mirar.mock.contexts.at(-1) as CameraJogo).three.position.y - partida.personagem.raiz.position.y;
      if (!apertou && s > SEM_SAIDA + 34 && s < RIO - 20) {
        expect(altura(), 'antes, rente ao chão').toBeLessThan(1);
        apertou = passo;
        return { acao: true };
      }
      if (apertou && passo === apertou + 30) alta = altura();
      return partida.fase.piloto();
    });
    mirar.mockRestore();
    expect(apertou).toBeGreaterThan(0);
    expect(alta).toBeGreaterThan(1.4);
  });

  it('na trombada de frente, a tecla de voltar corta a rodada', async () => {
    /** Passos entre a pancada que para o carro e a volta para a pista. */
    const esperar = async (apertar: boolean) => {
      const placar = new Placar();
      const lugar = seguir();
      let [parou, voltou, antes] = [0, 0, 0];
      await correr('carro', 4, (passo, partida) => {
        placar.vida = 1;
        partida.fase.desenhar(1, 0);
        const { s, u } = lugar(partida);
        const anda = s - antes;
        antes = s;
        if (!parou && u < -1 && passo > 60 && anda < 0.3) parou = passo;
        else if (parou && !voltou && anda < -4) voltou = passo;
        if (voltou) return partida.fase.piloto();
        return parou ? { acao: apertar && passo === parou + 40 } : { x: u > -5.65 ? -1 : 0, y: 1, especial: true };
      }, { placar });
      return voltou - parou;
    };
    const [com, sem] = [await esperar(true), await esperar(false)];
    expect(com).toBeGreaterThan(0);
    expect(com).toBeLessThan(sem - 20);
  });

  it('a cancela quebra quando o bico encosta nela', async () => {
    const lugar = seguir();
    const bicos: number[] = [];
    let s = 0;
    await correr('carro', 1, (_, partida) => {
      partida.fase.desenhar(1, 0);
      s = lugar(partida).s;
      return partida.fase.piloto();
    }, { painel: { ...PAINEL_NULO, bonus: t => void (/125/.test(t ?? '') && bicos.push(s)) } });
    // O motorista senta um pouco atrás do meio do carro, e `s` é do passo anterior.
    expect(bicos).toHaveLength(2);
    bicos.forEach((b, i) => {
      const ate = CANCELAS[i]! - (b + 0.33 + CARRO.meioComprimento);
      expect(ate).toBeGreaterThan(-0.4);
      expect(ate).toBeLessThan(1.3);
    });
  });

  it('bater tira vida, e sem vida a fase falha', async () => {
    const placar = new Placar();
    placar.vida = 0.05;
    const { fim } = await correr('carro', 1, passo => ({ x: passo % 160 < 80 ? 1 : -1, y: 1, especial: true }), { placar });
    expect(fim).toBe('falhar');
    expect(placar.vida).toBeLessThanOrEqual(0);
  });

  it.each([[-1, 5.2], [60, 1]])('a abertura acaba sozinha ou com o pulo (%i)', async (pula, esperado) => {
    let [passos, go] = [0, NaN];
    const { fim } = await correr('carro', 1, (passo, partida) => ((passos = passo), passo === pula ? { pular: true } : partida.fase.piloto()), {
      quieto: false, painel: { ...PAINEL_NULO, aviso: t => void (t === 'GO!' && (go = passos / 60)) },
    });
    expect(go).toBeCloseTo(esperado, 0);
    expect(fim).toBe('concluir');
  });

  it('o painel mostra velocidade, voltas, marcha e combustível', async () => {
    const tanque: number[] = [];
    let nomes: string[] = [];
    let maior = 0;
    let medidor: Velocimetro | undefined;
    const placar = new Placar();
    const inicio = placar.tempo;
    const { segundos } = await correr('carro', 1, (_, { fase }) => ((maior = Math.max(maior, medidor!.velocidade)), fase.piloto()), {
      placar,
      painel: {
        ...PAINEL_NULO,
        localizar: (...a) => void (medidor = a[2] as Velocimetro),
        linhas: l => {
          nomes = l.map(x => x[1]);
          tanque.push(Number(l[4]![0]));
        },
      },
    });
    expect(nomes).toEqual(['LAP TIME', 'PREV LAP', 'BEST LAP', 'GEAR', 'FUEL']);
    expect(tanque.at(-1)!).toBeLessThan(tanque[0]! - 3);
    expect(maior).toBeGreaterThan(90);
    // Quem chega ao mirante ganha 30 s de volta no relógio.
    expect(placar.tempo).toBeGreaterThan(inicio - segundos + 25);
  });

  it('o turbo passa da velocidade normal, gasta combustível e não vence o freio sem ele', () => {
    const correrReto = (turbo: boolean, y: number, combustivel: number, de = 40) => {
      const carro = new Carro(pista);
      carro.por(20, 0, 20);
      carro.lugar.s = de;
      carro.por(de, 0, 20);
      carro.combustivel = combustivel;
      for (let i = 0; i < 60 * 5; i++) carro.passo(1 / 60, { x: 0, y, freioDeMao: false, turbo });
      return carro;
    };
    const [com, sem] = [correrReto(true, 1, 20), correrReto(false, 1, 20)];
    expect(com.rapidez).toBeGreaterThan(sem.rapidez + 6);
    expect(com.combustivel).toBeLessThan(sem.combustivel - 4);
    expect(correrReto(true, -1, 0).rapidez).toBeLessThan(10);
    expect(correrReto(true, -1, 20, RIO + 100).lugar.s).toBeLessThan(RIO + 125);
  });

  it('quem fica preso volta sozinho para a pista', async () => {
    const lugar = seguir();
    let [antes, salto] = [0, 0];
    await correr('carro', 2, (passo, partida) => {
      if (passo > 60 * 20) return partida.fase.piloto();
      partida.fase.desenhar(1, 0);
      const { s } = lugar(partida);
      salto = Math.max(salto, s - antes);
      antes = s;
      // De ré até o fim do recuo, sem nunca pedir para voltar.
      return passo < 60 ? {} : { y: -1 };
    });
    expect(salto).toBeGreaterThan(20);
  });
});
