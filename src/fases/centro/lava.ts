import { type IUniform, ShaderMaterial, type Texture } from 'three';

/**
 * Lava laranja quase lisa, com redemoinhos de meio tom. A do lago é mais clara no meio do mundo; `viva`
 * é a da fenda, por igual e mais vermelha.
 */
export function lavaLisa(grao: Texture, tempo: IUniform<number>, viva = false): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { grao: { value: grao }, tempo },
    vertexShader: /* glsl */ `
      varying vec2 vLugar;
      void main() {
        vec4 mundo = modelMatrix * vec4(position, 1.0);
        vLugar = mundo.xz;
        gl_Position = projectionMatrix * viewMatrix * mundo;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D grao;
      uniform float tempo;
      varying vec2 vLugar;
      void main() {
        vec2 p = vLugar * 0.011;
        float t = tempo * 0.006;
        // Cada volta torce a seguinte: as manchas viram fios enrolados.
        vec2 a = vec2(texture2D(grao, p + t).g, texture2D(grao, p + vec2(0.37, 0.71) - t).g) - 0.5;
        vec2 b = vec2(texture2D(grao, p * 1.6 + a * 0.55 - t).g, texture2D(grao, p * 1.6 + a * 0.55 + vec2(0.61, 0.13)).g) - 0.5;
        float fio = texture2D(grao, p * 1.1 + b * 0.6 + a * 0.3).g;
        float meio = smoothstep(34.0, 2.0, length(vLugar));
        vec3 cor = mix(vec3(0.84, 0.335, 0.0), vec3(0.93, 0.42, 0.01), smoothstep(0.25, 0.72, fio));
        cor = mix(cor, vec3(0.98, 0.49, 0.04), smoothstep(0.62, 0.84, fio) * 0.55);
        cor *= ${viva ? 'vec3(1.1, 0.86, 0.4)' : '0.8 + 0.24 * meio'};
        gl_FragColor = vec4(cor, 1.0);
      }`,
  });
}
