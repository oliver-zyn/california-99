import type { Vector3 } from 'three';
import { limitar } from '../../motor/contas';
import { Discos } from '../../motor/efeitos/particulas';
import type { Sorteio } from '../../motor/sorteio';

/** Neve que a prancha levanta: leque de pontos finos com brilho, e umas poucas nuvens largas e difusas. */
export class Borrifo extends Discos {
  constructor(private readonly sorteio: Sorteio) {
    super(3200);
    this.gravidade = -8;
    this.arrasto = 1.6;
    this.material.vertexShader = /* glsl */ `
      attribute vec2 dados;
      uniform float alturaDaTela;
      varying float vAlfa;
      varying float vNuvem;
      void main() {
        vec4 visao = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * visao;
        // A profundidade é a da frente do disco: ele não é cortado em linha reta onde encosta na neve.
        vec4 perto = projectionMatrix * vec4(visao.xy, min(visao.z + dados.x * 0.8 + 0.06, -0.11), 1.0);
        gl_Position.z = perto.z / perto.w * gl_Position.w;
        float p = dados.x * projectionMatrix[1][1] * alturaDaTela * 0.5 / max(0.05, -visao.z);
        vNuvem = smoothstep(0.12, 0.3, dados.x);
        vAlfa = dados.y * smoothstep(0.35, 1.3, -visao.z) * min(1.0, p * 0.8);
        gl_PointSize = dados.y <= 0.0 ? 0.0 : clamp(p, 1.0, 260.0);
      }`;
    this.material.fragmentShader = /* glsl */ `
      uniform vec3 cor;
      varying float vAlfa;
      varying float vNuvem;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float ponto = 1.0 - smoothstep(0.25, 1.0, r);
        float nuvem = exp(-r * r * 3.4) - 0.033;
        float a = mix(ponto, nuvem, vNuvem) * vAlfa;
        if (a < 0.004) discard;
        gl_FragColor = vec4(cor, a);
      }`;
  }

  /**
   * Leque que sai da quina. `fora` aponta para o lado de fora da curva, `ao` para o bico da prancha,
   * `forca` vai de 0 (só o pó de quem segue reto) a perto de 1,5.
   */
  leque(pe: Vector3, velocidade: Vector3, ao: Vector3, fora: Vector3, forca: number, emissao: { posicao: Vector3; velocidade: Vector3 }): void {
    const s = this.sorteio;
    const { posicao: p, velocidade: v } = emissao;
    const quantos = Math.floor(1.2 + forca * 26 + s.valor());
    for (let i = 0; i < quantos; i++) {
      // Sai mais do pé de trás; a parte de cima do leque é a mais rala.
      const onde = s.entre(-0.75, 0.45) * s.entre(0.5, 1);
      const alto = s.valor() ** 1.6;
      p.copy(pe).addScaledVector(ao, onde).addScaledVector(fora, 0.12);
      p.y += 0.03;
      v.copy(velocidade).multiplyScalar(s.entre(0.3, 0.62));
      v.addScaledVector(fora, (0.4 + s.entre(1.2, 5.2) * (1 - alto * 0.45)) * Math.min(1.1, forca + 0.1));
      v.y += (0.4 + alto * 4.4) * Math.min(1.15, forca + 0.12);
      const nuvem = s.chance(0.1);
      this.emitir({
        ...emissao,
        espalhar: 0.7,
        vida: nuvem ? 0.6 : s.entre(0.45, 0.95),
        tamanho: nuvem ? s.entre(0.3, 0.6) * limitar(forca + 0.3, 0.4, 1) : 0.018 + 0.05 * s.valor() ** 2.4,
        alfa: nuvem ? 0.3 : 1,
      });
    }
  }

  /** Pó baixo e contínuo que sai da cauda de quem segue reto. */
  po(cauda: Vector3, velocidade: Vector3, rapidez: number, emissao: { posicao: Vector3; velocidade: Vector3 }): void {
    const s = this.sorteio;
    const { posicao: p, velocidade: v } = emissao;
    const forca = limitar((rapidez - 5) / 18, 0, 1);
    const quantos = Math.floor(forca * 7 + s.valor());
    // `rapidez` já vem descontada da curva: a distância sai da velocidade inteira.
    const inteira = Math.max(velocidade.length(), 1);
    for (let i = 0; i < quantos; i++) {
      const lado = s.entre(-1, 1);
      // Um palmo atrás da cauda, para a nuvem não cobrir a tábua.
      p.copy(cauda).addScaledVector(velocidade, -s.entre(0.2, 0.5) / inteira);
      p.x += lado * 0.15;
      p.y += 0.04;
      v.copy(velocidade).multiplyScalar(s.entre(0.3, 0.6));
      v.x += lado * s.entre(0.5, 1.8);
      v.y += s.entre(0.3, 1) + forca * 1.7 * s.valor() ** 2;
      const nuvem = s.chance(0.3);
      this.emitir({
        ...emissao,
        espalhar: 0.5,
        vida: nuvem ? 0.55 : s.entre(0.3, 0.7),
        tamanho: nuvem ? s.entre(0.18, 0.36) : 0.018 + 0.045 * s.valor() ** 2.4,
        alfa: nuvem ? 0.22 : 0.95,
      });
    }
  }

  /** Estouro para todos os lados: pulo, pouso e tombo. */
  estourar(pe: Vector3, velocidade: Vector3, quantos: number, forca: number, emissao: { posicao: Vector3; velocidade: Vector3 }): void {
    const s = this.sorteio;
    const { posicao: p, velocidade: v } = emissao;
    for (let i = 0; i < quantos * 3; i++) {
      const a = s.entre(0, Math.PI * 2);
      const r = Math.sqrt(s.valor());
      p.set(pe.x + Math.cos(a) * r * 0.5, pe.y + 0.05, pe.z + Math.sin(a) * r * 0.7);
      v.copy(velocidade).multiplyScalar(0.5);
      v.x += Math.cos(a) * forca * s.entre(0.3, 1.1);
      v.z += Math.sin(a) * forca * s.entre(0.3, 1.1);
      v.y += forca * s.valor() ** 1.5 * 1.1;
      const nuvem = s.chance(0.09);
      this.emitir({
        ...emissao,
        espalhar: 0.5,
        vida: nuvem ? 0.6 : s.entre(0.4, 0.9),
        tamanho: nuvem ? s.entre(0.35, 0.8) : 0.02 + 0.06 * s.valor() ** 2.2,
        alfa: nuvem ? 0.32 : 1,
      });
    }
  }
}
