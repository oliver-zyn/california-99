import type { Material, Mesh, Object3D } from 'three';
import { carregarModelo, copiarModelo, existeModelo, type Modelo } from '../../motor/modelos';

/** O robô de teste roda no Node, que não lê os GLB: lá a fase usa formas simples no lugar. */
const TEM_ARQUIVOS = typeof document !== 'undefined';

export async function buscarModelo(nome: string): Promise<Modelo | null> {
  const caminho = `mar/${nome}.glb`;
  return TEM_ARQUIVOS && existeModelo(caminho) ? carregarModelo(caminho) : null;
}

/** Cópia do modelo com materiais desta fase, tratados por `tratar`. As cópias dividem os materiais. */
export function duplicar(modelo: Modelo, tratar: (m: Material) => Material, feitos = new Map<Material, Material>()): Object3D {
  const copia = copiarModelo(modelo);
  proprio(copia, tratar, feitos);
  return copia;
}

/**
 * Troca os materiais compartilhados do motor por cópias só desta fase: mudar o programa de cor do
 * original estragaria o personagem nas outras.
 */
export function proprio(raiz: Object3D, tratar: (m: Material) => Material, feitos = new Map<Material, Material>()): void {
  raiz.traverse(o => {
    const malha = o as Mesh;
    if (!malha.isMesh) return;
    const trocar = (m: Material) => {
      let novo = feitos.get(m);
      if (!novo) {
        novo = m.clone();
        novo.userData = {};
        feitos.set(m, tratar(novo));
      }
      return feitos.get(m)!;
    };
    malha.material = Array.isArray(malha.material) ? malha.material.map(trocar) : trocar(malha.material);
  });
}
