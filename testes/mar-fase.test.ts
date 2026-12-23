import { type Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as poses from '../src/fases/centro/poses';
import { Diretor } from '../src/fases/mar/camera';
import * as carona from '../src/fases/mar/carona';
import { BAIA, FIM } from '../src/fases/mar/fundo';
import { Nadador } from '../src/fases/mar/nado';
import { aguaEm, Onda } from '../src/fases/mar/onda';
import { Moradores } from '../src/fases/mar/vida';
import { CameraJogo } from '../src/motor/camera';
import { Discos } from '../src/motor/efeitos/particulas';
import type { Comandos } from '../src/motor/entrada';
import { Placar, TEMPO_INICIAL } from '../src/motor/placar';
import { correr, type Partida } from './robo';

vi.mock('../src/fases/centro/poses', async original => {
  const de = await original<typeof poses>();
  return { ...de, desfazer: vi.fn(de.desfazer) };
});
vi.mock('../src/fases/mar/carona', async original => {
  const de = await original<typeof carona>();
  return { ...de, agarrarBarbatana: vi.fn(de.agarrarBarbatana) };
});

afterEach(() => void vi.restoreAllMocks());

const PASSO = 1 / 60;

/** Joga desenhando um quadro por passo, como no navegador a 60 Hz, e conta cada quadro a `olhar`. */
async function filmar(
  semente: number,
  olhar: (quadro: { partida: Partida; camera: CameraJogo; cortou: boolean; repetir(): void }) => void,
  mandar?: (partida: Partida) => Partial<Comandos>,
) {
  let camera!: CameraJogo;
  let cortou = false;
  const { mirar, cortar } = CameraJogo.prototype;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    camera = this;
    this.intensidade = 0;
    mirar.apply(this, a);
  });
  vi.spyOn(CameraJogo.prototype, 'cortar').mockImplementation(function (this: CameraJogo) {
    cortou = true;
    cortar.call(this);
  });
  let desenhar: Partida['fase']['desenhar'] | undefined;
  return correr('mar', semente, (_, partida) => {
    const { fase } = partida;
    if (!desenhar) {
      desenhar = fase.desenhar.bind(fase);
      // O robô desenha de seis em seis passos: aqui quem desenha é o teste.
      fase.desenhar = () => undefined;
    }
    desenhar(1, PASSO);
    const foi = cortou;
    olhar({ partida, camera, cortou, repetir: () => desenhar!(1, 0) });
    // Só o corte que este quadro mostrou; o que ele pediu ao desenhar vale também.
    if (foi) cortou = false;
    return mandar ? mandar(partida) : fase.piloto();
  });
}

const moradoresDe = ({ cena }: Partida): Object3D[] => {
  let achado: Object3D | undefined;
  cena.traverse(o => void (o instanceof Moradores && (achado = o)));
  return achado!.children;
};

describe('cortes de câmera no mar', () => {
  it.each([7, 11])('no quadro do corte já está em cena quem aparece no seguinte, e ninguém tampa o jogador, na semente %i', async semente => {
    let cortes = 0;
    const [quem, ate, dele] = [new Vector3(), new Vector3(), new Vector3()];
    await filmar(semente, ({ partida, camera, cortou, repetir }) => {
      const z = partida.personagem.raiz.position.z;
      if (!cortou || z > FIM + 6) return;
      cortes++;
      const vistos = moradoresDe(partida).map(o => o.visible);
      const lente = camera.three.position.clone();
      // A linha vai da lente ao quadril, que é onde o corpo gira.
      quem.set(0, 0.97, 0).applyQuaternion(partida.personagem.raiz.quaternion).add(partida.personagem.raiz.position);
      ate.copy(quem).sub(lente);
      const comprimento = ate.length();
      ate.divideScalar(comprimento);
      for (const o of moradoresDe(partida)) {
        // Os que andam no fundo não se desviam.
        if (!o.visible || Math.abs(o.rotation.x) + Math.abs(o.rotation.z) < 1e-6) continue;
        dele.copy(o.position).sub(lente);
        const ao = dele.dot(ate);
        if (ao < 0.2 || ao > comprimento) continue;
        expect(dele.addScaledVector(ate, -ao).length(), `z ${z.toFixed(1)}`).toBeGreaterThan(1);
      }
      repetir();
      expect(moradoresDe(partida).map(o => o.visible), `z ${z.toFixed(1)}`).toEqual(vistos);
    });
    expect(cortes).toBeGreaterThanOrEqual(5);
  });

  it('no surfe a câmera troca de plano e nunca entra na água, nem com ele no alto da parede', async () => {
    let onda: Onda | undefined;
    const cortes: number[] = [];
    let quadro = 0;
    await filmar(3, ({ partida, camera, cortou }) => {
      if (partida.personagem.raiz.position.z < FIM + 60) return;
      partida.cena.traverse(o => void (o instanceof Onda && (onda = o)));
      quadro++;
      if (cortou) cortes.push(quadro / 60);
      const p = camera.three.position;
      expect(p.y - aguaEm(p.z - onda!.position.z, p.x)).toBeGreaterThan(0.3);
    }, ({ personagem, fase }) => (personagem.raiz.position.z < FIM + 60 ? fase.piloto() : { ...fase.piloto(), y: 1 }));
    // A saída da água e os cinco planos, sem dois cortes emendados.
    expect(cortes.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < cortes.length; i++) expect(cortes[i]! - cortes[i - 1]!).toBeGreaterThan(1.9);
  });
});

describe('carona no tubarão', () => {
  it.each([1, 3, 6, 8, 9, 15])('a câmera vê os dois de fora, sem entrar no tubarão nem dar tranco, na semente %i', async semente => {
    const mao = vi.mocked(carona.agarrarBarbatana);
    mao.mockClear();
    const [eixo, dele, antes, passo] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let [quadros, menor, tranco] = [0, Infinity, 0];
    await filmar(semente, ({ partida, camera }) => {
      const { cena, personagem } = partida;
      if (!mao.mock.calls.length || personagem.raiz.position.z > FIM + 60) return;
      const tubarao = cena.children[cena.children.indexOf(personagem.raiz) + 1]!;
      const p = camera.three.position;
      eixo.set(0, 0, 1).applyQuaternion(tubarao.quaternion);
      dele.copy(p).sub(tubarao.position);
      dele.addScaledVector(eixo, -Math.max(-2.6, Math.min(2.6, dele.dot(eixo))));
      menor = Math.min(menor, dele.length());
      // Quanto o passo da lente mudou de um quadro para o outro: andar depressa pode, dar salto não.
      const andou = p.clone().sub(antes);
      if (quadros > 1) tranco = Math.max(tranco, andou.distanceTo(passo));
      passo.copy(andou);
      antes.copy(p);
      quadros++;
    });
    expect(quadros).toBeGreaterThan(120);
    expect(menor).toBeGreaterThan(2);
    expect(tranco).toBeLessThan(0.15);
  });
});

it.each([1, 3, 6, 8])('na carona ele monta atrás da barbatana, do lado da câmera, e segura até o fim, na semente %i', async semente => {
  const mao = vi.mocked(carona.agarrarBarbatana);
  mao.mockClear();
  const [quadril, lente] = [new Vector3(), new Vector3()];
  let vistos = 0;
  await filmar(semente, ({ partida, camera }) => {
    const { calls } = mao.mock;
    if (!calls.length) return;
    const [, onde, giro, lado, tempo, quanto] = calls.at(-1)!;
    calls.length = 0;
    if (tempo < 0.5) return;
    vistos++;
    expect(quanto, `a mão solta aos ${tempo.toFixed(2)} s`).toBe(1);
    const volta = giro.clone().invert();
    const { raiz } = partida.personagem;
    quadril.set(0, 0.97, 0).applyQuaternion(raiz.quaternion).add(raiz.position).sub(onde).applyQuaternion(volta);
    lente.copy(camera.three.position).sub(onde).applyQuaternion(volta);
    expect(lado, 'montado do lado oposto ao da câmera').toBe(Math.sign(lente.x));
    const { x, y, z } = carona.GARUPA;
    expect(quadril.distanceTo(new Vector3(x * lado, y, z)), `o corpo sai do lombo aos ${tempo.toFixed(2)} s`).toBeLessThan(0.02);
    expect(raiz.quaternion.angleTo(giro)).toBeLessThan(0.01);
  });
  expect(vistos).toBeGreaterThan(90);
});

describe('comando e corpo no mar', () => {
  it('o lado que chega ao nado é o que o diretor de câmera traduziu', async () => {
    const lados = new Set<number>();
    vi.spyOn(Diretor.prototype, 'lateral').mockReturnValue(0.123);
    const passo = Nadador.prototype.passo;
    vi.spyOn(Nadador.prototype, 'passo').mockImplementation(function (this: Nadador, dt, c) {
      if (this.posicao.z < BAIA + 60) lados.add(c.x);
      passo.call(this, dt, c);
    });
    await correr('mar', 5, () => ({ x: 1, especial: true }));
    lados.delete(0);
    expect([...lados]).toEqual([0.123]);
  });

  it('toda arrancada solta bolhas, com a câmera perto como estiver', async () => {
    const jatos: number[] = [];
    let bolhas = 0;
    const { emitir } = Discos.prototype;
    vi.spyOn(Discos.prototype, 'emitir').mockImplementation(function (this: Discos, ...a) {
      bolhas++;
      emitir.apply(this, a);
    });
    const { passo } = Nadador.prototype;
    const vistos = new WeakSet<Nadador>();
    vi.spyOn(Nadador.prototype, 'passo').mockImplementation(function (this: Nadador, ...a) {
      if (!vistos.has(this)) {
        vistos.add(this);
        const arrancar = this.aoArrancar;
        this.aoArrancar = (...b) => {
          bolhas = 0;
          arrancar?.(...b);
          jatos.push(bolhas);
        };
      }
      passo.apply(this, a);
    });
    let n = 0;
    await filmar(3, () => undefined, ({ fase, personagem }) => ({ ...fase.piloto(), ...(n++ % 90 === 0 && personagem.raiz.position.z < 120 ? { pular: true } : {}) }));
    expect(jatos.length).toBeGreaterThan(8);
    expect(Math.min(...jatos)).toBeGreaterThan(7);
  });

  it('os braços da carona são devolvidos antes de cada quadro e depois dela', async () => {
    const [mao, solta] = [vi.mocked(carona.agarrarBarbatana), vi.mocked(poses.desfazer)];
    mao.mockClear();
    solta.mockClear();
    await correr('mar', 7);
    const maos = mao.mock.invocationCallOrder;
    const soltas = solta.mock.invocationCallOrder;
    expect(maos.length).toBeGreaterThan(20);
    // Uma vez por quadro, e `desfazer` entre um quadro e o outro.
    for (let i = 1; i < maos.length; i++) expect(soltas.some(x => x > maos[i - 1]! && x < maos[i]!)).toBe(true);
    // Depois da carona vem o surfe: ali também, e não só no fim da fase.
    expect(soltas.filter(x => x > maos.at(-1)!).length).toBeGreaterThan(20);
  });
});

describe('relógio no mar', () => {
  it('não acaba no meio da carona nem do salto final', async () => {
    for (const quando of [FIM + 60, 0]) {
      const placar = new Placar();
      let apertou = false;
      const { fim } = await correr('mar', 7, (_, { fase, personagem }) => {
        // `queda_livre` começa na carona e no salto: o instante em que o jogador já não pode mais falhar.
        if (!apertou && vi.mocked(carona.agarrarBarbatana).mock.calls.length > 0 && quando === 0) apertou = Boolean(placar.passo(placar.tempo - 0.5)) || true;
        if (!apertou && quando > 0 && personagem.raiz.position.y > 9 && personagem.raiz.position.z > quando) apertou = Boolean(placar.passo(placar.tempo - 0.5)) || true;
        // No surfe o relógio volta a correr: aqui só interessa a carona.
        if (quando === 0 && apertou && personagem.raiz.position.z > FIM + 60) placar.devolverTempo(PASSO);
        return fase.piloto();
      }, { placar });
      expect(apertou).toBe(true);
      expect(fim).toBe('concluir');
      expect(placar.tempo).toBeLessThan(TEMPO_INICIAL);
      vi.mocked(carona.agarrarBarbatana).mockClear();
    }
  });
});
