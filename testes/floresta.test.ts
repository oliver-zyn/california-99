import { afterEach, describe, expect, it, vi } from 'vitest';
import { Andarilho } from '../src/fases/floresta/andar';
import { type Batida, Carrinho, type ComandosDoCarrinho } from '../src/fases/floresta/carrinho';
import { Cenario } from '../src/fases/floresta/cenario';
import { Escalada, VOLTA } from '../src/fases/floresta/escalada';
import { AVISO, Turma } from '../src/fases/floresta/lenhadores';
import { BOCA, LONGE, MATA, Mapa, maisPerto } from '../src/fases/floresta/mapa';
import type { RadarDaMata } from '../src/fases/floresta/radar';
import { AVISO_DO_BOTE, ERGUER, Urso } from '../src/fases/floresta/urso';
import { giroCurto } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Personagem } from '../src/motor/personagem';
import { Sorteio } from '../src/motor/sorteio';
import { correr, semTravar } from './robo';

const SEMENTES = [1, 2, 3, 4, 5, 6];

function semSairDaMata(semente: number, trilha: { x: number; z: number }[]): void {
  const mapa = new Mapa(semente);
  for (const { x, z } of trilha) {
    const naMina = z > mapa.trilho.em(0, 1).posicao.z - 4 && z < mapa.saida.z + 4;
    if (!naMina) expect(Math.abs(mapa.desvio(x, z))).toBeLessThan(MATA);
    expect(z).toBeGreaterThan(-7);
    expect(z).toBeLessThan(mapa.gigante.z + 17);
  }
}

describe('floresta jogada', () => {
  it.each([11, 12, 13, 14])('dura de 60 a 120 s na semente %i, com estrelas e pontos', async semente => {
    const { fim, segundos, placar, trilha } = await correr('floresta', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(60);
    expect(segundos).toBeLessThan(120);
    expect(placar.estrelas).toBeGreaterThanOrEqual(3);
    expect(placar.pontos).toBeGreaterThan(2000);
    semSairDaMata(semente, trilha);
  });

  it.each([1, 2, 3])('quem só corre para a frente perde vida e a fase acaba, na semente %i', async semente => {
    const { fim, placar, trilha } = await correr('floresta', semente, () => ({ y: 1 }));
    expect(fim).toBe('falhar');
    expect(placar.vida).toBe(0);
    semSairDaMata(semente, trilha);
  });

  it('quem capota uma vez volta ao trilho e termina a fase', async () => {
    let solto = 0;
    const { fim, trilha } = await correr('floresta', 1, (_, { fase, personagem }) => {
      const { z, y } = personagem.raiz.position;
      // Uns segundos sem segurar o corpo na primeira curva da mina.
      if (z > 250 && y < -5 && solto < 150) return void solto++, {};
      return fase.piloto();
    });
    expect(fim).toBe('concluir');
    expect(trilha.some((p, i) => i > 0 && p.z < trilha[i - 1]!.z - 8)).toBe(true);
    semTravar(trilha);
  });

  it('quem volta para trás para no começo de cada mata', async () => {
    const primeira = await correr('floresta', 1, passo => ({ y: passo < 60 * 20 ? -1 : 0 }));
    semSairDaMata(1, primeira.trilha);
    expect(Math.min(...primeira.trilha.map(p => p.z))).toBeLessThan(-5);

    const { saida } = new Mapa(1);
    let pousou = 0;
    const { trilha } = await correr('floresta', 1, (_, { fase, personagem }) => {
      if (personagem.raiz.position.z > saida.z + LONGE.queda + 1) pousou ||= 1;
      return pousou && pousou++ < 60 * 20 ? { y: -1 } : fase.piloto();
    });
    const depois = trilha.slice(trilha.findIndex(p => p.z > saida.z + LONGE.queda));
    expect(Math.min(...depois.map(p => p.z))).toBeGreaterThan(saida.z + 3);
    expect(Math.min(...depois.map(p => p.z))).toBeLessThan(saida.z + 6);
  });

  it('o painel recebe as coordenadas e os contatos do que está perto', async () => {
    const linhas = vi.spyOn(PAINEL_NULO, 'linhas');
    const localizar = vi.spyOn(PAINEL_NULO, 'localizar');
    let [comUrso, comTrilhos] = [0, 0];
    await correr('floresta', 1, (_, { fase }) => {
      const radar = localizar.mock.calls[0]![2] as RadarDaMata;
      if (radar.contatos.some(c => c.tipo === 'pessoa')) comUrso++;
      if (radar.trilhos.some(t => t.length > 5)) comTrilhos++;
      return fase.piloto();
    });
    expect(comUrso).toBeGreaterThan(60);
    expect(comTrilhos).toBeGreaterThan(60);
    const ys = linhas.mock.calls.map(([l]) => l[1]![0]);
    expect(linhas.mock.calls[0]![0].map(l => l[1])).toEqual(['X-COORD', 'Y-COORD', 'Z-COORD']);
    expect(new Set(ys).size).toBeGreaterThan(300);
  });

  it('o urso já está no lugar dele antes do primeiro passo, com a tela de abertura por cima', async () => {
    const passo = vi.spyOn(Cenario.prototype, 'passo');
    let antesDoPrimeiro = -1;
    await correr('floresta', 1, (n, { fase }) => {
      if (n === 0) antesDoPrimeiro = passo.mock.calls.length;
      return fase.piloto();
    });
    // Duas vezes: o desenho mistura a posição de antes com a de agora.
    expect(antesDoPrimeiro).toBe(2);
  });
});

afterEach(() => void vi.restoreAllMocks());

describe('a pé', () => {
  const PARADO = { x: 0, z: 0, pular: false, rolar: false };
  const andarilho = (mapa: Mapa, x: number, z: number) => {
    const a = new Andarilho(mapa, new Personagem('dutch'));
    a.por(x, z, 0);
    return a;
  };

  it.each(SEMENTES)('a mata tem começo e fim, até dando a volta na árvore gigante, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const { gigante, saida } = mapa;
    const casos = [
      { x: 0, z: 0, para: -1, de: -7, ate: 1 },
      { x: mapa.centro(150), z: 150, para: 1, de: 149, ate: BOCA - 3 },
      { x: mapa.centro(saida.z + 15), z: saida.z + 15, para: -1, de: saida.z + 3, ate: saida.z + 16 },
      { x: gigante.x + 5, z: gigante.z, para: 1, de: gigante.z - 1, ate: gigante.z + 17 },
      { x: gigante.x - 5, z: gigante.z, para: 1, de: gigante.z - 1, ate: gigante.z + 17 },
    ];
    for (const { x, z, para, de, ate } of casos) {
      const a = andarilho(mapa, x, z);
      for (let i = 0; i < 60 * 12; i++) {
        a.passo(PASSO, { x: Math.sin(i / 50) * 0.4, z: para, pular: i % 70 === 0, rolar: i % 110 === 0 });
        expect(a.posicao.z).toBeGreaterThan(de);
        expect(a.posicao.z).toBeLessThan(ate);
        expect(Math.abs(mapa.desvio(a.posicao.x, a.posicao.z))).toBeLessThan(MATA);
      }
    }
  });

  it.each(SEMENTES)('não atravessa a cerca, a cabana nem a moradora, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const { cabana, moradora } = mapa;
    for (let z = cabana.z - 14; z < cabana.z + 10; z += 0.5) {
      const a = andarilho(mapa, mapa.centro(z), z);
      for (let i = 0; i < 60 * 4; i++) {
        a.passo(PASSO, { ...PARADO, x: 1, pular: i % 50 === 0 });
        const [dx, dz] = [a.posicao.x - cabana.x, a.posicao.z - cabana.z];
        // Nas medidas da cabana: 8,4 m de frente por 6 m de fundo.
        const frente = dx * Math.cos(cabana.giro) - dz * Math.sin(cabana.giro);
        const fundo = dx * Math.sin(cabana.giro) + dz * Math.cos(cabana.giro);
        expect(Math.abs(frente) < 4.2 && Math.abs(fundo) < 3).toBe(false);
        expect(Math.hypot(a.posicao.x - moradora.x, a.posicao.z - moradora.z)).toBeGreaterThan(0.6);
      }
    }
    // Sem pular, só se passa pela abertura ou pelas pontas da cerca.
    const telas = mapa.cerca.slice(0, -1).flatMap((p, i) => {
      const q = mapa.cerca[i + 1]!;
      return p.aberta ? [] : [{ x1: p.x, z1: p.z, x2: q.x, z2: q.z, raio: 0 }];
    });
    for (const { z1, z2 } of telas) {
      const z = (z1 + z2) / 2;
      const a = andarilho(mapa, mapa.centro(z), z);
      let perto = Infinity;
      for (let i = 0; i < 60 * 3; i++) {
        a.passo(PASSO, { ...PARADO, x: 1 });
        for (const tela of telas) {
          const [x, zz] = maisPerto(a.posicao.x, a.posicao.z, tela);
          perto = Math.min(perto, Math.hypot(a.posicao.x - x, a.posicao.z - zz));
        }
      }
      expect(perto).toBeGreaterThan(0.35);
      expect(perto).toBeLessThan(0.5);
    }
  });
});

describe('mapa da floresta', () => {
  it.each(SEMENTES)('nenhuma árvore repete o tronco da vizinha na semente %i', semente => {
    const { arvores } = new Mapa(semente);
    for (const mata of [arvores.primeira, arvores.segunda]) {
      expect(mata.length).toBeGreaterThan(150);
      for (const a of mata) {
        const vizinha = mata.filter(b => b !== a).reduce((m, b) => (Math.hypot(b.x - a.x, b.z - a.z) < Math.hypot(m.x - a.x, m.z - a.z) ? b : m));
        expect(vizinha.tipo).not.toBe(a.tipo);
      }
    }
  });

  it.each(SEMENTES)('o trilho é contínuo nos dois ramos e a bifurcação se separa, na semente %i', semente => {
    const { trilho } = new Mapa(semente);
    for (const ramo of [1, -1] as const) {
      let antes = trilho.em(0, ramo);
      for (let s = 0.25; s < trilho.fim; s += 0.25) {
        const agora = trilho.em(s, ramo);
        const andou = agora.posicao.distanceTo(antes.posicao);
        expect(andou).toBeGreaterThan(0.2);
        expect(andou).toBeLessThan(0.32);
        expect(Math.abs(giroCurto(antes.rumo, agora.rumo))).toBeLessThan(0.03);
        antes = agora;
      }
    }
    const meio = (trilho.bifurca + trilho.junta) / 2;
    expect(trilho.em(meio, 1).posicao.distanceTo(trilho.em(meio, -1).posicao)).toBeGreaterThan(5);
    expect(trilho.em(trilho.junta - 1e-4, 1).posicao.distanceTo(trilho.em(trilho.junta - 1e-4, -1).posicao)).toBeLessThan(0.05);
  });
});

describe('carrinho', () => {
  const descer = (semente: number, mandar: (c: Carrinho) => Partial<ComandosDoCarrinho>) => {
    const { trilho } = new Mapa(semente);
    const c = new Carrinho(trilho);
    c.por(0, 4);
    const batidas: { como: Batida; s: number }[] = [];
    c.aoBater = como => batidas.push({ como, s: c.s });
    let maiorPulo = 0;
    for (let i = 0; i < 60 * 60 && c.s < trilho.fim - 1 && !batidas.length; i++) {
      const antes = c.ponto.posicao.clone().setY(c.ponto.posicao.y + c.altura);
      c.passo(PASSO, { x: 0, y: 0, pular: false, abaixar: false, ...mandar(c) });
      maiorPulo = Math.max(maiorPulo, antes.distanceTo(c.ponto.posicao.clone().setY(c.ponto.posicao.y + c.altura)));
    }
    return { c, batidas, maiorPulo, trilho };
  };
  /** Segura o corpo contra a curva, se abaixa e pula na hora. */
  const bom = (c: Carrinho): Partial<ComandosDoCarrinho> => ({
    x: Math.max(-1, Math.min(1, (-(c.velocidade ** 2) * c.ponto.curva * 0.5) / 3.3 - c.tombo * 2.5)),
    abaixar: c.proximo?.tipo === 'viga' && c.proximo.falta < 9,
    pular: c.proximo?.tipo === 'pedra' && c.proximo.falta < 5.2,
  });

  it.each(SEMENTES)('quem se inclina, se abaixa e pula desce inteiro e sem solavanco, na semente %i', semente => {
    const { batidas, maiorPulo } = descer(semente, bom);
    expect(batidas).toEqual([]);
    // No máximo o que se anda num passo na velocidade mais alta.
    expect(maiorPulo).toBeLessThan(23 * PASSO * 1.15);
  });

  it.each(SEMENTES)('largar o corpo na curva tomba, na semente %i', semente => {
    const { batidas } = descer(semente, c => ({ ...bom(c), x: 0 }));
    expect(batidas[0]?.como).toBe('tombou');
  });

  it.each(['viga', 'pedra'] as const)('quem ignora a %s bate nela', tipo => {
    const { batidas } = descer(2, c => ({ ...bom(c), ...(tipo === 'viga' ? { abaixar: false } : { pular: false }) }));
    expect(batidas[0]?.como).toBe(tipo);
  });

  it('quem chega devagar ao vão cai nele', () => {
    const { trilho } = new Mapa(1);
    const c = new Carrinho(trilho);
    const batidas: Batida[] = [];
    c.aoBater = como => batidas.push(como);
    c.por(trilho.vao - 1, 5);
    for (let i = 0; i < 120 && !batidas.length; i++) c.passo(PASSO, { x: 0, y: -1, pular: false, abaixar: false });
    expect(batidas).toEqual(['vao']);
    expect(trilho.noVao(c.s)).toBe(true);
  });

  it.each(SEMENTES)('a volta depois da batida é antes do vão e fora dele, na semente %i', semente => {
    const { trilho } = new Mapa(semente);
    const c = new Carrinho(trilho);
    for (let s = 5; s < trilho.fim; s += 1) {
      c.por(s, 10);
      const volta = c.volta();
      expect(volta).toBeLessThan(s);
      expect(trilho.noVao(volta)).toBe(false);
      if (s > trilho.vao && s < trilho.vao + 11) expect(volta).toBeLessThan(trilho.vao - 20);
      if (volta > 4) for (const p of trilho.perigos) if (p.s > volta) expect(p.s - volta).toBeGreaterThan(12);
    }
  });
});

describe('quem ataca avisa antes', () => {
  const parado = (mapa: Mapa, x: number, z: number) => {
    const alvo = new Andarilho(mapa, new Personagem('dutch'));
    alvo.por(x, z, 0);
    return alvo;
  };

  it.each(SEMENTES)('o urso se ergue antes de correr e recua antes do bote, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const urso = new Urso(mapa);
    const alvo = parado(mapa, mapa.centro(97), 97);
    let t = 0;
    const historia: { estado: string; t: number }[] = [];
    urso.aoMudar = estado => historia.push({ estado, t });
    let acertos = 0;
    urso.aoAcertar = () => acertos++;
    for (; t < 20; t += PASSO) urso.passo(PASSO, alvo);
    expect(acertos).toBeGreaterThan(0);
    expect(historia[0]?.estado).toBe('erguendo');
    expect(historia[1]!.t - historia[0]!.t).toBeGreaterThanOrEqual(ERGUER - 0.05);
    historia.forEach(({ estado, t: quando }, i) => {
      if (estado !== 'bote') return;
      expect(historia[i - 1]?.estado).toBe('avisando');
      expect(quando - historia[i - 1]!.t).toBeGreaterThanOrEqual(AVISO_DO_BOTE - 0.02);
    });
  });

  it('rolar na hora do bote escapa do urso', () => {
    const mapa = new Mapa(1);
    const bote = (rolando: boolean) => {
      const urso = new Urso(mapa);
      const alvo = parado(mapa, urso.x, urso.z - 1.2);
      if (rolando) alvo.estado = 'rolando';
      let acertos = 0;
      urso.aoAcertar = () => acertos++;
      urso.mudar('bote');
      for (let t = 0; t < 0.4; t += PASSO) urso.passo(PASSO, alvo);
      return acertos;
    };
    expect(bote(false)).toBe(1);
    expect(bote(true)).toBe(0);
  });

  it.each(SEMENTES)('nenhum lenhador acerta sem ter levantado a serra antes, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const turma = new Turma(mapa, new Sorteio(semente));
    const z = mapa.saida.z + LONGE.clareira;
    const alvo = parado(mapa, mapa.centro(z), z);
    let t = 0;
    const avisos: number[] = [];
    const acertos: number[] = [];
    turma.aoAvisar = () => avisos.push(t);
    turma.aoAcertar = () => {
      acertos.push(t);
      // O aviso de quem acertou já passou inteiro.
      expect(avisos.some(a => t - a >= AVISO)).toBe(true);
      const quem = turma.todos.find(l => l.estado === 'investindo' && l.acertou)!;
      expect(quem).toBeDefined();
    };
    for (; t < 15; t += PASSO) turma.passo(PASSO, alvo);
    expect(acertos.length).toBeGreaterThan(0);
    expect(acertos.length).toBeLessThanOrEqual(avisos.length);
  });

  it.each(SEMENTES)('na beirada do tronco nenhum galho alcança, na semente %i', semente => {
    const mapa = new Mapa(semente);
    for (const lado of [-1, 1]) {
      const escalada = new Escalada(mapa, new Sorteio(semente));
      let [galhos, acertos] = [0, 0];
      escalada.aoAvisar = () => galhos++;
      escalada.aoAcertar = () => acertos++;
      for (let t = 0; t < 30; t += PASSO) {
        [escalada.h, escalada.a] = [20, lado * VOLTA];
        escalada.passo(PASSO, { x: 0, y: 0, pular: false });
      }
      expect(galhos).toBeGreaterThan(8);
      expect(acertos).toBe(0);
    }
  });
});

describe('escalada', () => {
  const PARADO = { x: 0, y: 0, pular: false };
  const nova = () => new Escalada(new Mapa(1), new Sorteio(1));

  it('o galho estala antes de cair e só depois acerta quem não saiu', () => {
    const e = nova();
    let t = 0;
    const [avisos, acertos]: [number[], number[]] = [[], []];
    e.aoAvisar = () => avisos.push(t);
    e.aoAcertar = () => acertos.push(t);
    for (; t < 40; t += PASSO) {
      [e.h, e.a] = [13.5, 0];
      e.passo(PASSO, PARADO);
      const caindo = e.quedas.at(-1);
      // Enquanto estala, não sai do lugar.
      if (caindo && t - avisos.at(-1)! < 0.8) expect(caindo.velocidade).toBe(0);
    }
    expect(acertos.length).toBeGreaterThan(0);
    for (const a of acertos) expect(avisos.some(v => a - v > 1.2 && a - v < 2.6)).toBe(true);
  });

  it('o toco barra a cabeça de quem sobe e apoia o pé de quem desce', () => {
    for (const { h, a } of nova().tocos) {
      const sobe = nova();
      [sobe.h, sobe.a] = [h - 2.6, a];
      for (let i = 0; i < 60; i++) sobe.passo(PASSO, { ...PARADO, y: 1, pular: i === 0 });
      expect(sobe.h).toBeCloseTo(h - 1.75, 5);

      for (const escorregando of [0, 0.75]) {
        const desce = nova();
        [desce.h, desce.a, desce.escorregando] = [h + 0.6, a, escorregando];
        for (let i = 0; i < 60; i++) desce.passo(PASSO, { ...PARADO, y: -1 });
        expect(desce.h).toBeCloseTo(h, 5);
        expect(desce.a).toBeCloseTo(a, 5);
      }
    }
  });
});
