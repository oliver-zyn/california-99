import { Vector4 } from 'three';

/**
 * A onda que corre pela rua. Só o desenho sobe e desce: a corrida e as batidas continuam no plano.
 * A mesma conta existe na placa de vídeo, para o que é parado, e aqui, para o que se move.
 */
export const onda = {
  /** Para onde olha a rua (x, z), onde está a crista nesse eixo e a altura dela em metros. */
  crista: { value: new Vector4(0, 1, 0, 0) },
  tempo: { value: 0 },
  /** De 0 a 1: o tremor miúdo que nunca para. */
  forca: { value: 0 },
};
const LARGURA = 4.6;
const MIUDO = 0.035;

export function ondaEm(x: number, z: number): number {
  const c = onda.crista.value;
  const d = (x * c.x + z * c.y - c.z) / LARGURA;
  const miudo = Math.sin(x * 0.34 + z * 0.29 - onda.tempo.value * 7) * MIUDO * onda.forca.value;
  return c.w * Math.exp(-d * d) + miudo;
}

export const ONDA = /* glsl */ `
  uniform vec4 crista;
  float ondaEm(vec2 p, float tempo, float forca) {
    float d = (dot(p, crista.xy) - crista.z) / ${LARGURA.toFixed(2)};
    return crista.w * exp(-d * d) + sin(p.x * 0.34 + p.y * 0.29 - tempo * 7.0) * ${MIUDO.toFixed(3)} * forca;
  }`;
