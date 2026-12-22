import type { Object3D, Quaternion, Vector3 } from 'three';
import type { Personagem } from '../../motor/personagem';

/**
 * Giros por cima da animação. O mixer do three.js só reescreve o osso quando a pose muda: em pose
 * parada o giro do quadro anterior se somaria ao novo. Por isso cada osso volta ao lugar antes.
 */
export class Gestos {
  readonly #limpos = new Map<Object3D, Quaternion>();

  /** Antes de `personagem.atualizar`. */
  desfazer(): void {
    for (const [osso, giro] of this.#limpos) osso.quaternion.copy(giro);
    this.#limpos.clear();
  }

  girar(quem: Personagem, nome: string, eixo: Vector3, angulo: number): void {
    const osso = quem.osso(nome);
    if (!osso) return;
    if (!this.#limpos.has(osso)) this.#limpos.set(osso, osso.quaternion.clone());
    quem.girarOsso(nome, eixo, angulo);
  }
}
