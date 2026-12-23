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

  it('as pedras do arco da grade são coladas: nenhum lado de pedra fica solto diante da parede', () => {
    const arco = pecaDoGlb(KIT, 'arco_da_grade').children.find(m => m.name.endsWith('pedra')) as Mesh;
    const p = arco.geometry.attributes['position']!;
    const i = arco.geometry.index!;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    const soltos: string[] = [];
    for (let k = 0; k < i.count; k += 3) {
      [a, b, c].forEach((v, n) => v.fromBufferAttribute(p, i.getX(k + n)));
      const meio = a.clone().add(b).add(c).divideScalar(3);
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      // Fora da parede (0,6 m), só valem a frente das pedras e o contorno, de dentro e de fora do vão.
      if (Math.max(...[a, b, c].map(v => Math.abs(v.x))) < 0.62 || Math.abs(normal.x) > 0.5) continue;
      // A pedra do topo fecha o arco e aparece inteira.
      if (meio.y > 5.2 && Math.abs(meio.z) < 0.45) continue;
      const paraOVao = new Vector3(0, Math.max(2.4, Math.min(meio.y, 2.9)) - meio.y, -meio.z);
      if (meio.y < 2.9) paraOVao.y = 0;
      if (Math.abs(normal.dot(paraOVao.normalize())) < 0.7) soltos.push(`y ${meio.y.toFixed(2)} z ${meio.z.toFixed(2)}`);
    }
    expect(soltos).toEqual([]);
  });

  it('pelo tijolo do arco do ateliê não se vê a noite', () => {
    const arco = pecaDoGlb(KIT, 'arco_do_atelie');
    arco.updateMatrixWorld(true);
    const raio = new Raycaster();
    const furos: string[] = [];
    for (let x = -2.95; x <= 2.95; x += 0.05) {
      for (let y = 4.5; y < 9; y += 0.05) {
        if (Math.hypot(x, y - 4.4) < 2.2) continue;
        raio.set(new Vector3(x, y, -5), new Vector3(0, 0, 1));
        if (!raio.intersectObject(arco).length) furos.push(`x ${x.toFixed(2)} y ${y.toFixed(2)}`);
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
