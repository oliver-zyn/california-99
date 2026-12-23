import { PerspectiveCamera, SpotLight, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Corredor } from '../src/fases/calcada/corredor';
import { Mundo } from '../src/fases/calcada/mundo';
import { type Cena, Filmagem, maisPertoAdiante } from '../src/fases/estudio/filmagem';
import { FOCOS, rodizio } from '../src/fases/estudio/luzes';
import { CANCELA, type IdSala, salaEm, sortearMapa, Trilho } from '../src/fases/estudio/mapa';
import { CameraJogo } from '../src/motor/camera';
import { PASSO } from '../src/motor/laco';
import { Placar } from '../src/motor/placar';
import { correr, type Partida } from './robo';

/** Passa correndo pela cancela, com o perigo a tantos metros, e conta os quadros de cada resposta. */
function passarNaCancela(filmagem: Filmagem, perigo: (z: number) => number) {
  const jogador = new Corredor(new Mundo());
  const camera = new CameraJogo();
  const conta = { corte: 0, volta: 0, atras: 0 };
  filmagem.parar(new Vector3(0, 0, CANCELA - 2));
  for (let z = CANCELA - 2; z < CANCELA + 12; z += 6.6 * PASSO) {
    const cena: Cena = { jogador, visto: new Vector3(0, 0, z), sala: 'patio', perigo: perigo(z) };
    const r = filmagem.filmar(camera, cena, PASSO);
    conta[r === 'volta' ? 'volta' : r ? 'corte' : 'atras']++;
  }
  return conta;
}

describe('cortes de câmera do estúdio', () => {
  it('com o caminho livre corta uma vez, por menos de um segundo, e volta', () => {
    const filmagem = new Filmagem();
    const { corte, volta } = passarNaCancela(filmagem, () => Infinity);
    expect(corte).toBeGreaterThan(30);
    expect(corte).toBeLessThan(60);
    expect(volta).toBe(1);
    expect(passarNaCancela(filmagem, () => Infinity).corte).toBe(0);
  });

  it('não corta com perigo perto, e larga o corte quando ele chega', () => {
    expect(passarNaCancela(new Filmagem(), () => 5).corte).toBe(0);
    const { corte, volta } = passarNaCancela(new Filmagem(), z => CANCELA + 9 - z);
    expect(volta).toBe(1);
    // Sem o perigo a tomada dura 51 quadros.
    expect(corte).toBeLessThan(48);
  });
});

it('o perigo que conta para o corte é o mais perto, e só o que não ficou para trás', () => {
  const lugares = [[0, 9], [3, 4], [0, -2]] as const;
  expect(maisPertoAdiante(0, 0, 0, lugares)).toBe(5);
  expect(maisPertoAdiante(0, 0, Math.PI, lugares)).toBe(2);
  expect(maisPertoAdiante(0, 0, 0, [[0, -2]])).toBe(Infinity);
});

/** Caminhos retos que disparam cada tomada: rumo do comando, de onde sai, para onde corre e a que altura. */
const CAMINHOS = [
  { nome: 'porta', sala: 'espaco', rumo: -Math.PI / 2, de: [-4.9, 105.4], ate: [-11, 105], y: 0 },
  { nome: 'mesa', sala: 'cozinha', rumo: 0, de: [-25.3, 124.5], ate: [-21.8, 128.2], y: 0.9 },
  { nome: 'mesa', sala: 'cozinha', rumo: 0, de: [-31, 124.3], ate: [-31, 128.5], y: 0.9 },
  { nome: 'castelo', sala: 'castelo', rumo: Math.PI / 2, de: [28.5, 147.4], ate: [40, 147.4], y: 0 },
  { nome: 'castelo', sala: 'castelo', rumo: Math.PI / 2, de: [28.5, 148.6], ate: [34, 152], y: 0 },
  { nome: 'castelo', sala: 'castelo', rumo: Math.PI / 2, de: [28.5, 145], ate: [36, 143], y: 0 },
  { nome: 'porta do ateliê', sala: 'atelie', rumo: 0, de: [34, 152.4], ate: [34.4, 159], y: 0 },
] as const;

describe('tomadas do estúdio', () => {
  it.each(CAMINHOS)('$nome de $de até $ate: não entra em peça, não gira de repente e não troca a direita pela esquerda', ({ nome, sala, rumo, de, ate, y }) => {
    const { solidos } = sortearMapa(1);
    const jogador = new Corredor(new Mundo());
    jogador.noAr = y > 0;
    const camera = new CameraJogo();
    const filmagem = new Filmagem();
    const [dx, dz] = [ate[0] - de[0], ate[1] - de[1]];
    const longe = Math.hypot(dx, dz);
    // Direita do comando, que a tela tem de respeitar.
    const direita = new Vector3(-Math.cos(rumo), 0, Math.sin(rumo));
    const olhar = new Vector3();
    const antes = new Vector3();
    let quadros = 0;
    filmagem.parar(new Vector3(de[0], y, de[1]));
    for (let andou = 0; andou < longe; andou += 6.6 * PASSO) {
      const visto = new Vector3(de[0] + (dx * andou) / longe, y, de[1] + (dz * andou) / longe);
      if (filmagem.filmar(camera, { jogador, visto, sala, perigo: Infinity }, PASSO) !== true) continue;
      expect(filmagem.cortando).toBe(nome);
      const c = camera.posicao;
      expect(solidos.filter(o => Math.abs(c.x - o.x) < o.hx + 0.1 && Math.abs(c.z - o.z) < o.hz + 0.1 && c.y < o.topo + 0.1 && c.y > (o.base ?? 0) - 0.1)).toEqual([]);
      camera.three.updateMatrixWorld();
      camera.three.getWorldDirection(olhar);
      expect(direita.dot(new Vector3(1, 0, 0).applyQuaternion(camera.three.quaternion))).toBeGreaterThan(-0.05);
      if (quadros++) expect(olhar.angleTo(antes)).toBeLessThan(0.08);
      antes.copy(olhar);
    }
    expect(quadros).toBeGreaterThan(12);
  });

  it('rente à parede do castelo não há espaço para a lente, e a tomada nem começa', () => {
    const filmagem = new Filmagem();
    filmagem.parar(new Vector3(29, 0, 142.5));
    const cena: Cena = { jogador: new Corredor(new Mundo()), visto: new Vector3(29.5, 0, 142.5), sala: 'castelo', perigo: Infinity };
    expect(filmagem.filmar(new CameraJogo(), cena, PASSO)).toBe(false);
  });

  it('quem chega perto da lente encerra a tomada, e a próxima não começa logo em seguida', () => {
    const jogador = new Corredor(new Mundo());
    const camera = new CameraJogo();
    const filmagem = new Filmagem();
    const cena = (x: number, z: number, sala: IdSala): Cena => ({ jogador, visto: new Vector3(x, 0, z), sala, perigo: Infinity });
    filmagem.parar(new Vector3(29, 0, 146));
    expect(filmagem.filmar(camera, cena(29.5, 146, 'castelo'), PASSO)).toBe(true);
    expect(filmagem.filmar(camera, cena(28.9, 144, 'castelo'), PASSO)).toBe('volta');
    expect(filmagem.filmar(camera, cena(34, 152.6, 'atelie'), PASSO)).toBe(false);
    expect(filmagem.filmar(camera, cena(34, 152.8, 'atelie'), PASSO)).toBe(false);
  });
});

/** Corre com o piloto, com a câmera à mão, e diz em que salas ela ficou longe das costas dele. */
async function verCortes(semente: number, mandar = (_: number, { fase }: Partida) => fase.piloto()) {
  const camera = new CameraJogo();
  const cortes = new Set<IdSala>();
  let sala: IdSala = 'patio';
  await correr('estudio', semente, (passo, partida) => {
    const p = partida.personagem.raiz.position;
    sala = salaEm(p.x, p.z, sala);
    // Atrás dele, o plano mais longo tem 2,5 m.
    if (passo > 60 && Math.hypot(p.x - camera.posicao.x, p.z - camera.posicao.z) > 3.4) cortes.add(sala);
    return mandar(passo, partida);
  }, { camera } as never);
  return cortes;
}

describe('a fase inteira vista pela câmera', () => {
  it('corta nos cinco cenários', async () => {
    expect([...(await verCortes(7))].sort()).toEqual(['atelie', 'castelo', 'cozinha', 'espaco', 'patio']);
  });

  it('o tremor morre durante um corte', async () => {
    const camera = new CameraJogo();
    let [desde, sobrou] = [0, Infinity];
    await correr('estudio', 7, (passo, { fase, personagem }) => {
      if (!desde && personagem.raiz.position.z > CANCELA + 1) {
        desde = passo;
        camera.tremer(0.8);
      }
      if (desde && passo === desde + 42) sobrou = (camera.three as PerspectiveCamera).position.distanceTo(camera.posicao);
      return fase.piloto();
    }, { camera } as never);
    expect(sobrou).toBeLessThan(0.03);
  });
});

describe('abertura e fim do estúdio', () => {
  it('a abertura não gasta o relógio, e pular começa a corrida antes', async () => {
    const primeiro = { livre: 0, pulando: 0 };
    for (const como of ['livre', 'pulando'] as const) {
      const avisos = await correr('estudio', 1, (passo, { placar: p }) => {
        if (!primeiro[como] && p.tempo < 1.9) primeiro[como] = passo;
        return { pular: como === 'pulando' && passo % 20 === 0 };
      }, { quieto: false, placar: Object.assign(new Placar(), { tempo: 2 }) });
      expect(avisos.avisos[0]).toBe('GO!');
    }
    expect(primeiro.livre * PASSO).toBeGreaterThan(3);
    expect(primeiro.livre * PASSO).toBeLessThan(3.4);
    expect(primeiro.pulando * PASSO).toBeLessThan(1);
  });

  it('cada porta devolve 6 s, e o quadro, 20', async () => {
    const { placar, segundos, avisos } = await correr('estudio', 7);
    const perdidos = avisos.reduce((soma, a) => soma + Number(/^-(\d+) SEC/.exec(a)?.[1] ?? 0), 0);
    expect(avisos.filter(a => a === '+6 SEC')).toHaveLength(4);
    expect(placar.tempo).toBeCloseTo(new Placar().tempo - segundos - perdidos + 4 * 6 + 20, 0);
  });

  it('no fim ele se inclina sem ir somando, e a fase devolve a coluna como estava', async () => {
    let osso: Partida['personagem'] | null = null;
    let maior = 0;
    const giro = (p: Partida['personagem']) => (2 * Math.acos(Math.min(1, Math.abs(p.osso('coluna')!.quaternion.w))) * 180) / Math.PI;
    await correr('estudio', 1, (_, { fase, personagem }) => {
      osso = personagem;
      maior = Math.max(maior, giro(personagem));
      return fase.piloto();
    });
    expect(maior).toBeGreaterThan(18);
    expect(maior).toBeLessThan(35);
    expect(giro(osso!)).toBeLessThan(12);
  });

  it('a inclinação do fim anda também entre dois passos, para não dar trancos num monitor rápido', async () => {
    const mudou: number[] = [];
    await correr('estudio', 1, (_, { fase, personagem }) => {
      const meio = (alfa: number) => (fase.desenhar(alfa, 0), personagem.osso('coluna')!.quaternion.clone());
      mudou.push(meio(0.25).angleTo(meio(0.75)));
      return fase.piloto();
    });
    // Nos últimos 4 s a corrida já acabou: sem tempo de desenho, só a inclinação mexe na coluna.
    expect(mudou.slice(-4 / PASSO).filter(m => m > 1e-4).length).toBeGreaterThan(30);
  });
});

describe('luz e paredes das salas', () => {
  it('são sempre oito refletores, e dentro de cada sala há algum aceso perto', async () => {
    const forca = new Map<IdSala, number>();
    const quantos = new Set<number>();
    let sala: IdSala = 'patio';
    await correr('estudio', 1, (_, { fase, cena, personagem }) => {
      const p = personagem.raiz.position;
      sala = salaEm(p.x, p.z, sala);
      const luzes: SpotLight[] = [];
      cena.traverse(o => o instanceof SpotLight && luzes.push(o));
      quantos.add(luzes.length);
      const perto = luzes.filter(l => Math.hypot(l.target.position.x - p.x, l.target.position.z - p.z) < 10);
      forca.set(sala, Math.max(forca.get(sala) ?? 0, ...perto.map(l => l.intensity)));
      return fase.piloto();
    });
    expect([...quantos]).toEqual([8]);
    for (const dentro of ['espaco', 'cozinha', 'castelo', 'atelie'] as const) expect(forca.get(dentro), dentro).toBeGreaterThan(1);
  });

  it.each([[-19, 104, 107.8], [-30, 134.4, 136.2]])('a parede do cenário em (%d, %d) segura quem corre contra ela', (x, z, parede) => {
    const mundo = new Mundo();
    mundo.por(...sortearMapa(1).solidos);
    const jogador = new Corredor(mundo);
    jogador.por(x, 0, z, 0);
    for (let t = 0; t < 2; t += PASSO) jogador.passo(PASSO, { x: 0, y: 1, pular: false, segurandoPulo: false, empurrar: false, disparar: false }, 0);
    expect(jogador.posicao.z).toBeLessThan(parede);
  });
});

describe('rodízio de luzes do estúdio', () => {
  it('andar um item troca uma vaga só, e a luz principal fica sempre numa vaga com sombra', () => {
    let antes = rodizio(0, 8, FOCOS.length);
    for (let i = 1; i < FOCOS.length; i++) {
      const agora = rodizio(i, 8, FOCOS.length);
      expect(new Set(agora).size).toBe(8);
      expect(agora.filter((item, vaga) => item !== antes[vaga]).length).toBeLessThanOrEqual(1);
      for (const [vaga, item] of agora.entries()) expect(vaga % 4 === 0).toBe(item % 4 === 0);
      antes = agora;
    }
    expect(rodizio(-1, 8, FOCOS.length)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('em todo ponto do caminho há um foco aceso a menos de 11 m', () => {
    const trilho = new Trilho();
    const lugares = FOCOS.map(f => trilho.onde(f.ate[0], f.ate[2], 0, trilho.fim));
    for (let s = 124; s < trilho.fim; s += 1) expect(Math.min(...lugares.map(l => Math.abs(l - s))), `s = ${s}`).toBeLessThan(11);
  });
});
