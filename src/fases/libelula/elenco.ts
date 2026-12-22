import type { Object3D, Quaternion, Vector3 } from 'three';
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
