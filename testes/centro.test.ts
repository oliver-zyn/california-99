import { type Material, type Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { filmarQueda, OLHAR_NA_QUEDA, tapaALente } from '../src/fases/centro/camera';
import { Creditos, PAGINAS, SEGUNDOS_POR_PAGINA } from '../src/fases/centro/creditos';
import { alturaDe, ALTO, ateALava, ateBater, BOCA, CORPO, livre, QUEDA, RAIO_LIVRE, RESPIROS, sortearDescida } from '../src/fases/centro/roteiro';
import { retratar } from '../src/fases/centro/retrato';
import { clima } from '../src/fases/centro/rocha';
import { CameraJogo } from '../src/motor/camera';
import { aproximar } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { CorteDaTerra, type Instrumento } from '../src/motor/painel/instrumentos';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import { correr, vigiarTremida } from './robo';

const sementes = Array.from({ length: 40 }, (_, i) => i + 1);
/** Segundos do alto até a plataforma, sem mergulhar. */
const QUEDA_INTEIRA = ALTO / QUEDA;
const fora = { x: 0, y: 0 };
const { lado: LADO, cima: CIMA, baixo: BAIXO } = OLHAR_NA_QUEDA;
describe('queda pelo poço', () => {
  it('sempre há por onde passar em cada altura', () => {
    for (const semente of sementes) {
      const { perigos } = sortearDescida(semente);
      for (const o of perigos) {
        const { y } = o;
        const p = livre(perigos, y + 1, 0, 0, 3, 0.3);
        expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(RAIO_LIVRE);
        for (const outro of perigos) expect(ateBater(outro, p.x, y, p.z, fora), `${semente} ${o.tipo}`).toBeGreaterThan(outro === o ? 0 : -0.01);
      }
    }
  });

  it('ninguém desce ileso sem se mexer, nem colado na parede', () => {
    const batidas: number[] = [];
    for (const semente of sementes) {
      const { perigos } = sortearDescida(semente);
      for (let i = 0; i < 9; i++) {
        const [x, z] = i < 8 ? [Math.sin((i * Math.PI) / 4) * RAIO_LIVRE, Math.cos((i * Math.PI) / 4) * RAIO_LIVRE] : [0, 0];
        batidas.push(perigos.filter(o => ateBater(o, x, o.y, z, fora) < 0).length);
      }
    }
    expect(batidas.filter(n => n === 0).length / batidas.length).toBeLessThan(0.1);
    expect(batidas.reduce((a, b) => a + b) / batidas.length).toBeGreaterThan(1.5);
  });

  it('há mais de um segundo entre um perigo e o outro', () => {
    for (const semente of sementes) {
      const alturas = sortearDescida(semente).perigos.map(o => o.y);
      for (let i = 1; i < alturas.length; i++) {
        const vao = alturas[i - 1]! - alturas[i]!;
        // Dois cristais da mesma barreira ficam a cinco metros e contam como um.
        if (vao > 5.01) expect(vao / QUEDA).toBeGreaterThan(1.1);
      }
    }
  });

  it('as cinco estrelas ficam dentro do poço e fora dos perigos', () => {
    for (const semente of sementes) {
      const { perigos, estrelas } = sortearDescida(semente);
      expect(estrelas).toHaveLength(5);
      for (const e of estrelas) {
        expect(Math.hypot(e.x, e.z)).toBeLessThan(RAIO_LIVRE);
        expect(e.y).toBeGreaterThan(BOCA);
        expect(e.y).toBeLessThan(ALTO);
        for (const o of perigos) if (o.tipo !== 'brasa' && o.tipo !== 'carro') expect(ateBater(o, e.x, e.y, e.z, fora)).toBeGreaterThan(0);
      }
    }
  });
});

it('o retrato solta os dois acabamentos, o que está na cena e o que saiu', () => {
  const p = new Personagem('ray');
  const vistos = new Set<Material>();
  const soltos = new Set<Material>();
  const anotar = () => p.raiz.traverse(o => {
    const m = (o as Mesh).material as Material | undefined;
    if (!m || vistos.has(m)) return;
    vistos.add(m);
    m.addEventListener('dispose', () => soltos.add(m));
  });
  const retrato = retratar(p);
  anotar();
  const antes = vistos.size;
  retrato.trocar(true);
  anotar();
  expect(vistos.size).toBeGreaterThan(antes);
  retrato.soltar();
  expect(soltos.size).toBe(vistos.size);
});

it('nos respiros não há perigo, e a gruta, antes vazia para a câmera sair de cima, agora tem peças até a entrada', () => {
  for (const semente of sementes) {
    const { perigos } = sortearDescida(semente);
    for (const { de, ate } of RESPIROS) for (const o of perigos) expect(o.y > de + 4 || o.y <= ate, `${semente} ${o.tipo} em ${o.y}`).toBe(true);
    const alturas = perigos.map(o => o.y);
    expect(alturas).toEqual([...alturas].sort((a, b) => b - a));
    // Fora dos respiros, nunca mais que dois segundos e meio sem nada.
    for (let i = 1; i < alturas.length; i++) if (alturas[i]! !== RESPIROS[1].ate) expect((alturas[i - 1]! - alturas[i]!) / QUEDA, `${semente} em ${alturas[i]}`).toBeLessThan(2.5);
  }
});

it.each([
  ['a prumo', { volta: 0, altura: 0 }], ['olhando para a direita', { volta: -LADO, altura: 0 }], ['olhando para a esquerda', { volta: LADO, altura: 0 }],
  ['olhando para cima', { volta: 0, altura: CIMA }], ['olhando para baixo', { volta: 0, altura: -BAIXO }],
])('%s, a câmera nunca passa por dentro do que ele acabou de desviar', (_, olhar) => {
  const vel = new Vector3();
  const lugar = new Vector3();
  let pior = Infinity;
  const escondidos = new Set<string>();
  let total = 0;
  for (const semente of sementes) {
    const { perigos } = sortearDescida(semente);
    total += perigos.length;
    const camera = new CameraJogo();
    camera.intensidade = 0;
    // Passa sempre rente: vai e volta na velocidade do jogo, e o que encosta o empurra para fora.
    let [x, z] = [0, 0];
    for (let i = 0; ALTO - i * QUEDA * PASSO > BOCA + 6; i++) {
      const y = ALTO - i * QUEDA * PASSO;
      const t = i * PASSO + semente;
      vel.x = aproximar(vel.x, 12 * Math.sign(Math.sin(t * 1.7) * 5 - x), 4.6, PASSO);
      vel.z = aproximar(vel.z, 12 * Math.sign(Math.sin(t * 1.3 + semente) * 5 - z), 4.6, PASSO);
      [x, z] = [x + vel.x * PASSO, z + vel.z * PASSO];
      let encostou = false;
      for (const o of perigos) {
        const d = ateBater(o, x, y, z, fora);
        if (d >= 0) continue;
        [x, z, encostou] = [x - fora.x * d, z - fora.y * d, true];
      }
      lugar.set(x, y, z);
      filmarQueda(camera, { lugar, vel, mergulho: 0, perigos }, t, PASSO, olhar);
      const c = camera.three.position;
      expect(Math.hypot(c.x, c.z)).toBeLessThan(8);
      if (encostou) continue;
      // O que cobriria a lente não é desenhado. Do resto ela fica fora, com folga para o plano de corte.
      for (const o of perigos) if (tapaALente(o, y, c)) escondidos.add(`${semente} ${o.y}`);
      else pior = Math.min(pior, ateBater(o, c.x, c.y, c.z, fora, alturaDe(o, y)) + CORPO);
    }
  }
  expect(pior).toBeGreaterThan(0.12);
  // Esconder é o último recurso, mesmo para quem passa raspando em tudo.
  expect(escondidos.size / total).toBeLessThan(0.25);
});

it('a câmera desvia da pedra que passa rente, em vez de a pedra sumir', () => {
  const pedra = { tipo: 'pedra', y: 560, x: 0, z: 2.3, raio: 1.5 } as const;
  const lugar = new Vector3(0, 0, 0);
  const camera = new CameraJogo();
  let sumiu = false;
  for (lugar.y = 600; lugar.y > 540; lugar.y -= QUEDA * PASSO) {
    expect(ateBater(pedra, 0, lugar.y, 0, fora)).toBeGreaterThan(0);
    filmarQueda(camera, { lugar, vel: new Vector3(), mergulho: 0, perigos: [pedra] }, 0, PASSO);
    sumiu ||= tapaALente(pedra, lugar.y, camera.posicao);
  }
  expect(sumiu).toBe(false);
});

it('a boca de lava cresce a queda inteira e chega sem salto à altura de verdade', () => {
  let antes = ateALava(ALTO);
  for (let y = ALTO - 1; y >= BOCA; y--) {
    const agora = ateALava(y);
    expect(agora).toBeLessThan(antes);
    expect(antes - agora).toBeLessThan(1.05);
    antes = agora;
  }
  expect(antes).toBeCloseTo(0);
});

it('a brasa sobe ao encontro e o carro cai junto, e os dois cruzam o jogador na altura sorteada', () => {
  for (const o of sortearDescida(3).perigos) {
    expect(alturaDe(o, o.y)).toBe(o.y);
    if (o.tipo === 'brasa') expect(alturaDe(o, o.y + 40)).toBeLessThan(o.y);
    if (o.tipo === 'carro') expect(alturaDe(o, o.y + 40)).toBeGreaterThan(o.y);
  }
});

describe('fase inteira', () => {
  it('quem não desvia bate, e quem bate demais cai de vez', async () => {
    const placar = new Placar();
    placar.vida = 0.1;
    // Vai atrás de cada perigo em vez de fugir.
    const { perigos } = sortearDescida(3);
    const { fim } = await correr('centro', 3, (_, { personagem }) => {
      const { x, y, z } = personagem.raiz.position;
      const o = perigos.find(p => p.tipo === 'pedra' && p.y < y);
      if (o?.tipo !== 'pedra') return {};
      return { x: Math.max(-1, Math.min(1, x - o.x)), y: Math.max(-1, Math.min(1, o.z - z)) };
    }, { placar });
    expect(fim).toBe('falhar');
  }, 30_000);

  it('sem pular nada, mostra todos os créditos e troca o tempo que sobrou por pontos', async () => {
    const corrida = await correr('centro', 2, (_, { fase, personagem }) => {
      const c = fase.piloto();
      // Na roda e nos créditos solta os botões.
      return personagem.raiz.position.y > BOCA ? c : {};
    });
    expect(corrida.fim).toBe('concluir');
    expect(corrida.segundos).toBeGreaterThan(QUEDA_INTEIRA + PAGINAS.length * SEGUNDOS_POR_PAGINA);
    expect(corrida.segundos).toBeLessThan(120);
    expect(corrida.placar.tempo).toBeLessThan(1);
    expect(corrida.placar.pontos).toBeGreaterThan(4000);
  }, 30_000);

  /** Anota o que a fase manda o painel mostrar. */
  const espiao = () => {
    const visto: string[] = [];
    const nome = (i: Instrumento | null) => (i instanceof Creditos ? 'créditos' : i instanceof CorteDaTerra ? 'corte' : 'nada');
    const painel = { ...PAINEL_NULO, instrumento: (i: Instrumento | null) => void visto.push(nome(i)), vida: (sim: boolean) => void visto.push(`vida ${sim}`), bonus: (t: string) => void visto.push(t), cubo: (sim: boolean) => void visto.push(`cubo ${sim}`) };
    return { visto, painel };
  };

  it.each([['vendo', false], ['pulando', true]])('%s a roda, o painel se apaga antes do estouro e os créditos entram depois', async (_, pula) => {
    const { visto, painel } = espiao();
    let retratados = 0;
    let desde = 0;
    const { fim } = await correr('centro', 2, (passo, { fase, cena }) => {
      retratados = 0;
      cena.traverse(o => void (((o as Mesh).material as Material | undefined)?.customProgramCacheKey?.() === 'retrato' && retratados++));
      if (!visto.includes('LANDING +500')) return fase.piloto();
      desde ||= passo;
      return { pular: pula && passo === desde + 40 };
    }, { painel });
    expect(fim).toBe('concluir');
    const so = visto.filter(v => !v.startsWith('STAR') && !v.startsWith('CLOSE'));
    expect(so).toEqual(['corte', 'LANDING +500', 'nada', 'vida false', 'cubo false', 'TIME BONUS', 'créditos', 'nada']);
    expect(retratados).toBeGreaterThan(0);
  }, 30_000);

  it.each([[45, true], [48, false], [50, false], [70, false], [300, true]])('com %i s no relógio, cada décimo que sobra vale um ponto', async (tempo, pula) => {
    const placar = new Placar();
    placar.tempo = tempo;
    let antes = 0;
    let estouro = 0;
    let sobra = 0;
    const { fim } = await correr('centro', 2, (passo, { fase, personagem }) => {
      if (!estouro && placar.pontos - antes >= 2000) [estouro, sobra, antes] = [passo, placar.tempo + PASSO, placar.pontos];
      if (!estouro) antes = placar.pontos;
      if (personagem.raiz.position.y > BOCA) return fase.piloto();
      return { pular: pula && !!estouro && passo === estouro + 150 };
    }, { placar });
    expect(fim).toBe('concluir');
    expect(sobra).toBeGreaterThan(0);
    expect(placar.pontos - antes).toBe(Math.round(sobra * 10));
  }, 30_000);

  it('o relógio não acaba enquanto o vento leva RAY até a plataforma', async () => {
    let chegou = 0;
    await correr('centro', 1, (passo, { fase, personagem }) => {
      if (!chegou && passo > 60 && personagem.raiz.position.y < BOCA) chegou = passo;
      return fase.piloto();
    });
    const placar = new Placar();
    placar.tempo = chegou * PASSO + 0.5;
    expect((await correr('centro', 1, undefined, { placar })).fim).toBe('concluir');
  }, 30_000);

  it.each([['vendo', false], ['pulando', true]])('%s a abertura, chega ao fim', async (_, pula) => {
    const { visto, painel } = espiao();
    const { fim } = await correr('centro', 3, (passo, { fase }) => (passo < 270 ? { pular: pula && passo === 30 } : fase.piloto()), { painel, quieto: false });
    expect(fim).toBe('concluir');
    expect(visto).toContain('LANDING +500');
    // A próxima partida começa com a rocha fria.
    expect(clima.calor.value).toBe(0);
  }, 30_000);

  it.each(['terremoto', 'centro'])('%s não treme entre dois passos', async id => {
    const vigia = vigiarTremida();
    await correr(id, 4, (_, partida) => {
      vigia.olhar(partida);
      return partida.fase.piloto();
    });
    expect(vigia.tremidas).toBe(0);
  }, 60_000);
});
