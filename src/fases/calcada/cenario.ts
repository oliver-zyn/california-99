import { BoxGeometry, DirectionalLight, Group, Mesh, MeshPhongMaterial, PlaneGeometry, type Vector3 } from 'three';
import { FIM, type Mapa } from './mapa';

/** Tudo o que se vê na rua e não se mexe. */
export class Rua {
  readonly raiz = new Group();
  /** Luz sem sombra, vinda de trás da câmera: as costas do jogador se leem contra o sol. */
  readonly preenchimento = new DirectionalLight('#c8b8d8', 0.5 * Math.PI);

  async carregar(mapa: Mapa, _semente: number): Promise<void> {
    this.preenchimento.position.set(-0.3, 0.8, -1);
    const chao = new Mesh(new PlaneGeometry(60, FIM + 200).rotateX(-Math.PI / 2), new MeshPhongMaterial({ color: '#3a3438' }));
    chao.position.z = FIM / 2;
    chao.receiveShadow = true;
    this.raiz.add(chao);
    const m = new MeshPhongMaterial({ color: '#8a7a50' });
    for (const s of mapa.solidos) {
      const base = s.base ?? 0;
      const caixa = new Mesh(new BoxGeometry(s.hx * 2, s.topo - base, s.hz * 2), m);
      caixa.position.set(s.x, (s.topo + base) / 2, s.z);
      caixa.castShadow = true;
      this.raiz.add(caixa);
    }
  }

  carro(_sorte: number): Group | null {
    const g = new Group();
    const m = new Mesh(new BoxGeometry(1.86, 1.38, 4.5).translate(0, 0.7, 0), new MeshPhongMaterial({ color: '#a02020' }));
    g.add(m);
    return g;
  }

  solVisivel(_olho: Vector3): number {
    return 1;
  }

  desenhar(_olho: Vector3, _tempo: number, _dt: number): void {}
  liberar(): void {}
}
