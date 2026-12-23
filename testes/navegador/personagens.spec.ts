import { expect, test as base, type Page } from '@playwright/test';
import { semYoutube } from './base';

/** Aqui aviso também é falha: animação que não acha o osso só avisa. */
const test = base.extend<{ jogo: Page }>({
  jogo: async ({ page }, usar) => {
    const queixas: string[] = [];
    page.on('console', m => {
      // Sem placa de vídeo, o Chrome avisa que falta uma extensão: não é do modelo.
      if (['error', 'warning'].includes(m.type()) && !/KHR_parallel|GL Driver Message|GPU stall/.test(m.text())) queixas.push(m.text());
    });
    page.on('pageerror', e => queixas.push(String(e)));
    await semYoutube(page);
    await usar(page);
    expect(queixas).toEqual([]);
  },
});

const ELENCO = ['ray', 'dutch', 'milo', 'buck'];
const abrir = async (p: Page, busca: string) => {
  await p.goto(`/?quieto=1&${busca}`);
  await expect.poll(() => p.evaluate(() => window.__jogo?.estado()['tela']), { timeout: 60_000 }).toBe('fase');
  await p.evaluate(() => window.__jogo!.parar(true));
};

test('os 35 clipes tocam nos quatro personagens, com as notas de cada um', async ({ jogo: p }) => {
  await abrir(p, 'fase=exemplo');
  const achados = await p.evaluate(async elenco => {
    const { Elenco, carregarModelo } = (await import('/src/motor/modelos.ts' as string)) as typeof import('../../src/motor/modelos');
    const { animacoes } = await carregarModelo('personagens/animacoes.glb');
    const turma = new Elenco();
    await turma.carregar();
    const parados: string[] = [];
    for (const id of elenco) {
      const gente = turma.criar(id as 'ray');
      const pose = () => {
        const numeros: number[] = [];
        // A pálpebra é do motor e pisca em qualquer clipe: não conta.
        gente.raiz.traverse(o => o.name !== 'palpebras' && numeros.push(...o.quaternion.toArray(), ...o.position.toArray()));
        return numeros;
      };
      for (const { name, duration } of animacoes) {
        gente.tocar(name, { transicao: 0 });
        gente.atualizar(0);
        const antes = pose();
        gente.atualizar(duration * 0.4);
        const depois = pose();
        if (depois.some(n => !Number.isFinite(n))) parados.push(`${id} ${name} quebrou`);
        if (!depois.some((n, i) => Math.abs(n - antes[i]!) > 1e-4)) parados.push(`${id} ${name} parado`);
      }
    }
    return { parados, notas: Object.fromEntries(animacoes.map(a => [a.name, a.userData])) };
  }, ELENCO);
  expect(achados.parados).toEqual([]);
  expect(Object.keys(achados.notas)).toHaveLength(35);
  for (const notas of Object.values(achados.notas)) expect(typeof notas['repete']).toBe('boolean');
  expect(achados.notas).toMatchObject({
    correr: { repete: true, velocidade: 6.2 },
    andar: { velocidade: 1.05 },
    levantar: { repete: false },
    prancha_giro: { repete: false },
    dirigir: { assento: 0.44 },
  });
});

test('o pé apoiado não escorrega, em qualquer velocidade', async ({ jogo: p }) => {
  await abrir(p, 'fase=exemplo');
  const escorregoes = await p.evaluate(async elenco => {
    const { Elenco } = (await import('/src/motor/modelos.ts' as string)) as typeof import('../../src/motor/modelos');
    const turma = new Elenco();
    await turma.carregar();
    const saida: [string, number][] = [];
    for (const id of elenco) {
      for (const [clipe, propria] of [['andar', 1.05], ['correr', 6.2], ['correr_rapido', 9.3]] as const) {
        for (const vezes of [0.7, 1, 1.3]) {
          const velocidade = propria * vezes;
          const gente = turma.criar(id as 'ray');
          gente.tocar(clipe, { transicao: 0 });
          const pontos: { y: number; z: number }[] = [];
          const dt = 1 / 240;
          for (let i = 0; i < 480; i++) {
            gente.raiz.position.z += velocidade * dt;
            gente.acompanhar(velocidade);
            gente.atualizar(dt);
            gente.raiz.updateMatrixWorld(true);
            const { y, z } = gente.posicaoDoOsso('dedos_E');
            pontos.push({ y, z });
          }
          const chao = Math.min(...pontos.map(q => q.y));
          const apoio: number[] = [];
          for (let i = 1; i < pontos.length; i++) {
            if (pontos[i]!.y < chao + 0.012 && pontos[i - 1]!.y < chao + 0.012) apoio.push((pontos[i]!.z - pontos[i - 1]!.z) / dt);
          }
          apoio.sort((a, b) => a - b);
          // Velocidade do pé contra o chão, em parte da velocidade do corpo.
          saida.push([`${id} ${clipe} ${vezes}`, Math.abs(apoio[apoio.length >> 1]!) / velocidade]);
        }
      }
    }
    return saida;
  }, ELENCO);
  expect(escorregoes.filter(([, v]) => !(v < 0.12))).toEqual([]);
});

for (const [fase, titulo] of [['neve', 'desce a neve inteira'], ['calcada', 'corre a calçada inteira'], ['estudio', 'atravessa o estúdio inteiro']] as const) {
  for (const id of ELENCO) {
    test(`${id} ${titulo}`, async ({ jogo: p }) => {
      await abrir(p, `fase=${fase}&semente=5&personagem=${id}`);
      const fim = await p.evaluate(() => {
        const j = window.__jogo!;
        const quem = j.jogo.personagem!.id;
        j.piloto(true);
        for (let i = 1; i < 9600 && j.jogo.telaAtual === 'fase'; i++) {
          if (i % 400) j.jogo.avancar(1);
          else j.avancar(1);
        }
        return { quem, tela: j.jogo.telaAtual, vida: j.jogo.placar.vida };
      });
      expect(fim).toMatchObject({ quem: id, tela: 'fim' });
      expect(fim.vida).toBeGreaterThan(0);
    });
  }
}
