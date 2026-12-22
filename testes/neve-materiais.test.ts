import { ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { materialDaMontanha } from '../src/fases/neve/materiais';

describe('materiais da neve', () => {
  it('cada trecho novo entra de verdade no shader do three', () => {
    const { vertexShader, fragmentShader, uniforms } = ShaderLib.lambert;
    const p = { vertexShader, fragmentShader, uniforms: UniformsUtils.clone(uniforms) } as unknown as WebGLProgramParametersWithUniforms;
    materialDaMontanha().onBeforeCompile(p, {} as WebGLRenderer);
    // Um `replace` que não acha o alvo não avisa: o terreno só fica com outra cara.
    for (const trecho of ['vRocha = rocha;', 'vSol = ']) expect(p.vertexShader).toContain(trecho);
    for (const trecho of [
      'uniform sampler2D grao, pedra, marcas;',
      'diffuseColor.rgb = mix(neve, terra, rochosa);',
      'vec3 comRuga',
      'totalEmissiveRadiance += vec3(',
      'directLight.color *= vSol * desfazer;',
    ]) expect(p.fragmentShader).toContain(trecho);
    for (const nome of ['grao', 'pedra', 'marcas', 'desfazer']) expect(p.uniforms).toHaveProperty(nome);
  });
});
