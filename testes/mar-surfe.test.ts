import { Raycaster, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { FIM } from '../src/fases/mar/fundo';
import { Onda } from '../src/fases/mar/onda';
import { CameraJogo } from '../src/motor/camera';
import { correr } from './robo';

afterEach(() => void vi.restoreAllMocks());

/** Lábio do tubarão no modelo, do lado de quem o x aponta. */
const BOCA = new Vector3(0.44, -0.05, 1.75);

it.each([
  ['parado', 0],
  ['subindo a parede', 1],
  ['descendo', -1],
])('no surfe a onda nunca cobre os pés dele nem a boca do tubarão: %s', async (_, y) => {
  let camera!: CameraJogo;
  const { mirar } = CameraJogo.prototype;
  vi.spyOn(CameraJogo.prototype, 'mirar').mockImplementation(function (this: CameraJogo, ...a) {
    camera = this;
    mirar.apply(this, a);
  });
  let onda: Onda | undefined;
  let quadro = 0;
  const conta = { olhados: 0, pe: 0, boca: 0 };
  const raio = new Raycaster();
  const [ponto, outro] = [new Vector3(), new Vector3()];
  await correr('mar', 3, (_s, { fase, cena, personagem }) => {
    const z = personagem.raiz.position.z;
    if (z < FIM + 60) return fase.piloto();
    // O primeiro segundo é ele saindo de dentro da água.
    if (++quadro > 80 && quadro < 900 && quadro % 12 === 0) {
      cena.traverse(o => void (o instanceof Onda && (onda = o)));
      onda!.updateWorldMatrix(true, false);
      const olho = camera.three.position;
      const coberto = (p: Vector3): boolean => {
        const longe = p.distanceTo(olho);
        raio.set(olho, outro.copy(p).sub(olho).normalize());
        raio.far = longe - 0.05;
        return raio.intersectObject(onda!, false).length > 0;
      };
      conta.olhados++;
      for (const lado of ['E', 'D']) if (coberto(personagem.posicaoDoOsso(`pe_${lado}`, ponto))) conta.pe++;
      const tubarao = cena.children[cena.children.indexOf(personagem.raiz) + 1]!;
      const [a, b] = [1, -1].map(s => tubarao.localToWorld(ponto.set(BOCA.x * s, BOCA.y, BOCA.z)).clone());
      if (coberto(a!.distanceTo(olho) < b!.distanceTo(olho) ? a! : b!)) conta.boca++;
    }
    return { ...fase.piloto(), y };
  });
  expect(conta.olhados).toBeGreaterThan(40);
  expect(conta.pe).toBe(0);
  expect(conta.boca).toBeLessThan(conta.olhados * 0.1);
}, 60_000);
