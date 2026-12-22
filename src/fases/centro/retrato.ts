import type { Material, Mesh, MeshPhongMaterial } from 'three';
import type { Personagem } from '../../motor/personagem';

export interface Retrato {
  trocar(novo: boolean): void;
  /** Só um dos dois acabamentos está na cena: o outro precisa ser solto à parte. */
  soltar(): void;
}

/**
 * Acabamento do fim: a mesma pessoa com pele que espalha a luz, sombra quente e contorno. Troca só os
 * materiais desta cópia.
 */
export function retratar(p: Personagem): Retrato {
  const trocas: { malha: Mesh; antes: Material; depois: Material }[] = [];
  const novos = new Map<Material, Material>();
  p.raiz.traverse(o => {
    const malha = o as Mesh;
    if (!malha.isMesh || Array.isArray(malha.material)) return;
    const antes = malha.material as MeshPhongMaterial;
    let depois = novos.get(antes);
    if (!depois) {
      const m = antes.clone();
      m.userData = {};
      if (m.specular) m.specular.multiplyScalar(0.3);
      m.customProgramCacheKey = () => 'retrato';
      m.onBeforeCompile = c => {
        c.fragmentShader = c.fragmentShader.replace(
          '#include <opaque_fragment>',
          `vec3 paraOlho = normalize(vViewPosition);
          float beira = pow(1.0 - clamp(dot(normal, paraOlho), 0.0, 1.0), 3.0);
          float claro = dot(outgoingLight, vec3(0.3, 0.59, 0.11));
          // Na passagem da luz para a sombra a pele fica avermelhada; no claro, a cor assenta.
          vec3 passagem = diffuseColor.rgb * vec3(0.5, 0.13, 0.05) * smoothstep(0.02, 0.18, claro) * smoothstep(0.55, 0.2, claro);
          vec3 cor = outgoingLight + passagem * 0.3;
          cor = cor * (1.0 + cor * 0.28) / (1.0 + cor * 0.42) * 1.16;
          cor += vec3(1.0, 0.42, 0.14) * beira * 0.22 * (0.4 + 0.6 * smoothstep(0.3, -0.6, normal.y));
          outgoingLight = cor;
          #include <opaque_fragment>`,
        );
      };
      depois = m;
      novos.set(antes, m);
    }
    trocas.push({ malha, antes, depois });
  });
  return {
    trocar(novo) {
      for (const { malha, antes, depois } of trocas) malha.material = novo ? depois : antes;
    },
    soltar() {
      for (const [antes, depois] of novos) {
        depois.dispose();
        if (!antes.userData['compartilhado']) antes.dispose();
      }
    },
  };
}
