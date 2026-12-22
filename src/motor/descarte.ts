import { InstancedMesh, type Material, type Mesh, type Object3D, SkinnedMesh, Texture } from 'three';

/**
 * Libera da placa de vídeo tudo o que está embaixo de `raiz`, menos o que é compartilhado.
 * Textura que só o `onBeforeCompile` conhece vai também em `material.userData.texturas`.
 */
export function descartar(raiz: Object3D): void {
  const vistos = new Set<object>();
  const soltar = (coisa: { dispose(): void; userData?: Record<string, unknown> } | null | undefined) => {
    if (!coisa || vistos.has(coisa) || coisa.userData?.['compartilhado']) return;
    vistos.add(coisa);
    coisa.dispose();
  };
  const texturas = (material: Material) => {
    const valores: unknown[] = [...Object.values(material), ...((material.userData['texturas'] as unknown[]) ?? [])];
    const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms;
    if (uniforms) valores.push(...Object.values(uniforms).map(u => u.value));
    for (const v of valores) if (v instanceof Texture) soltar(v);
  };
  raiz.traverse(o => {
    const malha = o as Mesh;
    soltar(malha.geometry);
    for (const material of [malha.material, malha.customDepthMaterial].flat()) {
      if (!material || material.userData['compartilhado']) continue;
      texturas(material);
      soltar(material);
    }
    if (o instanceof InstancedMesh) o.dispose();
    if (o instanceof SkinnedMesh) soltar(o.skeleton);
    const sombra = (o as { shadow?: { dispose?(): void } }).shadow;
    sombra?.dispose?.();
  });
  raiz.clear();
}
