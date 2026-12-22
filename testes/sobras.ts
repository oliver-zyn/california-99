import { type Material, type Mesh, type Object3D, Texture } from 'three';
import { expect } from 'vitest';
import { descartar } from '../src/motor/descarte';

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

/** Solta a cena e diz o que continuou na placa de vídeo. */
export function sobras(raiz: Object3D): string[] {
  const vivos = new Set<object>(recursos(raiz));
  for (const r of recursos(raiz)) r.addEventListener('dispose', () => vivos.delete(r));
  expect(vivos.size).toBeGreaterThan(0);
  descartar(raiz);
  return [...vivos].map(v => v.constructor.name);
}
