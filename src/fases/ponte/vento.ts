import { DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type Vector3 } from 'three';
import { limitar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';

const QUANTOS = 46;

/** Riscos de ar que atravessam o cabo: mostram de que lado vem a rajada antes de ela pegar. */
export class Riscos extends InstancedMesh<PlaneGeometry, MeshBasicMaterial> {
  readonly #pontos: { x: number; y: number; z: number; v: number; l: number }[] = [];
  readonly #m = new Matrix4();

  constructor() {
    super(new PlaneGeometry(1, 0.022), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: 2 }), QUANTOS);
    const s = new Sorteio(17);
    for (let i = 0; i < QUANTOS; i++) {
      this.#pontos.push({ x: s.entre(-9, 9), y: s.entre(-1.6, 3.6), z: s.entre(-2, 15), v: s.entre(15, 26), l: s.entre(1.2, 3.4) });
    }
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.frustumCulled = false;
    this.visible = false;
  }

  /** `lado` 1 sopra para a direita da tela (-X). */
  atualizar(centro: Vector3, forca: number, lado: number, dt: number): void {
    this.visible = forca > 0.01;
    if (!this.visible) return;
    this.material.opacity = limitar(forca, 0, 1) * 0.6;
    this.#pontos.forEach((p, i) => {
      p.x -= lado * p.v * dt;
      if (Math.abs(p.x) > 9) p.x = Math.sign(lado) * 9;
      this.#m.makeScale(p.l, 1, 1).setPosition(centro.x + p.x, centro.y + p.y, centro.z + p.z);
      this.setMatrixAt(i, this.#m);
    });
    this.instanceMatrix.needsUpdate = true;
  }
}
