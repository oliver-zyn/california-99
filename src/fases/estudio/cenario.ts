import { BoxGeometry, Group, Mesh, MeshPhongMaterial, type Object3D } from 'three';
import { type IdSala, type Mapa, SALAS } from './mapa';
import { ALTO_DO_LASER, type Mecanismos } from './mecanismos';

/** Tudo o que se vê no estúdio, fora a gente. */
export class Estudio {
  readonly raiz = new Group();
  readonly #salas = new Map<IdSala, Group>();
  #moveis: Object3D[] = [];

  async carregar(mapa: Mapa): Promise<void> {
    for (const id of Object.keys(SALAS) as IdSala[]) {
      const g = new Group();
      this.#salas.set(id, g);
      this.raiz.add(g);
    }
    const m = new MeshPhongMaterial({ color: '#8a7a60' });
    for (const s of mapa.solidos) {
      const base = s.base ?? 0;
      const caixa = new Mesh(new BoxGeometry(s.hx * 2, s.topo - base, s.hz * 2), m);
      caixa.position.set(s.x, (s.topo + base) / 2, s.z);
      this.raiz.add(caixa);
    }
  }

  mostrar(_sala: IdSala): void {}

  desenhar(_m: Mecanismos, _alfa: number, _tempo: number, _dt: number): void {
    void ALTO_DO_LASER;
    void this.#moveis;
  }

  liberar(): void {}
}
