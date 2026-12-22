import { TAU } from '../../motor/contas';
import { LARGURA, Radar } from '../../motor/painel/instrumentos';

/** Radar com o quadriculado do chão, que gira com quem olha. */
export class RadarDoCampo extends Radar {
  /** Metros andados, para o quadriculado correr. */
  x = 0;
  z = 0;

  override desenhar(g: CanvasRenderingContext2D, dt: number): void {
    super.desenhar(g, dt);
    const cx = LARGURA / 2;
    const cy = 262;
    const raio = 106;
    const passo = raio / 3.2;
    const metros = this.alcance / 3.2;
    const giro = (-this.rumo * Math.PI) / 180;
    g.save();
    g.beginPath();
    g.arc(cx, cy, raio, 0, TAU);
    g.clip();
    g.translate(cx, cy);
    g.rotate(giro);
    g.strokeStyle = 'rgba(241,244,251,.8)';
    g.lineWidth = 1.6;
    g.beginPath();
    const resto = (v: number) => (((v / metros) % 1) + 1) % 1;
    const [dx, dy] = [resto(this.x) * passo, resto(this.z) * passo];
    for (let i = -5; i <= 5; i++) {
      g.moveTo(i * passo + dx, -raio * 1.5);
      g.lineTo(i * passo + dx, raio * 1.5);
      g.moveTo(-raio * 1.5, i * passo + dy);
      g.lineTo(raio * 1.5, i * passo + dy);
    }
    g.stroke();
    g.restore();
  }
}
