import { type Material, type Mesh, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { alturaDe, ateBater, BOCA, type Perigo, sortearDescida } from '../src/fases/centro/roteiro';
import type { Comandos } from '../src/motor/entrada';
import { PASSO } from '../src/motor/laco';
import { Placar } from '../src/motor/placar';
import { correr } from './robo';

const JUNTAS = ['cabeca', 'mao_E', 'mao_D', 'antebraco_E', 'antebraco_D', 'braco_E', 'braco_D', 'pe_E', 'pe_D', 'canela_E', 'canela_D'];
const fora = { x: 0, y: 0 };

/** Cola na próxima peça sem encostar o quadril nela. */
function raspar(perigos: readonly Perigo[], { x, y, z }: Vector3): Partial<Comandos> {
  const o = perigos.find(o => alturaDe(o, y) < y + 1);
  if (!o) return {};
  const alto = alturaDe(o, y);
  const k = Math.max(-1, Math.min(1, (0.8 - ateBater(o, x, alto, z, fora, alto)) * 1.5));
  return { x: -fora.x * k, y: fora.y * k };
}

it.each([['robô', 4], ['raspando', 1], ['raspando', 4], ['raspando', 5], ['raspando', 8], ['vaivém', 2], ['vaivém', 10]] as const)('%s, semente %i: nenhum membro entra numa peça sem que ela bata', async (modo, semente) => {
  const { perigos } = sortearDescida(semente);
  const placar = new Placar();
  const raio = new Raycaster();
  const [p, dir] = [new Vector3(), new Vector3()];
  const dentro: { passo: number; fundo: number; nota: string }[] = [];
  const batidas: number[] = [];
  await correr('centro', semente, (passo, { fase, cena, personagem }) => {
    fase.desenhar(1, PASSO);
    if (placar.vida < 1) {
      batidas.push(passo);
      placar.vida = 1;
    }
    const { x, y, z } = personagem.raiz.position;
    if (y <= BOCA + 7) return { pular: passo % 20 < 5 };
    cena.updateMatrixWorld(true);
    const ray = cena.getObjectByName('personagem_ray')!;
    perigos.forEach((o, i) => {
      const alto = alturaDe(o, y);
      const objeto = cena.getObjectByName(`perigo_${i}`)!;
      if (Math.abs(alto - y) > 4.5 || !objeto.visible) return;
      const malhas: Mesh[] = [];
      // Da brasa vale o miolo, sem o brilho e os pingos.
      (o.tipo === 'brasa' ? objeto.children[0]! : objeto).traverse(q => {
        if (!(q as Mesh).isMesh) return;
        ((q as Mesh).material as Material).side = 2;
        malhas.push(q as Mesh);
      });
      for (const nome of JUNTAS) {
        ray.getObjectByName(nome)!.getWorldPosition(p);
        ateBater(o, p.x, alto, p.z, fora, alto);
        raio.set(p, dir.set(fora.x, 0, fora.y));
        raio.far = 4;
        // De dentro para fora cruza a casca um número ímpar de vezes.
        const cruza = raio.intersectObjects(malhas, false);
        if (cruza.length % 2) dentro.push({ passo, fundo: cruza[0]!.distance, nota: `${nome} em ${o.tipo}, quadril em ${x.toFixed(1)} ${y.toFixed(0)} ${z.toFixed(1)}` });
      }
    });
    if (modo === 'robô') return fase.piloto();
    return modo === 'raspando' ? raspar(perigos, personagem.raiz.position) : { x: Math.floor(passo / 50) % 2 ? 1 : -1, y: Math.floor(passo / 37) % 2 ? 1 : -1 };
  }, { placar, quieto: semente % 2 === 0 });
  // Perto de uma batida a peça e o corpo se tocam mesmo.
  const livres = dentro.filter(a => a.fundo > 0.1 && !batidas.some(b => b - a.passo < 25 && a.passo - b < 80));
  expect(livres.map(a => `${a.fundo.toFixed(2)} m: ${a.nota}`)).toEqual([]);
}, 30_000);
