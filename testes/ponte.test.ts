import { type InstancedMesh, Matrix4, type Scene } from 'three';
import { expect, it } from 'vitest';
import { alturaNoSalto, calcularSalto, chaoDoCabo, DESVIO, FIM, LARGURA, sortearPercurso, TORRES, xDoCabo } from '../src/fases/ponte/cabo';
import { FAIXAS, SELA } from '../src/fases/ponte/estrutura';
import type { MalhaDaPonte } from '../src/fases/ponte/instrumento';
import { Transito } from '../src/fases/ponte/transito';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Placar } from '../src/motor/placar';
import { type Corrida, correr } from './robo';

/** Metros que o jogador perde em cada volta depois de um tombo. */
function voltas(trilha: Corrida['trilha']): number[] {
  const lista: number[] = [];
  for (let i = 1; i < trilha.length; i++) {
    const [a, b] = [trilha[i - 1]!, trilha[i]!];
    if (b.z < a.z - 1.5) lista.push(a.z - b.z);
  }
  return lista;
}

it('nenhum obstáculo ou rajada fica em cima de uma torre', () => {
  for (let semente = 1; semente <= 40; semente++) {
    const { obstaculos, rajadas, estrelas } = sortearPercurso(semente);
    expect(estrelas.length).toBeGreaterThanOrEqual(3);
    for (const { z } of [...obstaculos, ...rajadas]) {
      expect(z).toBeLessThan(FIM);
      for (const t of TORRES) expect(Math.abs(z - t)).toBeGreaterThan(8);
    }
  }
});

it('dura o combinado no roteiro', async () => {
  const { fim, segundos, placar } = await correr('ponte', 3);
  expect(fim).toBe('concluir');
  expect(segundos).toBeGreaterThan(45);
  expect(segundos).toBeLessThan(100);
  expect(placar.estrelas).toBeGreaterThanOrEqual(3);
}, 60_000);

it('os três perigos aparecem em cada partida, com um respiro para a câmera entre eles', () => {
  for (let semente = 1; semente <= 40; semente++) {
    const { obstaculos, rajadas, respiros } = sortearPercurso(semente);
    expect(rajadas.length).toBeGreaterThanOrEqual(2);
    for (const placa of [true, false]) expect(obstaculos.filter(o => (o.tipo === 'placa') === placa).length).toBeGreaterThanOrEqual(2);
    expect(respiros.length).toBeGreaterThanOrEqual(3);
    for (const { de, ate } of respiros) {
      for (const { z } of [...obstaculos, ...rajadas]) {
        // Nada no trecho filmado de lado nem no segundo que vem depois dele.
        expect(z < de - 4 || z > ate + 28).toBe(true);
      }
      // A rajada ainda sopra depois do ponto dela: já acabou quando a câmera vira.
      for (const { z } of rajadas) expect(z < de - 30 || z > ate + 28).toBe(true);
    }
  }
});

it('todo salto de torre passa por cima do aço e chega ao cabo antes do próximo perigo', () => {
  for (const t of TORRES.slice(1)) {
    for (const vz of [15.5, 18]) {
      for (let de = t - 20; de <= t - 5; de += 0.5) {
        const salto = calcularSalto(de, vz);
        for (let z = t - SELA.meia; z <= t + SELA.meia; z += 0.2) {
          expect(alturaNoSalto(salto, z) - chaoDoCabo.altura(0, z)).toBeGreaterThan(SELA.altura);
        }
        expect(de + salto.alcance).toBeLessThan(t + 90);
      }
    }
  }
});

it('o terceiro vão se desce pelo outro cabo', async () => {
  const { trilha, placar } = await correr('ponte', 4);
  expect(placar.vida).toBe(1);
  const noVao = (n: number) => trilha.filter(p => p.z > TORRES[n]! + 100 && p.z < TORRES[n]! + 380);
  for (const p of noVao(1)) expect(Math.abs(p.x)).toBeLessThan(1);
  for (const p of noVao(2)) expect(Math.abs(p.x - LARGURA)).toBeLessThan(1);
  // De um cabo ao outro ele vai pelo ar, sem salto de um quadro.
  for (let i = 1; i < trilha.length; i++) expect(Math.abs(trilha[i]!.x - trilha[i - 1]!.x)).toBeLessThan(2.2);
}, 60_000);

it('da placa se livra quem se inclina para o lado aberto, e só ele', async () => {
  const semente = 3;
  const placa = sortearPercurso(semente).obstaculos.find(o => o.tipo === 'placa')!;
  const vidaCom = async (alvo: number) => {
    const placar = new Placar();
    let depois = 1;
    await correr('ponte', semente, (_, { fase, personagem }) => {
      const { x, z } = personagem.raiz.position;
      if (z > placa.z + 1) {
        depois = Math.min(depois, placar.vida);
        placar.tempo = 0;
      }
      if (z < placa.z - 22) return fase.piloto();
      // `x` do corpo é -sen(a) vezes o raio do cabo.
      const a = -(x - xDoCabo(z)) / 0.55;
      return { x: Math.max(-1, Math.min(1, (alvo - a) * 4)) };
    }, { placar });
    return depois;
  };
  expect(await vidaCom(-placa.lado * DESVIO * 2.2)).toBe(1);
  expect(await vidaCom(0)).toBeCloseTo(0.93);
  expect(await vidaCom(placa.lado * DESVIO * 2.2)).toBeCloseTo(0.93);
}, 60_000);

it('quem não pula é jogado por cima das torres e chega ao fim', async () => {
  const { fim, trilha } = await correr('ponte', 2, (_, { fase }) => ({ ...fase.piloto(), pular: false }));
  // Bater em tudo pode acabar com a vida, mas nenhuma torre segura o jogador.
  expect(['concluir', 'falhar']).toContain(fim);
  expect(Math.max(...trilha.map(p => p.z))).toBeGreaterThan(TORRES[1]! + 50);
}, 60_000);

it('sem equilibrar ele cai, volta para perto e a vida acaba', async () => {
  const { fim, trilha, placar } = await correr('ponte', 1, () => ({}));
  expect(fim).toBe('falhar');
  expect(placar.vida).toBe(0);
  const perdidos = voltas(trilha);
  expect(perdidos.length).toBeGreaterThan(2);
  for (const metros of perdidos) expect(metros).toBeLessThan(45);
  // De volta ao cabo, nunca dentro dele nem no ar.
  expect(trilha.every(p => Number.isFinite(p.y))).toBe(true);
  expect(trilha.at(-1)!.z).toBeGreaterThan(20);
}, 60_000);

it('com o corpo todo para um lado, cai em poucos segundos', async () => {
  let queda = 0;
  await correr('ponte', 1, (passo, { personagem }) => {
    if (!queda && Math.abs(personagem.raiz.position.x) > 1.5) queda = passo / 60;
    return passo > 180 ? { x: 1 } : {};
  });
  expect(queda).toBeGreaterThan(3);
  expect(queda).toBeLessThan(8);
}, 60_000);

/** Metros do carro mais perto do caminhão da chegada, na faixa dele. */
function folgaDoCaminhao(cena: Scene, z: number): number {
  const m = new Matrix4();
  let folga = Infinity;
  for (const malha of cena.children.find(o => o instanceof Transito)!.children as InstancedMesh[]) {
    for (let i = 0; i < malha.count; i++) {
      malha.getMatrixAt(i, m);
      const e = m.elements;
      if (e[5] && Math.abs(e[12]! - FAIXAS[0]) < 0.5) folga = Math.min(folga, Math.abs(e[14]! - z));
    }
  }
  return folga;
}

it('o caminhão da chegada anda sempre para a frente e com a faixa livre, mesmo com tombos', async () => {
  const andou: number[] = [];
  let folga = Infinity;
  let antes: number | null = null;
  let escondido = 0;
  const placar = new Placar();
  await correr('ponte', 1, (_, { fase, cena, personagem }) => {
    const { z: jogador } = personagem.raiz.position;
    const caminhao = cena.getObjectByName('caminhao')!;
    const z = caminhao.position.z;
    // Na volta de um tombo a cena corta: o caminhão some e reaparece junto do jogador.
    if (!caminhao.visible) [antes, escondido] = [null, z];
    else if (z !== escondido && z !== antes) {
      if (antes !== null) andou.push(z - antes);
      antes = z;
      folga = Math.min(folga, folgaDoCaminhao(cena, z));
    }
    return jogador > TORRES[3] + 145 && jogador < FIM - 30 && placar.vida > 0.65 ? { x: 1 } : fase.piloto();
  }, { placar });
  expect(placar.vida).toBeLessThan(0.75);
  expect(andou.length).toBeGreaterThan(20);
  expect(Math.min(...andou)).toBeGreaterThan(0.5);
  expect(folga).toBeGreaterThan(9);
}, 60_000);

it('a abertura não dá pontos, e pular a abertura começa já no cabo', async () => {
  for (const pular of [false, true]) {
    const placar = new Placar();
    const vistos: string[] = [];
    const painel = { ...PAINEL_NULO, aviso: (t: string) => vistos.push(t), bonus: (t = '') => vistos.push(t) };
    let noGo: { pontos: number; acima: number } | null = null;
    let espera = 0;
    await correr('ponte', 1, (passo, { personagem }) => {
      const { y, z } = personagem.raiz.position;
      // Seis passos depois do GO! a posição na tela já é a nova.
      if (vistos.includes('GO!') && !noGo && ++espera > 7) noGo = { pontos: placar.pontos, acima: y - chaoDoCabo.altura(0, z) };
      if (noGo) placar.tempo = 0;
      return { pular: pular && passo === 30, y: passo > 30 ? 1 : 0 };
    }, { placar, painel, quieto: false });
    expect(vistos[0]).toBe('GO!');
    expect(noGo!.pontos).toBeLessThan(20);
    expect(Math.abs(noGo!.acima)).toBeLessThan(0.5);
  }
}, 60_000);

it('de volta de um tombo, a torre não machuca enquanto ele pisca', async () => {
  const placar = new Placar();
  let depois = 0;
  await correr('ponte', 1, (_, { fase, personagem }) => {
    const { x, z } = personagem.raiz.position;
    if (z < 466 && placar.vida === 1) return fase.piloto();
    if (placar.vida === 1) return { x: 1 };
    if (!depois && z > TORRES[1] + 8 && Math.abs(x) < 1) {
      depois = placar.vida;
      placar.tempo = 0;
    }
    return { ...fase.piloto(), pular: false };
  }, { placar });
  expect(depois).toBeCloseTo(0.87);
}, 60_000);

it('lâmpada e barreira tiram vida de quem não pula', async () => {
  const placar = new Placar();
  const perdas: number[] = [];
  let antes = 1;
  await correr('ponte', 2, (_, { fase, personagem }) => {
    // A sela da torre tira o mesmo tanto: perto dela não conta.
    const longeDasTorres = TORRES.every(t => Math.abs(personagem.raiz.position.z - t) > 30);
    if (placar.vida < antes && longeDasTorres) perdas.push(antes - placar.vida);
    antes = placar.vida;
    if (perdas.length > 2) placar.tempo = 0;
    return { ...fase.piloto(), pular: false };
  }, { placar });
  expect(perdas.some(p => Math.abs(p - 0.07) < 1e-6)).toBe(true);
}, 60_000);

it('o painel mostra o corpo tombando antes da queda, para o lado certo', async () => {
  for (const x of [1, -1]) {
    let malha: MalhaDaPonte | null = null;
    const placar = new Placar();
    let maior = 0;
    await correr('ponte', 1, passo => {
      maior = Math.max(maior, (malha?.tombo ?? 0) * x);
      if (placar.vida < 1) placar.tempo = 0;
      return passo > 180 ? { x } : {};
    }, { placar, painel: { ...PAINEL_NULO, localizar: (_a, _b, m) => void (malha = m as MalhaDaPonte) } });
    expect(maior).toBeGreaterThan(0.7);
  }
}, 60_000);
