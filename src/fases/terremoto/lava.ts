import { type IUniform, ShaderMaterial, type Texture } from 'three';

/**
 * Lava com crosta escura que anda e racha. `tempo` é dividido com quem usa. `escala` em voltas da
 * textura por metro; `crosta` vai de 0 (líquida) a 1 (quase toda coberta).
 */
export function criarLava(grao: Texture, tempo: IUniform<number>, escala = 0.05, brilho = 1, crosta = 1): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: { grao: { value: grao }, tempo, escala: { value: escala }, brilho: { value: brilho }, crosta: { value: crosta } },
    vertexShader: /* glsl */ `
      varying vec3 vLugar;
      void main() {
        vec4 mundo = modelMatrix * vec4(position, 1.0);
        vLugar = mundo.xyz;
        gl_Position = projectionMatrix * viewMatrix * mundo;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D grao;
      uniform float tempo, escala, brilho, crosta;
      varying vec3 vLugar;
      void main() {
        vec2 p = vLugar.xz * escala;
        float ta = tempo * 0.012;
        vec2 torce = vec2(texture2D(grao, p * 0.7 + ta).g, texture2D(grao, p * 0.7 - ta + 0.5).g) - 0.5;
        float a = texture2D(grao, p + torce * 0.5 + vec2(ta, -ta * 0.6)).g;
        float b = texture2D(grao, p * 2.3 - torce * 0.7 - vec2(ta * 1.4, ta)).g;
        float quente = a * 0.62 + b * 0.42;
        // Veios claros entre as placas de crosta.
        float veio = 1.0 - smoothstep(0.0, 0.16, abs(a - b * 0.9 - 0.02));
        float t = clamp(smoothstep(0.32, 0.72, quente) * 0.75 + veio * 0.5, 0.0, 1.0);
        t *= 0.94 + 0.06 * sin(tempo * 1.7 + a * 20.0);
        vec3 cor = mix(vec3(0.2, 0.03, 0.01), vec3(0.86, 0.2, 0.02), smoothstep(0.05, 0.45, t));
        cor = mix(cor, vec3(1.0, 0.58, 0.08), smoothstep(0.4, 0.78, t));
        cor = mix(cor, vec3(1.0, 0.9, 0.5), smoothstep(0.82, 1.0, t));
        // Sem crosta é a lava lisa do fim: laranja vivo, com veios de um tom e meio.
        vec3 lisa = mix(vec3(0.78, 0.2, 0.01), vec3(1.0, 0.44, 0.04), smoothstep(0.3, 0.66, quente));
        lisa = mix(lisa, vec3(1.0, 0.62, 0.14), veio * 0.45);
        cor = mix(lisa, cor, crosta);
        gl_FragColor = vec4(cor * brilho, 1.0);
      }`,
  });
  return m;
}
