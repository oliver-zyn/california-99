import { type Material, type Quaternion, ShaderLib, Texture, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tapaALente } from '../src/fases/centro/camera';
import { desfazer, FLECHA, vestir } from '../src/fases/centro/poses';
import { cristalino, rochoso } from '../src/fases/centro/rocha';
import { RODA, Roda, TODOS } from '../src/fases/centro/roda';
import { alturaDe, ateBater, BOCA, type Perigo, RAIO_LIVRE, RESPIROS, sortearDescida } from '../src/fases/centro/roteiro';
import { CameraJogo } from '../src/motor/camera';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import { Personagem } from '../src/motor/personagem';
import { Placar } from '../src/motor/placar';
import type { IdPersonagem } from '../src/motor/tipos';
import { correr, type Partida } from './robo';

const fora = { x: 0, y: 0 };
type Manda = (passo: number, partida: Partida) => Partial<Comandos>;
/** Joga desenhando uma vez por passo, como na tela, e olha cada quadro da queda. Depois da boca, pula tudo. */
async function cair(semente: number, manda: Manda | null, olhar: (partida: Partida, passo: number) => void, placar = new Placar()): Promise<void> {
  await correr('centro', semente, (passo, partida) => {
    const { fase, personagem } = partida;
    if (!passo) {
      // O robô também desenha a cada seis passos, com um tempo seis vezes maior: isso não acontece na tela.
      const desenhar = fase.desenhar.bind(fase);
      fase.desenhar = (alfa, dt) => void (dt < PASSO * 2 && desenhar(alfa, dt));
    }
    fase.desenhar(1, PASSO);
    if (personagem.raiz.position.y <= BOCA + 7) return { pular: passo % 20 < 5 };
    if (passo > 2) olhar(partida, passo);
    return manda ? manda(passo, partida) : fase.piloto();
  }, { placar });
}
/** Vai atrás do próximo perigo, em vez de fugir. */
function perseguir(perigos: readonly Perigo[], p: Vector3): Partial<Comandos> {
  const o = perigos.find(o => alturaDe(o, p.y) < p.y);
  if (!o) return {};
  const alto = alturaDe(o, p.y);
  return ateBater(o, p.x, alto, p.z, fora, alto) < -0.3 ? {} : { x: fora.x, y: -fora.y };
}
/** Vê o pouso inteiro e pula o resto. */
const depoisDoPouso = (y: number, passo: number): Partial<Comandos> => (y > 5 ? {} : { pular: passo % 20 < 5 });
const parado: Manda = () => ({});
const vaivem: Manda = passo => ({ x: Math.floor(passo / 50) % 2 ? 1 : -1, y: Math.floor(passo / 37) % 2 ? 1 : -1 });

afterEach(() => void vi.restoreAllMocks());

it.each<[string, number, Manda | null]>([
  ['robô', 10, null], ['robô', 4, null], ['parado', 11, parado], ['para baixo', 14, () => ({ y: -1 })], ['para a esquerda', 4, () => ({ x: -1 })],
  ['para a esquerda', 12, () => ({ x: -1 })], ['freando', 11, () => ({ pular: true })], ['vaivém', 2, vaivem],
])('%s, semente %i: ele fica na tela, e nem a câmera nem o corpo pulam', async (_, semente, manda) => {
  let camera!: CameraJogo;
  const { mirar } = CameraJogo.prototype;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    camera = this;
    mirar.apply(this, a);
  });
  const antes = { corpo: new Vector3(), lente: new Vector3(), naCena: true };
  let [saiu, corpoAndou, lenteAndou] = [0, 0, 0];
  let [semCabeca, quadros] = [0, 0];
  const cabeca = new Vector3();
  await cair(semente, manda, ({ cena, cinema: { ativa: naCena }, personagem: { raiz: { position: p } } }) => {
    camera.three.updateMatrixWorld();
    const ray = cena.getObjectByName('personagem_ray')!;
    ray.updateMatrixWorld();
    ray.getObjectByName('cabeca')!.getWorldPosition(cabeca).project(camera.three);
    quadros++;
    semCabeca += +(Math.max(Math.abs(cabeca.x), Math.abs(cabeca.y)) > 0.92);
    const t = p.clone().project(camera.three);
    saiu = Math.max(saiu, Math.abs(t.x), Math.abs(t.y));
    const lente = camera.posicao.clone().sub(p).setY(0);
    if (antes.naCena === naCena) {
      corpoAndou = Math.max(corpoAndou, Math.hypot(p.x - antes.corpo.x, p.z - antes.corpo.z));
      if (!naCena) lenteAndou = Math.max(lenteAndou, lente.distanceTo(antes.lente));
    }
    antes.corpo.copy(p);
    antes.lente.copy(lente);
    antes.naCena = naCena;
  });
  expect(saiu).toBeLessThan(0.9);
  expect(semCabeca / quadros).toBeLessThan(0.01);
  expect(corpoAndou).toBeLessThan(0.75);
  // Em relação ao corpo: inclui o tranco dele na batida.
  expect(lenteAndou).toBeLessThan(0.5);
}, 30_000);

it.each<[string, number, Manda | null]>([['parado', 10, parado], ['robô', 4, null], ['vaivém', 6, vaivem]])('%s, semente %i: o perigo desenhado é o que bate, e o que some da frente da lente não volta', async (_, semente, manda) => {
  let camera!: CameraJogo;
  const { mirar } = CameraJogo.prototype;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    camera = this;
    mirar.apply(this, a);
  });
  const { perigos } = sortearDescida(semente);
  const sumiu = new Set<Perigo>();
  const vistos = new Set<Perigo['tipo']>();
  const lugar = new Vector3();
  await cair(semente, manda, ({ cena, personagem }) => {
    const { y } = personagem.raiz.position;
    perigos.forEach((o, i) => {
      const objeto = cena.getObjectByName(`perigo_${i}`)!;
      const alto = alturaDe(o, y);
      if (tapaALente(o, y, camera.three.position)) sumiu.add(o);
      expect(objeto.visible, `${o.tipo} a ${(alto - y).toFixed(1)} m`).toBe(alto < y + 14 && alto > y - 175 && !sumiu.has(o));
      if (!objeto.visible) return;
      vistos.add(o.tipo);
      objeto.getWorldPosition(lugar);
      expect(lugar.y, o.tipo).toBeCloseTo(alto, 3);
      if ('x' in o) expect(Math.hypot(lugar.x - o.x, lugar.z - o.z), o.tipo).toBeLessThan(1e-3);
    });
  });
  expect(vistos.size).toBe(5);
  if (manda) expect(sumiu.size).toBeGreaterThan(0);
}, 30_000);

it('nenhuma estrela fica dentro da cinemática da garganta, nem logo depois do corte', () => {
  const [, { de, ate }] = RESPIROS;
  for (let semente = 1; semente <= 200; semente++) {
    const { estrelas, perigos } = sortearDescida(semente);
    for (const e of estrelas) {
      expect(e.y >= de || e.y <= ate + 6, `${semente}: ${e.y}`).toBe(true);
      for (const o of perigos) if (o.tipo !== 'brasa' && o.tipo !== 'carro') expect(ateBater(o, e.x, e.y, e.z, fora), `${semente}`).toBeGreaterThan(0);
    }
  }
});

describe('regras da queda', () => {
  it('a parede segura quem empurra para o lado', async () => {
    let longe = 0;
    await cair(5, () => ({ x: 1 }), ({ personagem: { raiz: { position: p } } }) => void (longe = Math.max(longe, Math.hypot(p.x, p.z))));
    // O quadril balança em volta do ponto que a fase move.
    expect(longe).toBeGreaterThan(RAIO_LIVRE - 1.5);
    expect(longe).toBeLessThan(RAIO_LIVRE + 1.2);
  }, 30_000);

  it('mergulhar chega antes, e abrir os braços chega depois', async () => {
    const segundos = async (manda: Partial<Comandos>) => {
      let n = 0;
      await cair(5, (_, { fase }) => ({ ...fase.piloto(), ...manda }), () => void n++);
      return n * PASSO;
    };
    const [mergulho, normal, freada] = [await segundos({ especial: true }), await segundos({}), await segundos({ pular: true })];
    expect(mergulho).toBeLessThan(normal * 0.8);
    expect(freada).toBeGreaterThan(normal * 1.2);
  }, 60_000);

  it('todo perigo tira vida, a brasa mais, e depois da batida há um respiro', async () => {
    const levou = new Map<Perigo['tipo'], Set<number>>();
    let menorVao = Infinity;
    for (const semente of [1, 2, 3]) {
      const { perigos } = sortearDescida(semente);
      const placar = new Placar();
      let [ultima, y] = [-Infinity, 0];
      await cair(semente, (_, { personagem }) => {
        return perseguir(perigos, personagem.raiz.position);
      }, ({ personagem }, passo) => {
        y = personagem.raiz.position.y;
        if (placar.vida === 1) return;
        const o = perigos.reduce((a, b) => (Math.abs(alturaDe(b, y) - y) < Math.abs(alturaDe(a, y) - y) ? b : a));
        levou.set(o.tipo, (levou.get(o.tipo) ?? new Set()).add(Math.round((1 - placar.vida) * 100)));
        menorVao = Math.min(menorVao, passo - ultima);
        ultima = passo;
        placar.vida = 1;
      }, placar);
    }
    expect(Object.fromEntries([...levou].map(([tipo, x]) => [tipo, [...x]]))).toEqual({ pedra: [15], arco: [15], cristal: [15], carro: [15], brasa: [20] });
    expect(menorVao * PASSO).toBeGreaterThan(1.1);
  }, 60_000);

  it('o robô pega as cinco estrelas', async () => {
    const placar = new Placar();
    await cair(7, null, () => undefined, placar);
    expect(placar.estrelas).toBe(5);
  }, 30_000);

  it('quem bate pouco antes do pouso não desfaz várias voltas de uma vez', async () => {
    let [maior, batidas, viu] = [0, 0, 0];
    for (const semente of [2, 8, 9]) {
      let antes: Quaternion | null = null;
      const placar = new Placar();
      await correr('centro', semente, (passo, { cena, fase, personagem }) => {
        const { y } = personagem.raiz.position;
        batidas += +(placar.vida < 1);
        placar.vida = 1;
        const ray = cena.getObjectByName('personagem_ray');
        // Só o pouso: da boca até o corte para a plataforma.
        if (ray && y < BOCA + 5 && y > 7) {
          fase.desenhar(1, 0);
          const giro = ray.quaternion.clone();
          if (antes) maior = Math.max(maior, giro.angleTo(antes));
          antes = giro;
          viu++;
        }
        return y > BOCA + 6 ? vaivem(passo, null as never) : depoisDoPouso(y, passo);
      }, { placar });
    }
    expect(batidas).toBeGreaterThan(5);
    expect(viu).toBeGreaterThan(200);
    expect(maior).toBeLessThan(0.12);
  }, 30_000);
});

it('quem bate no último perigo e mergulha chega de frente à plataforma', async () => {
  for (const semente of [1, 8, 9]) {
    const { perigos } = sortearDescida(semente);
    const placar = new Placar();
    const lado = new Vector3();
    await correr('centro', semente, (passo, { cena, personagem }) => {
      placar.vida = 1;
      const p = personagem.raiz.position;
      const ray = cena.getObjectByName('personagem_ray');
      if (ray && p.y < BOCA + 5 && p.y > 7) lado.set(1, 0, 0).applyQuaternion(ray.quaternion);
      return p.y > BOCA + 6 ? { ...perseguir(perigos.slice(-1), p), especial: true } : depoisDoPouso(p.y, passo);
    }, { placar });
    // 1 seria de frente sem nenhum balanço do corpo.
    expect(lado.x, `${semente}`).toBeGreaterThan(0.85);
  }
}, 60_000);

it('o que a pose muda volta ao que o animador deixou', () => {
  const p = new Personagem('ray');
  const antes = Object.keys(FLECHA).map(n => p.osso(n)!.quaternion.clone());
  // Duas vezes por cima: volta à primeira, não à do meio.
  vestir(p, FLECHA);
  vestir(p, { coluna: [40, 0, 0] });
  expect(p.osso('coluna')!.quaternion.angleTo(antes[0]!)).toBeGreaterThan(0.3);
  desfazer();
  Object.keys(FLECHA).forEach((n, i) => expect(p.osso(n)!.quaternion.angleTo(antes[i]!), n).toBeLessThan(1e-6));
});

it('na plataforma, os dois de fora entram antes de o cubo carregar', () => {
  const roda = new Roda({} as Record<IdPersonagem, Personagem>);
  expect(TODOS.filter(id => roda.aparece(id, 0, 0)).sort()).toEqual(['milo', 'ray']);
  expect(TODOS.every(id => roda.aparece(id, RODA.chegam, 0))).toBe(true);
});

describe('shader pronto', () => {
  const compilar = (m: Material) => {
    const p = { uniforms: {}, vertexShader: ShaderLib.phong.vertexShader, fragmentShader: ShaderLib.phong.fragmentShader };
    m.onBeforeCompile(p as never, null as never);
    return p;
  };
  const t = new Texture();
  const pedraria = { pedra: t, relevo: t, camadas: t, relevoDasCamadas: t };

  it.each([['parede do poço', { poco: true }, ['transformed.xz *=', 'discard', '*= 0.08']], ['pedra solta', { contorno: 0.5 }, ['corDaBeira *']]] as const)('%s leva todas as luzes', (_, opcoes, seus) => {
    const { vertexShader, fragmentShader } = compilar(rochoso(pedraria, opcoes));
    const tudo = vertexShader + fragmentShader;
    for (const pedaco of ['varying vec3 vMundo', 'vPedra = position', 'uniform vec4 focos', 'friaDaPedra = 1.0', 'torce', 'solta += coresDosFocos', 'outgoingLight += diffuseColor.rgb * solta', ...seus]) expect(tudo).toContain(pedaco);
  });

  it('o cristal leva as faces que acendem', () => {
    const { vertexShader, fragmentShader } = compilar(cristalino());
    expect(vertexShader).toContain('vDentro =');
    expect(fragmentShader).toContain('float janela');
  });
});
