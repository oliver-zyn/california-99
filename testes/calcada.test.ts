import { AnimationClip, MeshBasicMaterial, Object3D, QuaternionKeyframeTrack, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtrasDoOmbro, CORRENDO } from '../src/fases/calcada/camera';
import { CORRER, Corredor, type Ordem, PARADO, RAIO } from '../src/fases/calcada/corredor';
import { LIMITES } from '../src/fases/calcada/filmagem';
import { Gentes } from '../src/fases/calcada/gente';
import { Montagem } from '../src/fases/calcada/kit';
import { CRUZAMENTOS, DEPOIS_DO_TRECHO, FIM, LADO_DIREITO, LADO_ESQUERDO, MARCOS, paredesDaRua, RUA, sortearMapa, TRECHOS } from '../src/fases/calcada/mapa';
import { type Avisos, Multidao, type Pessoa } from '../src/fases/calcada/multidao';
import { Mundo } from '../src/fases/calcada/mundo';
import { criarPoses } from '../src/fases/calcada/poses';
import { Cruzamentos } from '../src/fases/calcada/transito';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import type { Olhar } from '../src/motor/olhar';
import { PAINEL_NULO } from '../src/motor/painel/painel';
import type { Personagem } from '../src/motor/personagem';
import { correr, type Partida, semTravar, vigiarTremida } from './robo';
import { montarFase } from './taxa';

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
    const { segundos, assistidos, placar, avisos } = await correr('calcada', 1);
    const contas = avisos.flatMap(a => /^([+-]\d+) SEC$/.exec(a)?.[1] ?? []).map(Number);
    expect(contas.filter(c => c === 10)).toHaveLength(CRUZAMENTOS.length);
    expect(placar.tempo).toBeCloseTo(300 - segundos + assistidos + 25 + contas.reduce((a, b) => a + b, 0), 0);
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

/** Quem está acordado na rua a cada passo, e o corredor no meio deles. */
function espiarGente(): { ativas(): readonly Pessoa[]; jogador(): Corredor; soltar(): void } {
  let ativas: readonly Pessoa[] = [];
  let jogador!: Corredor;
  const { passo } = Multidao.prototype;
  const espia = vi.spyOn(Multidao.prototype, 'passo').mockImplementation(function (this: Multidao, ...a) {
    ({ ativas } = this);
    [, , jogador] = a;
    return passo.apply(this, a);
  });
  return { ativas: () => ativas, jogador: () => jogador, soltar: () => espia.mockRestore() };
}

describe('cinemáticas', () => {
  /** Joga com o piloto e anota, a cada passo, o que `ver` devolver. */
  const assistir = async <T>(semente: number, ver: (partida: Partida, passo: number) => T, mandar?: (partida: Partida, passo: number) => Partial<Comandos>) => {
    const vistos: T[] = [];
    const corrida = await correr('calcada', semente, (i, partida) => {
      vistos.push(ver(partida, i));
      return mandar ? mandar(partida, i) : partida.fase.piloto();
    });
    return { ...corrida, vistos };
  };
  /** Tamanho, em segundos, de cada trecho seguido de `true`. */
  const trechos = (ativa: readonly boolean[]) =>
    ativa.map(a => (a ? 'x' : ' ')).join('').split(/ +/).filter(Boolean).map(t => t.length * PASSO);

  it.each([1, 2, 3, 4, 5, 6])('na semente %i, só o salto sobre os agentes e a chegada são assistidos, sem dano nem relógio', async semente => {
    const { vistos, fim } = await assistir(semente, ({ cinema, placar }) => ({ ativa: cinema.ativa, vida: placar.vida, tempo: placar.tempo }));
    expect(fim).toBe('concluir');
    const quanto = trechos(vistos.map(v => v.ativa));
    expect(quanto.length).toBeLessThanOrEqual(2);
    if (quanto.length === 2) {
      expect(quanto[0]).toBeGreaterThan(2);
      expect(quanto[0]).toBeLessThan(3);
    }
    expect(quanto.at(-1)).toBeLessThan(6);
    vistos.forEach(({ ativa, vida, tempo }, i) => {
      const antes = vistos[i - 1];
      if (!ativa || !antes?.ativa) return;
      expect(vida).toBeGreaterThanOrEqual(antes.vida);
      expect(tempo).toBeGreaterThanOrEqual(antes.tempo);
    });
  });

  it('o salto é filmado na maioria das partidas', async () => {
    const corridas = await Promise.all([1, 2, 3, 4, 5, 6].map(s => assistir(s, ({ cinema }) => cinema.ativa)));
    expect(corridas.filter(c => trechos(c.vistos).length === 2).length).toBeGreaterThanOrEqual(3);
  });

  it.each(['assistido', 'pulado'])('depois do salto %s, por cerca de um segundo nada agarra nem derruba', async como => {
    const { jogador, soltar } = espiarGente();
    const folgas: number[] = [];
    let era = false;
    await correr('calcada', 1, (_, { fase, cinema, personagem }) => {
      const noSalto = personagem.raiz.position.z < MARCOS.agentes + 20;
      if (era && !cinema.ativa && noSalto) folgas.push(jogador().protegido);
      era = cinema.ativa;
      return cinema.ativa && noSalto && como === 'pulado' && cinema.tempo > 0.5 ? { pular: true } : fase.piloto();
    });
    soltar();
    expect(folgas).toHaveLength(1);
    expect(folgas[0]).toBeGreaterThan(0.9);
    expect(folgas[0]).toBeLessThan(1.5);
  });

  it('pular a abertura já deixa a câmera atrás dele, e quem volta de um atropelamento volta olhando para a frente', async () => {
    const direcao = new Vector3();
    const pulada = await montarFase('calcada', 1, () => ({ acao: pulada.estado.passos > 40 }));
    while (pulada.cinema.ativa) pulada.laco.quadro(1 / 60);
    pulada.laco.quadro(1 / 60);
    pulada.camera.three.getWorldDirection(direcao);
    expect(Math.abs(Math.atan2(direcao.x, direcao.z)) * (180 / Math.PI)).toBeLessThan(10);
    expect(pulada.camera.three.position.z).toBeLessThan(pulada.personagem.raiz.position.z - 1);
    pulada.encerrar();

    // Parado no meio do cruzamento, olhando para o lado.
    const meio = CRUZAMENTOS[0]!;
    const partida = await montarFase('calcada', 1, f => (partida.personagem.raiz.position.z < meio - 3 ? f.piloto() : {}));
    const { laco, olhar, personagem, encerrar } = partida;
    let [antes, voltou] = [0, false];
    for (let i = 0; i < 60 * 120 && !voltou; i++) {
      olhar.mexer(20, 0);
      laco.quadro(1 / 60);
      voltou = personagem.raiz.position.z < antes - 1;
      antes = personagem.raiz.position.z;
    }
    encerrar();
    expect(voltou).toBe(true);
    expect(olhar.volta).toBe(0);
  });

  it('pular a chegada entrega a estrela e o bônus do mesmo jeito', async () => {
    const inteira = await correr('calcada', 1);
    let toque = 0;
    const pulada = await correr('calcada', 1, (_, { fase, cinema, personagem }) =>
      cinema.ativa && personagem.raiz.position.z > FIM - 12 ? { acao: toque++ > 30 } : fase.piloto());
    expect(pulada.fim).toBe('concluir');
    expect(pulada.placar.estrelas).toBe(inteira.placar.estrelas);
    expect(pulada.placar.pontos).toBe(inteira.placar.pontos);
    expect(pulada.segundos).toBeLessThan(inteira.segundos - 2);
  });

  it('a câmera da chegada segue sem salto da corrida até a pose', async () => {
    let ultimo: Vector3 | null = null;
    let maior = 0;
    await correr('calcada', 1, (_, { fase, camera, personagem }) => {
      fase.desenhar(1, PASSO);
      // Nos primeiros passos o corte ainda está na conta.
      if (personagem.raiz.position.z > FIM - 7) {
        const agora = camera.three.position.clone();
        if (ultimo) maior = Math.max(maior, agora.distanceTo(ultimo));
        ultimo = agora;
      }
      return fase.piloto();
    });
    expect(ultimo).not.toBeNull();
    expect(maior).toBeLessThan(0.17);
  });

  it.each([1, 2, 3, 4, 5, 6])('na chegada ninguém fica entre ele e a câmera, nem colado nela, na semente %i', async semente => {
    const { ativas, soltar } = espiarGente();
    const perto: string[] = [];
    const { laco, camera, cinema, personagem, estado, encerrar } = await montarFase('calcada', semente, f => f.piloto());
    for (let quadro = 0; quadro < 60 * 200 && !estado.fim; quadro++) {
      laco.quadro(1 / 60);
      const { z } = personagem.raiz.position;
      if (!cinema.ativa || z < FIM - 7) continue;
      const c = camera.three.position;
      for (const { posicao: q } of ativas()) {
        if (q.x > 0 && q.z > z && Math.hypot(q.x - c.x, q.z - c.z) < 1.6) perto.push(`quadro ${quadro}: ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
      }
    }
    encerrar();
    soltar();
    expect(perto).toEqual([]);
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

describe('câmera de quem joga', () => {
  const GRAU = 180 / Math.PI;
  /** Mais que isto a partir das costas dele, para onde vai a calçada, já seria outro ângulo. */
  const DAS_COSTAS = 10;

  type Montada = Awaited<ReturnType<typeof montarFase>>;

  /** Joga no laço do jogo, a 60 quadros por segundo, e entrega cada quadro a `ver` só com o jogador no comando. */
  const filmar = async (semente: number, ver: (p: Montada & { cortou: boolean }) => void, mexer?: (olhar: Olhar) => void, comandos?: (p: Montada) => Partial<Comandos>, quadros = 60 * 200) => {
    const partida: Montada = await montarFase('calcada', semente, fase => comandos?.(partida) ?? fase.piloto());
    const { laco, cinema, olhar, personagem, estado } = partida;
    let cortou = true;
    let antes = 0;
    for (let quadro = 0; quadro < quadros && !estado.fim; quadro++) {
      mexer?.(olhar);
      laco.quadro(1 / 60);
      const { z } = personagem.raiz.position;
      // Quem foi atropelado volta alguns metros, com corte.
      if (cinema.ativa || z < antes - 1) cortou = true;
      else {
        ver({ ...partida, cortou });
        cortou = false;
      }
      antes = z;
    }
    partida.encerrar();
    return estado;
  };

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(`fica a menos de ${DAS_COSTAS}° das costas dele, sem corte, na semente %i`, async semente => {
    const olho = new Vector3();
    const direcao = new Vector3();
    let [angulo, salto, lado] = [0, 0, -Infinity];
    const { fim } = await filmar(semente, ({ camera, cortou, personagem }) => {
      const c = camera.three;
      if (!cortou) salto = Math.max(salto, c.position.distanceTo(olho));
      olho.copy(c.position);
      c.getWorldDirection(direcao);
      angulo = Math.max(angulo, Math.abs(Math.atan2(direcao.x, direcao.z)) * GRAU);
      // E ela mesma fica atrás dele.
      lado = Math.max(lado, c.position.z - personagem.raiz.position.z);
    });
    expect(fim).toBe('concluir');
    expect(angulo).toBeLessThan(DAS_COSTAS);
    expect(lado).toBeLessThan(-0.3);
    // Metros por quadro: na arrancada ele faz 0,17; um corte anda mais de um metro.
    expect(salto).toBeLessThan(0.33);
  });

  it.each([1, 2, 3])('quem para atrás de uma peça alta continua no quadro em 4:3, com a câmera fora dela, na semente %i', async semente => {
    const { solidos } = sortearMapa(semente);
    // Murais, placas, bancas e araras: tapam quem está atrás.
    const altas = solidos.filter(s => s.topo > 1.3 && s.topo < 3 && Math.max(s.hx, s.hz) > 0.3 && Math.abs(s.x) < 2.6 && (s.base ?? 0) < 1 && s.z > 10 && s.z < FIM - 15);
    expect(altas.length).toBeGreaterThan(5);
    const peito = new Vector3();
    for (const peca of altas) {
      let desde = 0;
      const partida: Montada = await montarFase('calcada', semente, fase => {
        if (!desde && partida.personagem.raiz.position.z > peca.z + peca.hz + 0.35) desde = partida.estado.passos;
        return desde ? { x: peca.x > 0 ? -1 : 1 } : fase.piloto();
      });
      const { laco, camera, cinema, personagem, estado, encerrar } = partida;
      // Quem esbarra nele sacode a câmera: aqui só importa onde ela fica.
      camera.intensidade = 0;
      let [fora, dentro] = [0, 0];
      while (!estado.fim && (!desde || estado.passos < desde + 180)) {
        laco.quadro(1 / 60);
        if (!desde || cinema.ativa) continue;
        const c = camera.three;
        c.updateMatrixWorld();
        peito.copy(personagem.raiz.position).y += 1.2;
        if (Math.abs(peito.project(c).x) * c.aspect > 4 / 3) fora++;
        const { x, y, z } = c.position;
        if (Math.abs(x - peca.x) < peca.hx && Math.abs(z - peca.z) < peca.hz && y < peca.topo) dentro++;
      }
      encerrar();
      const onde = `peça em ${peca.x.toFixed(1)}, ${peca.z.toFixed(0)}`;
      expect(fora, onde).toBe(0);
      // Entre se encolher e subir, ela ainda raspa na quina por alguns quadros.
      expect(dentro, onde).toBeLessThan(12);
    }
  });

  it.each([1, -1])('com o olhar no limite, do lado %i, apertar direita leva o personagem para a direita da tela', async lado => {
    const direita = new Vector3();
    const antes = new Vector3();
    let [olhou, medidos, quadro] = [0, 0, 0];
    const vai = () => quadro % 90 < 45;
    await filmar(3, ({ camera, olhar, personagem }) => {
      const p = personagem.raiz.position;
      const andou = antes.sub(p).negate();
      direita.setFromMatrixColumn(camera.three.matrixWorld, 0);
      olhou = Math.max(olhou, Math.abs(olhar.volta) * GRAU);
      // Longe das paredes e já com o embalo virado.
      if (vai() && quadro % 90 > 20 && Math.abs(p.x) < 1.6 && Math.hypot(andou.x, andou.z) > 0.02) {
        medidos++;
        expect(andou.dot(direita)).toBeGreaterThan(0);
      }
      antes.copy(p);
      quadro++;
    }, olhar => olhar.mexer(40 * lado, 0), () => ({ x: vai() ? 1 : -1 }), 60 * 15);
    expect(olhou).toBeCloseTo(70, 0);
    expect(medidos).toBeGreaterThan(50);
  });

  it.each([[1, 0], [-1, 0], [1, 1], [-1, 1], [0, -1]])('girada até o fim (%i, %i) não entra em parede, peça nem chão, e ele continua no quadro', async (x, y) => {
    for (const semente of [1, 6, 9]) {
      const { solidos } = sortearMapa(semente);
      const todos = [...solidos, ...paredesDaRua()];
      const erros: string[] = [];
      const peito = new Vector3();
      await filmar(semente, ({ camera, personagem }) => {
        const p = camera.three.position;
        const s = todos.find(o => Math.abs(p.x - o.x) < o.hx && Math.abs(p.z - o.z) < o.hz && p.y < o.topo && p.y > (o.base ?? 0));
        if (s) erros.push(`semente ${semente}: câmera dentro da peça em ${s.x}, ${s.z.toFixed(1)}`);
        if (p.y < 0.1) erros.push(`câmera a ${p.y.toFixed(2)} m do chão`);
        peito.copy(personagem.raiz.position).y += 1.2;
        camera.three.updateMatrixWorld();
        peito.project(camera.three);
        if (Math.abs(peito.x) > 0.95 || Math.abs(peito.y) > 0.95 || peito.z > 1) erros.push(`fora do quadro em z ${personagem.raiz.position.z.toFixed(1)}`);
      }, olhar => olhar.mexer(60 * x, 60 * y));
      expect(erros).toEqual([]);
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
