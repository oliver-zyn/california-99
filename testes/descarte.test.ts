import { BoxGeometry, DataTexture, type Material, Mesh, MeshBasicMaterial, type Object3D, Scene, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { descartar } from '../src/motor/descarte';
import { FASES } from '../src/motor/fases';
import { correr } from './robo';

/** Tudo o que a placa de vídeo guarda desta cena, inclusive o que só o programa de cor conhece. */
function recursos(raiz: Object3D) {
  const achados = new Set<{ userData?: Record<string, unknown>; addEventListener(tipo: 'dispose', f: () => void): void }>();
  raiz.traverse(o => {
    const { geometry, material } = o as Mesh;
    if (geometry) achados.add(geometry);
    for (const m of [material].flat().filter(Boolean) as Material[]) {
      achados.add(m);
      const programa = { uniforms: { ...(m as { uniforms?: object }).uniforms }, vertexShader: '', fragmentShader: '' };
      m.onBeforeCompile(programa as never, undefined as never);
      const valores = Object.values(programa.uniforms as Record<string, { value: unknown }>).map(u => u.value);
      for (const v of [...Object.values(m), ...valores]) if (v instanceof Texture) achados.add(v);
    }
  });
  return [...achados].filter(r => !r.userData?.['compartilhado']);
}

function sobras(raiz: Object3D): string[] {
  const vivos = new Set<object>(recursos(raiz));
  for (const r of recursos(raiz)) r.addEventListener('dispose', () => vivos.delete(r));
  expect(vivos.size).toBeGreaterThan(0);
  descartar(raiz);
  return [...vivos].map(v => v.constructor.name);
}

describe('descarte', () => {
  it('solta geometria, material e textura, e poupa o que é compartilhado', () => {
    const cena = new Scene();
    const comum = new DataTexture(new Uint8Array(4), 1, 1);
    comum.userData = { compartilhado: true };
    let soltou = false;
    comum.addEventListener('dispose', () => (soltou = true));
    cena.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new DataTexture(new Uint8Array(4), 1, 1) })));
    cena.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: comum })));
    expect(sobras(cena)).toEqual([]);
    expect(soltou).toBe(false);
    expect(cena.children).toHaveLength(0);
  });

  it.each(FASES.map(f => f.id))('não deixa nada da fase %s na placa de vídeo', async id => {
    let cena = new Scene();
    await correr(id, 1, (_, partida) => {
      cena = partida.cena;
      return partida.fase.piloto();
    });
    expect(sobras(cena)).toEqual([]);
  });
});
