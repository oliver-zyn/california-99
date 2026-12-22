import { limitar } from '../../motor/contas';
import type { Comandos } from '../../motor/entrada';
import { CORRER, type Corredor } from './corredor';
import { LADO_DIREITO, LADO_ESQUERDO } from './mapa';
import type { Multidao } from './multidao';
import type { Mundo } from './mundo';
import type { Cruzamentos } from './transito';

/** Joga sozinho para o teste do robô: olha para a frente, escolhe a faixa mais livre e pula o que fecha tudo. */
export class Piloto {
  #x = 0;
  #pisca = false;
  #segurar = 0;

  constructor(
    private readonly mundo: Mundo,
    private readonly gente: Multidao,
    private readonly transito: Cruzamentos,
  ) {}

  comandos(j: Corredor): Partial<Comandos> {
    this.#pisca = !this.#pisca;
    if (j.estado === 'preso') return { pular: this.#pisca };
    const { x, z, y } = j.posicao;
    if (j.noAr) {
      // Quem se soltou de um agente com um pulinho, parado, não cai na frente do carro que esperava passar.
      const espera = j.rapidez < 3 && this.transito.chegada(x, z) > 1.2 && this.transito.chegada(x, z + 1.2) < 1.2;
      return { x: limitar((x - this.#x) * 1.5, -1, 1), y: espera ? 0 : 1, pular: this.#segurar-- > 0 };
    }

    // Espera na beira da rua se um carro vai cruzar junto.
    for (const f of [1.2, 2.2, 3.2]) {
      const chega = this.transito.chegada(x, z + f);
      const passo = f / CORRER;
      if (chega < passo + 0.75) {
        const dentro = this.transito.chegada(x, z) < 1.2;
        if (!dentro) return { y: j.rapidez > 1 ? -0.5 : 0 };
      }
    }

    let [melhor, menor] = [x, Infinity];
    for (let faixa = LADO_DIREITO + 0.3; faixa <= LADO_ESQUERDO - 0.2; faixa += 0.3) {
      let custo = Math.abs(faixa - x) * 0.35 + Math.abs(faixa) * 0.05;
      for (let d = 0.6; d <= 9; d += 0.6) {
        const aqui = x + (faixa - x) * Math.min(1, d / 2.4);
        if (!this.mundo.livre(aqui, z + d, 0.45)) custo += 30 / (d + 1);
      }
      for (const p of this.gente.ativas) {
        if (p.fora) continue;
        const dz = p.posicao.z - z;
        if (dz < -0.5 || dz > 13) continue;
        const t = Math.max(0, dz / Math.max(1, CORRER - p.velocidade.z));
        const lado = Math.abs(p.posicao.x + p.velocidade.x * t - faixa);
        const folga = p.raio + (p.deAgente ? 1.25 : 0.6);
        if (lado < folga) custo += ((p.deAgente ? 34 : 15) * (1.2 - lado / folga)) / (dz * 0.35 + 1);
      }
      if (custo < menor) [melhor, menor] = [faixa, custo];
    }
    this.#x = melhor;

    // Baixo e no caminho: pula.
    const alcance = 1.1 + j.rapidez * 0.16;
    const barra = (!this.mundo.livre(x, z + alcance, 0.3) || !this.mundo.livre(x, z + 0.55, 0.3)) && y < 1;
    const agente = this.gente.ativas.some(p => !p.fora && Math.abs(p.posicao.x - x) < 1.3 && p.raio < 0.8 && p.deAgente && p.posicao.z - z > 1 && p.posicao.z - z < 2.9);
    const fila = this.gente.ativas.some(p => p.papel === 'fila' && Math.abs(p.posicao.x - x) < 1 && p.posicao.z - z > 0.8 && p.posicao.z - z < 2.6);
    if ((barra || agente || fila) && (j.rapidez > 2.5 || (barra && j.rapidez < 0.8))) {
      this.#segurar = 40;
      return { x: 0, y: 1, pular: true };
    }
    return { x: limitar((x - melhor) * 1.8, -1, 1), y: 1, pular: false, acao: this.gente.ativas.some(p => p.deAgente && !p.fora && Math.hypot(p.posicao.x - x, p.posicao.z - z) < 1.7) };
  }
}
