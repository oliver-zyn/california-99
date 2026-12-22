import { TAU } from '../../motor/contas';
import { ALTURA, LARGURA, Radar } from '../../motor/painel/instrumentos';

/** Radar da mata que também mostra os trilhos, como no clipe. */
export class RadarDaMata extends Radar {
  /** Pontos do trilho em metros: direita e frente de quem está no centro. Cada lista é uma linha. */
  trilhos: readonly (readonly [number, number])[][] = [];

  override desenhar(g: CanvasRenderingContext2D, dt: number): void {
    super.desenhar(g, dt);
    if (!this.trilhos.length) return;
    const cx = LARGURA / 2;
    const cy = ALTURA - 150;
    const raio = 108;
    const escala = raio / this.alcance;
    g.save();
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.clip();
    g.strokeStyle = '#e8ecd2';
    g.lineWidth = 2;
    for (const linha of this.trilhos) {
      g.beginPath();
      linha.forEach(([x, z], i) => (i ? g.lineTo(cx + x * escala, cy - z * escala) : g.moveTo(cx + x * escala, cy - z * escala)));
      g.stroke();
    }
    g.restore();
  }
}
