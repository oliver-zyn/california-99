import { PerspectiveCamera, SpotLight, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Corredor } from '../src/fases/calcada/corredor';
import { Mundo } from '../src/fases/calcada/mundo';
import { FOCOS, rodizio } from '../src/fases/estudio/luzes';
import { CANCELA, type IdSala, salaEm, sortearMapa, Trilho } from '../src/fases/estudio/mapa';
import { CameraJogo } from '../src/motor/camera';
import { giroCurto } from '../src/motor/contas';
import { PASSO } from '../src/motor/laco';
import { Placar } from '../src/motor/placar';
import { filmar, paraADireita, rumoDaCamera } from './costas';
import { correr, type Partida } from './robo';

const GRAU = 180 / Math.PI;
/** Quanto a câmera sai das costas dele, contando a partir de para onde vai o caminho. Só nas curvas ela atrasa. */
const DAS_COSTAS = { reta: 5, curva: 40 };

/** Metros do trilho em que ele está, seguindo a corrida. */
function seguirTrilho() {
  const trilho = new Trilho();
  let s = 16;
  return ({ x, z }: Vector3) => ({ s: (s = trilho.onde(x, z, s)), rumo: trilho.rumo(s), reta: [-6, 0, 4].every(d => Math.abs(giroCurto(trilho.rumo(s), trilho.rumo(s + d))) < 0.02) });
}

describe('câmera de quem joga no estúdio', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('fica nas costas dele, sem corte nem giro brusco, na semente %i', async semente => {
    const onde = seguirTrilho();
    const olho = new Vector3();
    let rumo = 0;
    const maior = { reta: 0, curva: 0, salto: 0, giro: 0 };
    const { estado } = await filmar('estudio', semente, q => {
      const aqui = onde(q.personagem.raiz.position);
      const c = q.camera.three.position;
      const agora = rumoDaCamera(q);
      if (!q.cortou) {
        maior.salto = Math.max(maior.salto, c.distanceTo(olho));
        maior.giro = Math.max(maior.giro, Math.abs(giroCurto(rumo, agora)) * GRAU);
      }
      const lado = aqui.reta ? 'reta' : 'curva';
      maior[lado] = Math.max(maior[lado], Math.abs(giroCurto(aqui.rumo, agora)) * GRAU);
      olho.copy(c);
      rumo = agora;
    });
    expect(estado.fim).toBe('concluir');
    expect(maior.reta).toBeLessThan(DAS_COSTAS.reta);
    expect(maior.curva).toBeLessThan(DAS_COSTAS.curva);
    // Metros e graus por quadro. Um corte anda mais de um metro.
    expect(maior.salto).toBeLessThan(0.45);
    expect(maior.giro).toBeLessThan(2);
  });

  it.each([1, -1])('com o olhar no limite, do lado %i, apertar direita leva o personagem para a direita da tela', async lado => {
    const antes = new Vector3();
    const { solidos } = sortearMapa(3);
    let [olhou, medidos] = [0, 0];
    const vai = (quadro: number) => quadro % 90 < 45;
    let agora = 0;
    await filmar('estudio', 3, q => {
      const p = q.personagem.raiz.position;
      agora = q.quadro;
      olhou = Math.max(olhou, Math.abs(q.olhar.volta) * GRAU);
      // Longe do que o seguraria e já com o embalo virado.
      const livre = solidos.every(o => Math.abs(p.x - o.x) > o.hx + 0.6 || Math.abs(p.z - o.z) > o.hz + 0.6);
      if (!q.cortou && livre && vai(agora) && agora % 90 > 22 && p.distanceTo(antes) > 0.02) {
        medidos++;
        expect(paraADireita(q, antes)).toBeGreaterThan(0);
      }
      antes.copy(p);
    }, { mexer: olhar => olhar.mexer(40 * lado, 0), comandos: () => ({ x: vai(agora) ? 1 : -1 }), segundos: 15 });
    expect(olhou).toBeCloseTo(70, 0);
    expect(medidos).toBeGreaterThan(50);
  });

  it.each([[1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1]])('girada até o fim (%i, %i) não entra em parede, peça nem chão, e ele continua no quadro', async (x, y) => {
    for (const semente of [1, 4, 6]) {
      const { solidos } = sortearMapa(semente);
      const erros: string[] = [];
      const peito = new Vector3();
      const { estado } = await filmar('estudio', semente, ({ camera: { three }, personagem }) => {
        const p = three.position;
        const s = solidos.find(o => Math.abs(p.x - o.x) < o.hx && Math.abs(p.z - o.z) < o.hz && p.y < o.topo && p.y > (o.base ?? 0));
        if (s) erros.push(`semente ${semente}: câmera dentro da peça em ${s.x}, ${s.z.toFixed(1)}`);
        if (p.y < 0.1) erros.push(`câmera a ${p.y.toFixed(2)} m do chão`);
        peito.copy(personagem.raiz.position).y += 1.2;
        three.updateMatrixWorld();
        peito.project(three);
        // Também em 4:3.
        if (Math.abs(peito.x) * three.aspect > 4 / 3 || Math.abs(peito.y) > 1.02 || peito.z > 1) erros.push(`semente ${semente}: fora do quadro em ${personagem.raiz.position.toArray().map(n => n.toFixed(1))}`);
      }, { mexer: olhar => olhar.mexer(60 * x, 60 * y) });
      expect(estado.fim).toBe('concluir');
      expect(erros).toEqual([]);
    }
  });
});

describe('câmera do estúdio com quem sai do caminho', () => {
  it.each([[1, 1], [3, -1]])('de lado contra as peças, ela não entra nelas (semente %i, lado %i)', async (semente, x) => {
    const { solidos } = sortearMapa(semente);
    let [quadros, dentro, passo] = [0, 0, 0];
    await filmar('estudio', semente, ({ camera: { three: { position: p } }, placar }) => {
      placar.vida = 1;
      placar.tempo = 200;
      quadros++;
      if (solidos.some(o => Math.abs(p.x - o.x) < o.hx && Math.abs(p.z - o.z) < o.hz && p.y < o.topo && p.y > (o.base ?? 0))) dentro++;
    }, { segundos: 70, volta: 4, comandos: ({ cinema }) => (passo++, cinema.ativa ? {} : passo % 240 > 150 ? { x, y: 0.4 } : undefined) });
    expect(quadros).toBeGreaterThan(1500);
    expect(dentro).toBe(0);
  });

  it('quem é posto para fora volta olhando para a frente', async () => {
    const voltas: number[] = [];
    let saiu = false;
    await filmar('estudio', 1, q => {
      saiu ||= q.personagem.raiz.position.z > CANCELA;
      if (q.cortou && saiu) voltas.push(Math.abs(q.olhar.volta) * GRAU);
      q.placar.vida = 1;
    }, { segundos: 40, comandos: () => (saiu ? {} : undefined), mexer: olhar => olhar.mexer(60, 0) });
    expect(voltas.length).toBeGreaterThan(1);
    expect(Math.max(...voltas)).toBeLessThan(10);
  });
});

describe('cinemáticas do estúdio', () => {
  /** Joga e conta quanto dura cada cinemática, e o que a do meio custou. */
  const assistir = async (semente: number, pularEm = Infinity) => {
    const cenas: number[] = [];
    let [desde, gasto] = [0, 0];
    let antes: { vida: number; tempo: number } | null = null;
    const partida = await filmar('estudio', semente, ({ cinema, placar }) => {
      if (cinema.ativa) {
        if (!desde) antes = { vida: placar.vida, tempo: placar.tempo };
        desde += PASSO;
        if (cenas.length === 1) gasto = Math.max(gasto, antes!.vida - placar.vida, antes!.tempo - placar.tempo);
      } else if (desde) {
        cenas.push(desde);
        desde = 0;
      }
    }, { tudo: true, comandos: ({ cinema }) => (cenas.length === 1 && cinema.ativa && cinema.tempo > pularEm ? { pular: true } : undefined) });
    return { cenas, gasto, fim: partida.estado.fim };
  };

  it.each([1, 2, 3, 4, 5, 6])('na semente %i há a abertura, o salto da cancela e o fim, sem dano nem relógio no meio', async semente => {
    const { cenas, gasto, fim } = await assistir(semente);
    expect(fim).toBe('concluir');
    expect(cenas).toHaveLength(3);
    expect(cenas[1]).toBeGreaterThan(2);
    expect(cenas[1]).toBeLessThan(3);
    expect(gasto).toBe(0);
  });

  it('o salto da cancela pode ser pulado, e a fase segue', async () => {
    const { cenas, gasto, fim } = await assistir(2, 0.5);
    expect(fim).toBe('concluir');
    expect(cenas[1]).toBeLessThan(0.7);
    expect(gasto).toBe(0);
  });

  it.each([1, 2, 3])('quem fica parado depois do salto tem mais de um segundo até alguém o pegar, na semente %i', async semente => {
    let [desde, pego] = [0, Infinity];
    let antes = 0;
    await filmar('estudio', semente, ({ quadro, personagem, placar, cinema }) => {
      if (personagem.raiz.position.z > CANCELA && !cinema.ativa) desde ||= quadro;
      // O relógio só pula para trás quando alguém o segura ou o derruba.
      if (desde && antes - placar.tempo > 1) pego = Math.min(pego, quadro);
      antes = placar.tempo;
    }, { comandos: () => (desde ? {} : undefined), segundos: 16 });
    expect(desde).toBeGreaterThan(0);
    expect((pego - desde) / 60).toBeGreaterThan(1);
  });
});

describe('a fase inteira vista pela câmera', () => {
  it('o tremor morre em pouco mais de meio segundo', async () => {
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
    const { placar, segundos, assistidos, avisos } = await correr('estudio', 7);
    const perdidos = avisos.reduce((soma, a) => soma + Number(/^-(\d+) SEC/.exec(a)?.[1] ?? 0), 0);
    expect(avisos.filter(a => a === '+6 SEC')).toHaveLength(4);
    expect(placar.tempo).toBeCloseTo(new Placar().tempo - segundos + assistidos - perdidos + 4 * 6 + 20, 0);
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
