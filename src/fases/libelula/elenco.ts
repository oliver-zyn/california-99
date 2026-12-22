import type { IUniform, Material, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { carregarModelo, copiarModelo, existeModelo } from '../../motor/modelos';
import { Personagem } from '../../motor/personagem';
import type { IdPersonagem } from '../../motor/tipos';

/** Quem mais aparece na fase. No robô, que roda sem navegador, vem o boneco simples. */
export async function chamar(id: IdPersonagem): Promise<Personagem> {
  const [corpo, gestos] = [`personagens/${id}.glb`, 'personagens/animacoes.glb'];
  if (typeof document === 'undefined' || !existeModelo(corpo) || !existeModelo(gestos)) return new Personagem(id);
  const [modelo, { animacoes }] = await Promise.all([carregarModelo(corpo), carregarModelo(gestos)]);
  const p = new Personagem(id, { objeto: copiarModelo(modelo), animacoes });
  p.raiz.traverse(o => (o.frustumCulled = false));
  return p;
}

/**
 * Dá a quem está em cena uma cópia dos materiais que escurece com `claro` (1 normal, 0 silhueta).
 * Os originais são de todos os lugares em que o personagem aparece, inclusive o cubo do painel: devolve quem os repõe.
 */
export function escurecer(quem: Personagem, claro: IUniform<number>): () => void {
  const copias = new Map<Material, Material>();
  const copiar = (m: Material): Material => {
    let c = copias.get(m);
    if (!c) {
      c = m.clone();
      // Sem isto a cópia ficaria na placa depois da fase.
      delete c.userData['compartilhado'];
      c.onBeforeCompile = p => sombrear(p, claro);
      c.customProgramCacheKey = () => 'libelula-gente';
      copias.set(m, c);
    }
    return c;
  };
  const antes: { malha: Mesh; material: Material | Material[] }[] = [];
  quem.raiz.traverse(o => {
    const malha = o as Mesh;
    if (!malha.isMesh) return;
    antes.push({ malha, material: malha.material });
    malha.material = Array.isArray(malha.material) ? malha.material.map(copiar) : copiar(malha.material);
  });
  return () => {
    for (const { malha, material } of antes) malha.material = material;
    for (const c of copias.values()) c.dispose();
  };
}

export function sombrear(p: { uniforms: Record<string, IUniform>; fragmentShader: string }, claro: IUniform<number>): void {
  p.uniforms['claroDoGrupo'] = claro;
  p.fragmentShader = p.fragmentShader
    .replace('void main() {', 'uniform float claroDoGrupo;\nvoid main() {')
    .replace('#include <opaque_fragment>', 'outgoingLight *= claroDoGrupo;\n#include <opaque_fragment>');
}

/**
 * Giros por cima da animação. O mixer do three só reescreve o osso quando a pose muda: em pose parada,
 * o giro do quadro anterior ficaria lá e se somaria ao novo. Por isso cada osso volta ao lugar antes.
 */
export class Gestos {
  readonly #limpos = new Map<Object3D, Quaternion>();

  /** Antes de `atualizar` de quem for girado. */
  desfazer(): void {
    for (const [osso, q] of this.#limpos) osso.quaternion.copy(q);
    this.#limpos.clear();
  }

  girar(quem: Personagem, nome: string, eixo: Vector3, angulo: number): void {
    const osso = quem.osso(nome);
    if (!osso) return;
    if (!this.#limpos.has(osso)) this.#limpos.set(osso, osso.quaternion.clone());
    quem.girarOsso(nome, eixo, angulo);
  }
}
