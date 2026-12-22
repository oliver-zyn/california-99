import { describe, expect, it } from 'vitest';
import { Andarilho } from '../src/fases/floresta/andar';
import { type Batida, Carrinho, type ComandosDoCarrinho } from '../src/fases/floresta/carrinho';
import { Escalada, VOLTA } from '../src/fases/floresta/escalada';
import { AVISO, Turma } from '../src/fases/floresta/lenhadores';
import { LONGE, MATA, Mapa } from '../src/fases/floresta/mapa';
import { AVISO_DO_BOTE, ERGUER, Urso } from '../src/fases/floresta/urso';
import { giroCurto } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { Personagem } from '../src/motor/personagem';
import { Sorteio } from '../src/motor/sorteio';
import { correr, semTravar } from './robo';

const SEMENTES = [1, 2, 3, 4, 5, 6];

function semSairDaMata(semente: number, trilha: { x: number; z: number }[]): void {
  const mapa = new Mapa(semente);
  for (const { x, z } of trilha) {
    const naMina = z > mapa.trilho.em(0, 1).posicao.z - 4 && z < mapa.saida.z + 4;
    if (!naMina) expect(Math.abs(mapa.desvio(x, z))).toBeLessThan(MATA);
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
    expect(trilho.em(trilho.junta, 1).posicao.distanceTo(trilho.em(trilho.junta, -1).posicao)).toBeLessThan(0.05);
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
