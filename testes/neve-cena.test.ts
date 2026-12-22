import { Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PENHASCO, Relevo } from '../src/fases/neve/relevo';
import { Rastro } from '../src/fases/neve/vale';
import { correr } from './robo';

describe('cena da neve', () => {
  it('tem morro até longe dos dois lados: a borda da malha nunca aparece', async () => {
    const relevo = new Relevo(3);
    const vazios: string[] = [];
    await correr('neve', 3, (passo, { cena, fase }) => {
      if (!passo) {
        cena.updateMatrixWorld(true);
        const chao: Mesh[] = [];
        cena.traverse(o => {
          if (o instanceof Mesh && o.geometry.attributes['rocha']) chao.push(o);
        });
        for (const z of [60, 400, 800, PENHASCO - 40, PENHASCO + 150]) {
          for (const u of [-300, -170, 170, 300]) {
            const raio = new Raycaster(new Vector3(relevo.centroLivre(z) + u, 3000, z), new Vector3(0, -1, 0));
            if (!raio.intersectObjects(chao, false).length) vazios.push(`u ${u}, z ${z}`);
          }
        }
      }
      return fase.piloto();
    });
    expect(vazios).toEqual([]);
  });

  it('o sulco não risca o ar entre a decolagem e o pouso', () => {
    const rastro = new Rastro();
    const marcar = (z: number) => rastro.marcar(new Vector3(0, 0, z), 0, 0.15, 1, () => 0);
    for (let z = 0; z <= 10; z++) marcar(z);
    for (let z = 45; z <= 55; z++) marcar(z);
    const p = rastro.geometry.attributes['position']!;
    const cor = rastro.geometry.attributes['color']!;
    const pares = Array.from({ length: p.count / 2 }, (_, i) => ({ z: p.getZ(i * 2), forca: cor.getW(i * 2) }));
    expect(pares.filter(q => q.forca > 0).length).toBeGreaterThan(12);
    pares.forEach((a, i) => {
      const b = pares[(i + 1) % pares.length]!;
      if (a.forca > 0 && b.forca > 0) expect(Math.abs(a.z - b.z)).toBeLessThan(2);
    });
  });
});
