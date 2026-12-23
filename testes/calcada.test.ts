import { AnimationClip, MeshBasicMaterial, Object3D, QuaternionKeyframeTrack, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtrasDoOmbro, CORRENDO } from '../src/fases/calcada/camera';
import { CORRER, Corredor, type Ordem, PARADO, RAIO } from '../src/fases/calcada/corredor';
import { Filmagem, LIMITES } from '../src/fases/calcada/filmagem';
import { Gentes } from '../src/fases/calcada/gente';
import { Montagem } from '../src/fases/calcada/kit';
import { COLADO, CRUZAMENTOS, DEPOIS_DO_TRECHO, FIM, LADO_DIREITO, LADO_ESQUERDO, MARCOS, paredesDaRua, RUA, sortearMapa, TRECHOS } from '../src/fases/calcada/mapa';
import { type Avisos, Multidao, type Pessoa } from '../src/fases/calcada/multidao';
import { Mundo } from '../src/fases/calcada/mundo';
import { criarPoses } from '../src/fases/calcada/poses';
import { Cruzamentos } from '../src/fases/calcada/transito';
import { CameraJogo } from '../src/motor/camera';
import { PASSO } from '../src/motor/laco';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import type { Personagem } from '../src/motor/personagem';
import { correr, semTravar, vigiarTremida } from './robo';

const mudo: Avisos = { esbarrou() {}, agarrou() {}, soltou() {}, derrubou() {}, saltou() {}, quicou() {} };

describe('corrida na calçada', () => {
  it.each([11, 12, 13])('dura de 45 a 120 s na semente %i e não sai da calçada', async semente => {
    const { fim, segundos, placar, trilha } = await correr('calcada', semente);
    expect(fim).toBe('concluir');
    expect(segundos).toBeGreaterThan(45);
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
    const { placar, segundos } = await correr('calcada', semente, (i, { personagem }) => ({ x: Math.sin(i / 45), y: personagem.raiz.position.z < parada ? 1 : 0 }));
    expect(placar.tempo).toBeLessThan(300 - segundos - 1);
    expect(placar.vida).toBe(1);
  });

  it('cada cruzamento devolve 10 s, o fim devolve 25 e cada tropeço cobra o que o painel diz', async () => {
    const { segundos, placar, avisos } = await correr('calcada', 1);
    const contas = avisos.flatMap(a => /^([+-]\d+) SEC$/.exec(a)?.[1] ?? []).map(Number);
    expect(contas.filter(c => c === 10)).toHaveLength(CRUZAMENTOS.length);
    expect(placar.tempo).toBeCloseTo(300 - segundos + 25 + contas.reduce((a, b) => a + b, 0), 0);
  });

  it('as estrelas do caminho contam, além da última', async () => {
    const corridas = await Promise.all([1, 2, 4].map(semente => correr('calcada', semente)));
    expect(Math.max(...corridas.map(c => c.placar.estrelas))).toBeGreaterThan(1);
  });

  it('quem fica no meio do cruzamento é atropelado, perde tempo e volta para a calçada', async () => {
    const rua = CRUZAMENTOS[0]!;
    const { placar, avisos, trilha } = await correr('calcada', 1, (_, { fase, personagem }) => (personagem.raiz.position.z < rua - 3 ? fase.piloto() : {}));
    expect(avisos).toContain('-8 SEC');
    expect(placar.vida).toBe(1);
    const voltas = trilha.filter((p, i) => i > 0 && trilha[i - 1]!.z - p.z > 3);
    expect(voltas.length).toBeGreaterThan(0);
    for (const { z } of voltas) expect(z).toBeLessThan(rua - RUA / 2);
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

  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('pedestres vizinhos nunca usam o mesmo modelo, na semente %i', semente => {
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

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('ninguém entra nas lojas nem anda no meio da avenida, na semente %i', semente => {
    const { mundo, multidao } = povoar(semente);
    const jogador = new Corredor(mundo);
    jogador.por(0, 0, 40, 0);
    for (let i = 0; i < 60 * 20; i++) {
      jogador.passo(PASSO, { ...PARADO, y: 1 }, 0);
      multidao.passo(PASSO, i * PASSO, jogador, false);
      const fora = multidao.pessoas.filter(p => p.papel !== 'fila' && (p.posicao.x < LADO_DIREITO - 0.5 || p.posicao.x > LADO_ESQUERDO + 1.5));
      expect(fora.map(p => [p.papel, p.posicao.x, p.posicao.z])).toEqual([]);
    }
  });
});

describe('tomadas da câmera', () => {
  const trecho = TRECHOS[0]!;
  const correndo = (x = 0) => {
    const c = new Corredor(new Mundo());
    c.por(x, 0, trecho.de + 0.5, 0);
    c.velocidade.z = CORRER;
    return c;
  };
  const alguem = (dz: number, x: number) => {
    const m = new Multidao(new Mundo(), mudo, 1);
    m.povoar(new Scene(), new Gentes(), [{ papel: 'passante', x, z: trecho.de + dz, sentido: -1, rapidez: 1 }]);
    return m.pessoas;
  };

  it('só sai das costas do jogador com o caminho livre', () => {
    const ocupado = new Filmagem();
    ocupado.passo(PASSO, correndo(), alguem(6, 0));
    expect(ocupado.tomada).toBeNull();
    const livre = new Filmagem();
    livre.passo(PASSO, correndo(), alguem(6, 1.6));
    expect(livre.tomada).toBe(trecho.tomada);
  });

  it('volta para as costas quando o trecho acaba, com uma folga em que nada pune', () => {
    const f = new Filmagem();
    const c = correndo();
    f.passo(PASSO, c, []);
    f.passo(PASSO, c, []);
    c.posicao.z = trecho.ate + 0.1;
    f.passo(PASSO, c, []);
    expect(f.tomada).toBeNull();
    expect(c.protegido).toBeGreaterThan(0.5);
  });

  it('de frente o comando de lado inverte, mas só depois que o jogador solta ou troca a direção', () => {
    for (const soltar of [0, -1]) {
      const f = new Filmagem();
      expect(f.comandar(1)).toBe(1);
      f.passo(PASSO, correndo(), []);
      expect(f.comandar(1)).toBe(1);
      expect(f.comandar(soltar)).toBeCloseTo(-soltar);
      expect(f.comandar(1)).toBe(-1);
    }
  });

  it('a última tomada segue sem salto depois da estrela, até a pose do fim', () => {
    const f = new Filmagem();
    const camera = new CameraJogo();
    const c = new Corredor(new Mundo());
    const ultimo = TRECHOS.at(-1)!;
    c.por(0.6, 0, ultimo.de + 0.1, 0);
    let antes: Vector3 | null = null;
    let quadros = 0;
    for (let i = 0; i < 300; i++) {
      const correndo = c.posicao.z < FIM - 1;
      c.passo(PASSO, { ...PARADO, y: correndo ? 1 : 0 }, 0);
      if (correndo) f.passo(PASSO, c, []);
      else f.fechar(quadros++ / 150);
      if (!f.enquadrar(camera, c.posicao, PASSO)) continue;
      const agora = camera.three.position.clone();
      if (antes) expect(agora.distanceTo(antes)).toBeLessThan(0.16);
      antes = agora;
    }
    expect(quadros).toBeGreaterThan(150);
    expect(antes!.z - c.posicao.z).toBeCloseTo(3.35, 2);
  });

  it('o piloto vai para o lado que pediu, antes, durante e depois de cada corte', () => {
    for (const [antes, depois] of [[1, -1], [1, 1], [-1, 1], [0, 1], [0.6, -0.1]] as const) {
      const f = new Filmagem();
      const mandar = (x: number) => f.comandar(f.traduzir(x));
      const chega = (x: number) => {
        const saiu = [mandar(x), mandar(x), mandar(x)];
        // No corte o comando pode soltar por um passo, mas nunca vai para o lado errado.
        for (const s of saiu) expect(s * x).toBeGreaterThanOrEqual(0);
        expect(saiu[2]).toBeCloseTo(x);
      };
      chega(antes);
      f.passo(PASSO, correndo(), []);
      expect(f.tomada).toBe('frente');
      chega(depois);
      f.largar();
      chega(-depois);
    }
  });

  it.each([
    ['alto, no meio da calçada, é filmado', 0, true, true],
    ['alto, rente às lojas, fica na câmera das costas', -1.4, true, false],
    ['baixo não é filmado', 0, false, false],
  ])('o salto sobre os agentes %s, e nunca protege', (_, x, segurandoPulo, filmado) => {
    const f = new Filmagem();
    const c = new Corredor(new Mundo());
    c.por(x, 0, MARCOS.agentes - 2.5, 0);
    c.velocidade.z = CORRER;
    let abriu = false;
    for (let i = 0; i < 50; i++) {
      c.passo(PASSO, { ...PARADO, y: 1, pular: i === 0, segurandoPulo }, 0);
      f.passo(PASSO, c, []);
      abriu ||= f.tomada === 'salto';
      expect(c.protegido).toBe(0);
    }
    expect(abriu).toBe(filmado);
  });

  it('no trecho colado não há nada do lado das lojas, que ele tapa', () => {
    for (let semente = 1; semente <= 40; semente++) {
      const { solidos, gente } = sortearMapa(semente);
      const dentro = (z: number) => z > COLADO[0] && z < COLADO[1];
      expect([...solidos, ...gente].filter(o => o.x < 0 && dentro(o.z)), `semente ${semente}`).toEqual([]);
    }
  });

  it('a placa amarela fica no caminho, longe o bastante dos agentes para desviar e ainda pular', () => {
    const { lugares } = sortearMapa(3);
    const placa = lugares.find(l => l.peca === 'cavalete' && Math.abs(l.z - MARCOS.agentes) < 8)!;
    expect(Math.floor(placa.sorte * 3)).toBe(0);
    expect(Math.abs(placa.x)).toBeLessThan(1);
    expect(MARCOS.agentes - placa.z).toBeGreaterThan(CORRER * 0.8);
  });

  it('nenhum obstáculo sorteado cai onde a câmera anda na frente dele', () => {
    for (let semente = 1; semente <= 40; semente++) {
      const { solidos } = sortearMapa(semente);
      for (const { de, ate } of TRECHOS) {
        const noCaminho = solidos.filter(s => s.z + s.hz > de && s.z - s.hz < ate + DEPOIS_DO_TRECHO && s.x - s.hx < LIMITES[1] + 0.1 && s.x + s.hx > LIMITES[0] - 0.1);
        expect(noCaminho, `semente ${semente}, trecho ${de}`).toHaveLength(0);
      }
    }
  });
});

describe('câmera na partida', () => {
  afterEach(() => void vi.restoreAllMocks());

  /** Joga e devolve os pontos em que a câmera esteve dentro de um objeto da calçada ou de um carro, ou com um carro na frente. */
  const espiar = async (semente: number, mandar?: Parameters<typeof correr>[2], passos = Infinity) => {
    const { solidos } = sortearMapa(semente);
    const dentro: string[] = [];
    let olho = new Vector3();
    let carros: Cruzamentos['carros'] = [];
    const mirar = CameraJogo.prototype.mirar;
    vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
      mirar.apply(this, a);
      olho = this.posicao;
    });
    const andar = Cruzamentos.prototype.passo;
    vi.spyOn(Cruzamentos.prototype, 'passo').mockImplementation(function (this: Cruzamentos, ...a) {
      ({ carros } = this);
      return andar.apply(this, a);
    });
    await correr('calcada', semente, (i, partida) => {
      if (i > passos) return partida.fase.piloto();
      partida.fase.desenhar(1, PASSO);
      const { x, y, z } = olho;
      const s = solidos.find(o => Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz && y < o.topo && y > (o.base ?? 0));
      if (s) dentro.push(`passo ${i}: peça em ${s.x}, ${s.z.toFixed(1)}`);
      // A van é o mais alto e o mais largo dos que cruzam.
      if (carros.some(c => Math.abs(z - c.z) < 0.96 && Math.abs(x - c.x) < 2.3 && y < 1.78)) dentro.push(`passo ${i}: carro, câmera em ${z.toFixed(2)}`);
      const p = partida.personagem.raiz.position;
      if (carros.some(c => Math.abs(p.x - c.x) < 2 && c.z > z + 0.2 && c.z < p.z)) dentro.push(`passo ${i}: carro entre a câmera e o jogador`);
      return mandar ? mandar(i, partida) : partida.fase.piloto();
    });
    return dentro;
  };

  it.each([1, 6, 7, 9, 10, 11, 21])('não entra em objeto nem em carro na semente %i', async semente => {
    expect(await espiar(semente)).toEqual([]);
  });

  it.each([1.75, 2, 2.6, 3.1])('não entra na van nem a deixa cobrir o jogador parado %d m depois da faixa dela', async folga => {
    const parada = CRUZAMENTOS[1]! - 3.1 + folga;
    const dentro = await espiar(1, (_, { fase, personagem }) => (personagem.raiz.position.z < parada - 0.45 ? fase.piloto() : {}), 60 * 75);
    expect(dentro).toEqual([]);
  });
});

describe('regras do movimento de perto', () => {
  it('a câmera das costas respeita os limites da rua estreita', () => {
    const tela = new AtrasDoOmbro();
    const camera = new CameraJogo();
    for (const [x, limites, esperado] of [[2.3, null, 2.6], [2.3, LIMITES, LIMITES[1]], [-2.6, LIMITES, LIMITES[0]]] as const) {
      tela.limites = limites;
      const alvo = new Vector3(x, 0, 0);
      tela.cortar(0, alvo, CORRENDO);
      tela.mirar(camera, alvo, 0, CORRENDO, new Mundo(), PASSO);
      expect(camera.posicao.x).toBeCloseTo(esperado, 5);
    }
  });

  it('a câmera das costas troca de plano sem arrancar de um quadro para o outro', () => {
    const tela = new AtrasDoOmbro();
    const camera = new CameraJogo();
    const alvo = new Vector3();
    tela.cortar(0, alvo, CORRENDO);
    const olho = new Vector3();
    let [andou, tranco] = [0, 0];
    for (let i = 0; i < 480; i++) {
      olho.copy(camera.posicao);
      tela.mirar(camera, alvo, 0, i < 240 ? CORRENDO : { ...CORRENDO, distancia: 3.2, altura: 0.8, volta: 0.4 }, new Mundo(), 1 / 240);
      const agora = camera.posicao.distanceTo(olho);
      if (i > 1) tranco = Math.max(tranco, Math.abs(agora - andou));
      andou = agora;
    }
    expect(tranco).toBeLessThan(0.002);
    expect(camera.posicao.y).toBeCloseTo(0.8, 2);
  });

  it.each([1, -1])('a câmera das costas desvia aos poucos de um mural quando ele passa raspando e já abre, do lado %i', lado => {
    const mural = { x: 1.95 * lado, z: 0, hx: 0.86, hz: 0.2, topo: 1.6 };
    const mundo = new Mundo();
    mundo.por(mural);
    const tela = new AtrasDoOmbro();
    const camera = new CameraJogo();
    const plano = { ...CORRENDO, altura: 1.52 };
    const alvo = new Vector3((1.95 - 0.86 - RAIO) * lado, 0, -6);
    tela.cortar(0, alvo, plano);
    let [antes, ritmo, tranco] = [NaN, NaN, 0];
    for (; alvo.z < 8; alvo.z += 7 * PASSO) {
      if (alvo.z > mural.hz + RAIO) alvo.x += 3 * PASSO * lado;
      tela.mirar(camera, alvo, 0, plano, mundo, PASSO);
      const { x, y, z } = camera.posicao;
      expect(Math.abs(x - mural.x) < mural.hx && Math.abs(z) < mural.hz && y < mural.topo).toBe(false);
      if (!Number.isNaN(ritmo)) tranco = Math.max(tranco, Math.abs(x - antes - ritmo));
      ritmo = x - antes;
      antes = x;
    }
    expect(tranco).toBeLessThan(0.06);
  });

  it('com cadência maior o passo encurta e o relógio acelera na mesma conta', () => {
    const animar = (cadencia: number) => {
      const c = new Corredor(new Mundo());
      c.cadencia = cadencia;
      c.velocidade.z = 6;
      const visto = { pesos: {} as Record<string, number>, ritmo: 0 };
      c.animar({ misturar: (p: Record<string, number>) => (visto.pesos = p), acompanhar: (v: number) => (visto.ritmo = v) } as unknown as Personagem);
      return visto;
    };
    expect(animar(1)).toEqual({ pesos: { correr: 1 }, ritmo: 6 });
    const { pesos, ritmo } = animar(1.25);
    expect(ritmo).toBeCloseTo(7.5);
    // Peso do passo na mistura vezes o ritmo dá a velocidade real: o pé não escorrega.
    expect((pesos['correr']! / (pesos['correr']! + pesos['parado']!)) * ritmo).toBeCloseTo(6);
  });

  it('passar rente à rainha rende o giro uma vez só', async () => {
    const bonus: string[] = [];
    await correr('calcada', 7, undefined, { painel: { ...PAINEL_NULO, bonus: (d = '') => void bonus.push(d) } });
    expect(bonus.filter(b => b.startsWith('SPIN'))).toHaveLength(1);
  });

  it('as poses põem cada osso do braço na direção pedida', () => {
    const corpo = new Object3D();
    const pendurar = (pai: Object3D, nome: string, x: number, y: number) => {
      const o = new Object3D();
      o.name = nome;
      o.position.set(x, y, 0);
      pai.add(o);
      return o;
    };
    for (const [lado, s] of [['E', 1], ['D', -1]] as const) {
      const antebraco = pendurar(pendurar(corpo, `braco_${lado}`, 0.2 * s, 1.4), `antebraco_${lado}`, 0.2 * s, -0.2);
      pendurar(antebraco, `mao_${lado}`, 0.18 * s, -0.18);
    }
    const poses = criarPoses(corpo, new AnimationClip('parado', 2, [new QuaternionKeyframeTrack('perna_E.quaternion', [0], [0, 0, 0, 1])]));
    expect(poses.map(p => p.name)).toEqual(['guarda', 'cintura', 'dancar']);
    const guarda = poses[0]!;
    expect(guarda.tracks.some(t => t.name === 'perna_E.quaternion')).toBe(true);
    for (const t of guarda.tracks) {
      const osso = corpo.getObjectByName(t.name.split('.')[0]!);
      osso?.quaternion.fromArray(t.values as unknown as number[]);
    }
    corpo.updateMatrixWorld(true);
    // Guarda: a mão fechada acima do cotovelo e à frente dele, dos dois lados.
    for (const lado of ['E', 'D']) {
      const [cotovelo, mao] = ['antebraco', 'mao'].map(o => corpo.getObjectByName(`${o}_${lado}`)!.getWorldPosition(new Vector3()));
      expect(mao!.y).toBeGreaterThan(cotovelo!.y + 0.1);
      expect(mao!.z).toBeGreaterThan(cotovelo!.z + 0.05);
    }
  });
});

describe('montagem da rua', () => {
  it('caixas longe uma da outra ficam em malhas separadas, para sair do desenho', () => {
    const malhas = new Montagem(new Map()).caixa('liso', [0, 0, 10], [1, 1, 1], '#fff').caixa('liso', [0, 0, 500], [1, 1, 1], '#fff')
      .fundir(new Map([['liso', new MeshBasicMaterial()]]));
    expect(malhas).toHaveLength(2);
    for (const m of malhas) expect(m.geometry.boundingSphere!.radius).toBeLessThan(2);
  });
});

describe('agentes', () => {
  /** Um agente parado na frente de quem corre, num chão vazio. */
  const enfrentar = (ordem: (passo: number, jogador: Corredor) => Partial<Ordem>) => {
    const mundo = new Mundo();
    const jogador = new Corredor(mundo);
    const conta = { agarrou: 0, soltou: 0, derrubou: 0, preso: 0 };
    const multidao = new Multidao(mundo, { ...mudo, agarrou: () => conta.agarrou++, soltou: () => conta.soltou++, derrubou: () => conta.derrubou++ }, 1);
    multidao.povoar(new Scene(), new Gentes(), [{ papel: 'agente', x: 0, z: 6, sentido: -1, rapidez: 2 }]);
    for (let i = 0; i < 60 * 4 && !conta.soltou && !conta.derrubou; i++) {
      const o = { ...PARADO, y: 1, ...ordem(i, jogador) };
      jogador.passo(PASSO, o, 0);
      multidao.passo(PASSO, i * PASSO, jogador, o.pular || o.empurrar);
      if (jogador.estado === 'preso') conta.preso += PASSO;
    }
    return conta;
  };

  it('segura quem chega, e apertar solta bem antes de ele desistir', () => {
    const quieto = enfrentar(() => ({}));
    expect(quieto).toMatchObject({ agarrou: 1, soltou: 1 });
    expect(quieto.preso).toBeGreaterThan(2);
    const apertando = enfrentar((i, j) => ({ pular: j.estado === 'preso' && i % 6 === 0 }));
    expect(apertando).toMatchObject({ agarrou: 1, soltou: 1 });
    expect(apertando.preso).toBeLessThan(1);
  });

  it('ninguém agarra nem persegue depois que a corrida acaba', () => {
    const mundo = new Mundo();
    const jogador = new Corredor(mundo);
    const conta = { agarrou: 0 };
    const multidao = new Multidao(mundo, { ...mudo, agarrou: () => conta.agarrou++ }, 1);
    multidao.povoar(new Scene(), new Gentes(), [{ papel: 'perseguidor', x: 0, z: -4, sentido: 1, rapidez: 6 }]);
    multidao.desistir();
    for (let i = 0; i < 180; i++) multidao.passo(PASSO, i * PASSO, jogador, false);
    expect(conta.agarrou).toBe(0);
    expect(multidao.pessoas[0]!.posicao.z).toBeCloseTo(-4, 1);
  });

  it('quem chega empurrando derruba o agente em vez de ser preso', () => {
    expect(enfrentar((_, j) => ({ empurrar: j.posicao.z > 2 }))).toMatchObject({ agarrou: 0, derrubou: 1 });
  });
});

describe('quem corre a pé', () => {
  it('o empurrão é uma arrancada curta', () => {
    const c = new Corredor(new Mundo());
    for (let i = 0; i < 90; i++) c.passo(PASSO, { ...PARADO, y: 1 }, 0);
    expect(c.rapidez).toBeLessThan(CORRER + 0.1);
    let maior = 0;
    for (let i = 0; i < 50; i++) {
      c.passo(PASSO, { ...PARADO, y: 1, empurrar: i === 0 }, 0);
      maior = Math.max(maior, c.rapidez);
    }
    expect(maior).toBeGreaterThan(CORRER + 1.5);
    expect(c.empurrando).toBe(0);
  });

  it.each([-0.9, -2.1, 0.9])('bate a cabeça no andaime e cai no mesmo lugar, pulando em x = %d', x => {
    const mundo = new Mundo();
    const mapa = sortearMapa(1);
    mundo.por(...mapa.solidos, ...paredesDaRua());
    const andaime = mapa.solidos.find(s => s.base && s.topo - s.base < 0.3)!;
    const c = new Corredor(mundo);
    c.por(x, 0, andaime.z, 0);
    for (let i = 0; i < 90; i++) {
      c.passo(PASSO, { ...PARADO, pular: i === 0, segurandoPulo: true }, 0);
      expect(Math.abs(c.posicao.x - x)).toBeLessThan(0.05);
      expect(c.posicao.y + 1.75).toBeLessThan(andaime.base! + 0.01);
    }
    expect(c.noAr).toBe(false);
  });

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
