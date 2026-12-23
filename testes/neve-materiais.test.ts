import { ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { materialDaMontanha, pararFlocos } from '../src/fases/neve/materiais';
import { Flocos } from '../src/motor/efeitos/particulas';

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

it('os flocos somem depois da boca do túnel', () => {
  const { material } = new Flocos();
  const antes = material.vertexShader;
  pararFlocos(material, 1467);
  expect(material.vertexShader).not.toBe(antes);
  expect(material.vertexShader).toContain('vAlfa *= step(p.z, 1467.0);');
});
