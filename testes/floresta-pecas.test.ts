import { Mesh, Raycaster, Texture, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Andarilho } from '../src/fases/floresta/andar';
import { Cacador, MIRA } from '../src/fases/floresta/cacador';
import { type Batida, CAIXA, Carrinho, type ComandosDoCarrinho } from '../src/fases/floresta/carrinho';
import { CORTE, Escalada, TOPO, VOLTA, raioDaGigante } from '../src/fases/floresta/escalada';
import { AVISO, Turma } from '../src/fases/floresta/lenhadores';
import { BOCA, CACADOR, LONGE, MATA, Mapa, URSO, maisPerto } from '../src/fases/floresta/mapa';
import type { Texturas } from '../src/fases/floresta/materiais';
import { criarMina, foraDoTunel } from '../src/fases/floresta/mina';
import { NO_CARRINHO, type PlanoDaMina, planoDaMina, seguirNaMina } from '../src/fases/floresta/planos';
import { AVISO_DO_BOTE, ERGUER, Urso } from '../src/fases/floresta/urso';
import { giroCurto } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { Personagem } from '../src/motor/personagem';
import { Sorteio } from '../src/motor/sorteio';

const SEMENTES = [1, 2, 3, 4, 5, 6];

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
      { x: mapa.centro(BOCA - 20), z: BOCA - 20, para: 1, de: BOCA - 21, ate: BOCA - 3 },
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
    const alvo = parado(mapa, mapa.centro(URSO.gatilho + 1), URSO.gatilho + 1);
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

  it.each(SEMENTES)('o caçador aponta antes de atirar, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const cacador = new Cacador(mapa);
    const alvo = parado(mapa, mapa.centro(CACADOR.gatilho + 2), CACADOR.gatilho + 2);
    let [t, mirou, tiros] = [0, Infinity, 0];
    cacador.aoMudar = estado => {
      if (estado === 'mirando') mirou = t;
    };
    cacador.aoAtirar = acertou => {
      tiros++;
      expect(acertou).toBe(true);
      expect(t - mirou).toBeGreaterThanOrEqual(MIRA - 0.02);
    };
    for (; t < 12; t += PASSO) cacador.passo(PASSO, alvo);
    expect(tiros).toBeGreaterThan(1);
  });

  it('quem recua para longe do caçador não leva tiro, e na volta ele aponta de novo', () => {
    const mapa = new Mapa(1);
    const cacador = new Cacador(mapa);
    const alvo = parado(mapa, mapa.centro(CACADOR.gatilho + 1), CACADOR.gatilho + 1);
    let [t, tiros, mirou, avisos] = [0, 0, Infinity, 0];
    cacador.aoMudar = estado => {
      if (estado === 'mirando') [mirou, avisos] = [t, avisos + 1];
    };
    cacador.aoAtirar = () => {
      tiros++;
      expect(t - mirou).toBeGreaterThanOrEqual(MIRA - 0.02);
    };
    const esperar = (segundos: number) => {
      for (const fim = t + segundos; t < fim; t += PASSO) cacador.passo(PASSO, alvo);
    };
    esperar(0.5);
    alvo.por(mapa.centro(20), 20, 0);
    esperar(8);
    expect(tiros).toBe(0);
    expect(avisos).toBe(1);
    expect(cacador.ameaca).toBe(false);
    alvo.por(mapa.centro(CACADOR.z - 6), CACADOR.z - 6, 0);
    esperar(MIRA - 0.1);
    expect(cacador.ameaca).toBe(true);
    expect(tiros).toBe(0);
    esperar(0.3);
    expect(tiros).toBe(1);
    expect(avisos).toBe(2);
  });

  it('tronco entre os dois segura o tiro', () => {
    const mapa = new Mapa(1);
    const cacador = new Cacador(mapa);
    const alvo = parado(mapa, mapa.centro(CACADOR.gatilho + 2), CACADOR.gatilho + 2);
    const z = CACADOR.z - 6;
    const tronco = { x: mapa.centro(z), z, raio: 2, topo: Infinity };
    const { perto } = mapa;
    vi.spyOn(mapa, 'perto').mockImplementation(function* (x, zz) {
      yield* perto.call(mapa, x, zz);
      yield tronco;
    });
    const tiros: boolean[] = [];
    cacador.aoAtirar = acertou => tiros.push(acertou);
    for (let t = 0; t < 5; t += PASSO) cacador.passo(PASSO, alvo);
    expect(tiros).toContain(false);
    expect(tiros).not.toContain(true);
  });

  it('rolar escapa do tiro e o salto em cima do caçador o derruba', () => {
    const mapa = new Mapa(1);
    const encontro = (estado: 'solto' | 'rolando', noAr: boolean, longe: number) => {
      const cacador = new Cacador(mapa);
      const alvo = parado(mapa, mapa.centro(CACADOR.z), CACADOR.z - longe);
      alvo.estado = estado;
      vi.spyOn(alvo, 'noAr', 'get').mockReturnValue(noAr);
      const tiros: boolean[] = [];
      cacador.aoAtirar = acertou => tiros.push(acertou);
      for (let t = 0; t < 4 && !tiros.length; t += PASSO) cacador.passo(PASSO, alvo);
      return { tiros, estado: cacador.estado };
    };
    expect(encontro('solto', false, 5).tiros).toEqual([true]);
    expect(encontro('rolando', false, 5).tiros).toEqual([false]);
    expect(encontro('solto', true, 1.6)).toEqual({ tiros: [], estado: 'caido' });
    // De longe, ou sem sair do chão, não é chute.
    expect(encontro('solto', true, 5).tiros).toEqual([true]);
    expect(encontro('solto', false, 1.6).tiros).toEqual([true]);
  });

  it.each(SEMENTES)('a roda dá tempo de pular antes de fechar e solta quem subiu, na semente %i', semente => {
    const mapa = new Mapa(semente);
    const turma = new Turma(mapa, new Sorteio(semente));
    const z = mapa.gigante.z - 7;
    const alvo = parado(mapa, mapa.centro(z), z);
    const cortes: number[] = [];
    let t = 0;
    turma.aoFechar = () => cortes.push(t);
    turma.cercar(alvo.posicao.x, z);
    for (; t < 9; t += PASSO) {
      turma.passo(PASSO, alvo);
      if (t < 2.5) continue;
      // Fechada de verdade: nenhum vão maior que um terço da volta.
      const voltas = turma.todos.map(l => Math.atan2(l.x - alvo.posicao.x, l.z - alvo.posicao.z)).sort((a, b) => a - b);
      const vaos = voltas.map((a, i) => (voltas[(i + 1) % voltas.length]! - a + Math.PI * 2) % (Math.PI * 2));
      expect(Math.max(...vaos)).toBeLessThan(2.1);
    }
    expect(cortes[0]).toBeGreaterThan(3);
    expect(cortes[1]! - cortes[0]!).toBeGreaterThan(3);
    turma.rodear();
    const antes = cortes.length;
    for (let i = 0; i < 60 * 8; i++) turma.passo(PASSO, alvo);
    expect(cortes.length).toBe(antes);
  });

  it.each(SEMENTES)('na beirada do tronco nenhum galho alcança, na semente %i', semente => {
    const mapa = new Mapa(semente);
    for (const lado of [-1, 1]) {
      const escalada = new Escalada(mapa, new Sorteio(semente));
      let [galhos, acertos] = [0, 0];
      escalada.aoAvisar = () => galhos++;
      escalada.aoAcertar = () => acertos++;
      for (let t = 0; t < 30; t += PASSO) {
        [escalada.h, escalada.a] = [15, lado * VOLTA];
        escalada.passo(PASSO, { x: 0, y: 0, pular: false });
      }
      expect(galhos).toBeGreaterThan(8);
      expect(acertos).toBe(0);
    }
  });
});

describe('cortes de câmera', () => {
  it.each(SEMENTES)('na mina, nenhum corte cai a menos de 16 m de um perigo, na semente %i', semente => {
    const { trilho } = new Mapa(semente);
    const planos = new Set<string>();
    for (let s = 0.5; s < trilho.fim; s += 0.5) {
      const plano = planoDaMina(trilho, s);
      planos.add(plano);
      if (plano === planoDaMina(trilho, s - 0.5)) continue;
      for (const p of [...trilho.perigos.map(p => p.s), trilho.vao]) expect(p > s ? p - s : Infinity).toBeGreaterThan(16);
      // Quem corta muito não deixa ninguém entender onde está.
      expect(planoDaMina(trilho, s + 10)).toBe(plano);
    }
    expect(planos.size).toBeGreaterThanOrEqual(5);
  });

  it.each(SEMENTES)('de onde quer que se volte ao trilho, nenhum plano dura menos de 12 m, na semente %i', semente => {
    const { trilho } = new Mapa(semente);
    for (let volta = 0; volta < trilho.fim - 20; volta += 0.5) {
      let plano: PlanoDaMina = 'mina';
      let desde = -Infinity;
      for (let s = volta; s < trilho.fim; s += 0.25) {
        const novo = seguirNaMina(trilho, s, plano);
        if (novo === plano) continue;
        if (plano !== 'mina') expect(s - desde, `${plano} depois de voltar em ${volta}`).toBeGreaterThanOrEqual(11.75);
        [plano, desde] = [novo, s];
      }
    }
  });

  it('no plano rente a tábua de trás do carrinho não tapa quem joga', () => {
    const { de } = NO_CARRINHO.rente;
    const [cabeca, tras] = [{ y: CAIXA.piso + 1.6, z: 0.45 }, -CAIXA.comprimento / 2 - CAIXA.abre];
    const y = de[1] + ((cabeca.y - de[1]) * (tras - de[2])) / (cabeca.z - de[2]);
    expect(y).toBeGreaterThan(CAIXA.piso + CAIXA.altura + 0.1);
  });

  it('na subida só corta de volta para cima depois de escorregar bastante', () => {
    const e = new Escalada(new Mapa(1), new Sorteio(1));
    const em = (h: number) => {
      e.h = h;
      e.passo(PASSO, { x: 0, y: 0, pular: false });
      return e.acima;
    };
    expect([CORTE - 0.5, CORTE + 0.1, CORTE - 2.6, CORTE - 4].map(em)).toEqual([false, true, true, false]);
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

  it.each(SEMENTES)('sempre sobra um lado livre do galho e do toco, na semente %i', semente => {
    let galhos = 0;
    for (let h0 = CORTE + 1; h0 < TOPO - 6; h0 += 0.35) {
      for (const a0 of [-0.6, 0, 0.6]) {
        const e = new Escalada(new Mapa(semente), new Sorteio(semente + Math.round(h0 * 10)));
        for (let t = 0; t < 2 && !e.quedas.length; t += PASSO) {
          [e.h, e.a] = [h0, a0];
          e.passo(PASSO, PARADO);
        }
        const [queda] = e.quedas;
        if (!queda) continue;
        galhos++;
        const largura = 0.7 / (raioDaGigante(e.h) + 0.4);
        const barram = [queda, ...e.tocos.filter(t => t.h > e.h - 0.5 && t.h < e.h + 4)];
        const livre = Array.from({ length: 51 }, (_, i) => VOLTA * (i / 25 - 1)).some(a => barram.every(b => Math.abs(b.a - a) > largura));
        expect(livre).toBe(true);
      }
    }
    expect(galhos).toBeGreaterThan(60);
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

describe('encontro dos dois túneis da mina', () => {
  const abrir = (semente: number) => {
    const mapa = new Mapa(semente);
    const { raiz } = criarMina(mapa, new Proxy({}, { get: () => new Texture() }) as Texturas);
    raiz.updateMatrixWorld(true);
    return { trilho: mapa.trilho, raiz };
  };

  it.each([1, 3, 6])('nenhum pedaço de parede de um sobra no meio do outro, na semente %i', semente => {
    const { trilho, raiz } = abrir(semente);
    let pior = 0;
    for (const ramo of [1, -1] as const) {
      const g = (raiz.getObjectByName(`galeria_${ramo}`) as Mesh).geometry;
      const p = g.attributes['position']!;
      const usados = new Set(g.index!.array);
      const v = new Vector3();
      let s = trilho.bifurca;
      for (const i of usados) {
        v.fromBufferAttribute(p, i);
        // O ponto da linha mais perto, para saber se ele é do piso.
        s = trilho.bifurca;
        for (let k = trilho.bifurca; k <= trilho.junta; k += 1) if (trilho.em(k, ramo).posicao.distanceToSquared(v) < trilho.em(s, ramo).posicao.distanceToSquared(v)) s = k;
        if (v.y - trilho.em(s, ramo).posicao.y < 0.5) continue;
        pior = Math.min(pior, foraDoTunel(trilho, ramo === 1 ? -1 : 1, v, s));
      }
    }
    expect(pior).toBeGreaterThan(-0.1);
  }, 30_000);

  it('por nenhuma fresta se vê o vazio atrás da pedra', () => {
    const { trilho, raiz } = abrir(1);
    const malhas = raiz.children.filter(o => o instanceof Mesh && o.material === (raiz.getObjectByName('galeria_1') as Mesh).material);
    const raio = new Raycaster();
    const furos: string[] = [];
    for (const ramo of [1, -1] as const) {
      // De onde a câmera olha as duas bocas, na ida e na volta.
      for (const [s, vai] of [[trilho.bifurca + 5, 1], [trilho.junta - 5, -1]] as const) {
        const [p, q] = [trilho.em(s, ramo).posicao, trilho.em(s + 8 * vai, ramo).posicao];
        const olho = p.clone().setY(p.y + 1.7);
        const frente = q.clone().setY(q.y + 1.9).sub(olho).normalize();
        const lado = new Vector3(0, 1, 0).cross(frente).normalize();
        const cima = frente.clone().cross(lado);
        for (let x = -0.9; x <= 0.9; x += 0.045) {
          for (let y = -0.42; y <= 0.3; y += 0.06) {
            raio.set(olho, frente.clone().addScaledVector(lado, x).addScaledVector(cima, y).normalize());
            if (!raio.intersectObjects(malhas, false).length) furos.push(`s ${s.toFixed(0)} ramo ${ramo} ${x.toFixed(2)}/${y.toFixed(2)}`);
          }
        }
      }
    }
    expect(furos).toEqual([]);
  }, 60_000);
});
