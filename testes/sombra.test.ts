import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import '../src/motor/luz';
import { comSombraLisa } from '../src/motor/sombra';

describe('sombra lisa', () => {
  it('entra no shader do three sem o sorteio que pontilha a pele', () => {
    const trecho = ShaderChunk.shadowmap_pars_fragment;
    const [pcf] = trecho.slice(trecho.indexOf('float getShadow( sampler2DShadow')).split('#elif');
    expect(pcf).toContain('LER( 2, 2 )');
    expect(pcf).not.toContain('vogelDiskSample(');
    expect(pcf).toContain('return mix( 1.0, shadow, shadowIntensity );');
  });

  it('avisa quando o trecho do three muda', () => {
    expect(comSombraLisa('outra coisa')).toBeNull();
  });
});
