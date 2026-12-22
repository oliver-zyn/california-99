import { TAU } from '../../motor/contas';
import { ALTURA, LARGURA, Radar } from '../../motor/painel/instrumentos';

/** Radar com as paredes em volta, como no painel do clipe. */
export class RadarDaRua extends Radar {
  /** Traços em metros a partir de quem está no centro: direita e frente das duas pontas. */
  paredes: readonly (readonly [number, number, number, number])[] = [];

  override desenhar(g: CanvasRenderingContext2D, dt: number): void {
    super.desenhar(g, dt);
    const [cx, cy, raio] = [LARGURA / 2, ALTURA - 150, 107];
    const k = raio / this.alcance;
    g.save();
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.clip();
    g.strokeStyle = '#f1f4fb';
    g.lineWidth = 2.4;
    g.beginPath();
    for (const [x1, z1, x2, z2] of this.paredes) {
      g.moveTo(cx + x1 * k, cy - z1 * k);
      g.lineTo(cx + x2 * k, cy - z2 * k);
    }
    g.stroke();
    g.restore();
  }
}
