import { type Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { pecaDoGlb } from './glb';

const KIT = 'public/modelos/estudio/kit.glb';

describe('peças do estúdio', () => {
  it.each(['galpao_0', 'galpao_1', 'galpao_2', 'galpao_porta'])('no %s não se vê o céu entre a parede e o telhado', nome => {
    const galpao = pecaDoGlb(KIT, nome);
    galpao.updateMatrixWorld(true);
    const raio = new Raycaster();
    const furos: string[] = [];
    for (const lado of [-1, 1]) {
      for (const x of [-7, -4, -1]) {
        for (let y = 0.3; y < 9.2; y += 0.04) {
          raio.set(new Vector3(x, y, lado * 14), new Vector3(0, 0, -lado));
          const perto = raio.intersectObject(galpao)[0];
          // A primeira coisa que a vista encontra é a parede ou a cobertura deste lado, não a do outro.
          if (!perto || perto.point.z * lado < 8) furos.push(`x ${x} y ${y.toFixed(2)}`);
        }
      }
    }
    expect(furos).toEqual([]);
  });

  it('os cabos no chão fazem curva, sem trecho reto que apareça', () => {
    const cabos = pecaDoGlb(KIT, 'cabos').children.find(m => m.name === 'cabos_liso') as Mesh;
    const p = cabos.geometry.attributes['position']!;
    const i = cabos.geometry.index!;
    const [a, b] = [new Vector3(), new Vector3()];
    let maior = 0;
    for (let k = 0; k < i.count; k++) {
      const outro = k % 3 === 2 ? k - 2 : k + 1;
      maior = Math.max(maior, a.fromBufferAttribute(p, i.getX(k)).distanceTo(b.fromBufferAttribute(p, i.getX(outro))));
    }
    expect(maior).toBeLessThan(0.15);
  });
});
