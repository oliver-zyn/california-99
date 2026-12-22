import {
  AddOperation, AdditiveBlending, Color, type Material, MeshBasicMaterial, MeshPhongMaterial, MixOperation, type Texture,
} from 'three';
import { degrau, misturar, TAU } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { pintarReflexo, vestirKit } from '../calcada/materiais';

/** Mancha redonda que some na borda, para os halos de luz. */
const pintarHalo = () => pintarTextura(64, 64, (u, v) => {
  const d = Math.hypot(u - 0.5, v - 0.5) * 2;
  const k = degrau(1, 0, d) ** 2.2;
  return [k, k, k];
});

/** Noite azul-violeta atrás dos arcos do ateliê: um telão, mais claro perto do horizonte. */
const pintarNoite = () => pintarTextura(256, 128, (u, v) => {
  const k = degrau(0.05, 0.75, v);
  const nuvem = 0.86 + 0.14 * Math.sin(u * TAU * 2 + Math.sin(v * 9) * 1.4) * Math.sin(v * 14 + u * TAU);
  return [misturar(0.24, 0.09, k) * nuvem, misturar(0.25, 0.1, k) * nuvem, misturar(0.47, 0.25, k) * nuvem];
});

/** Junta os materiais dos dois kits. As peças de forma simples do estúdio usam os da rua. */
export function vestirEstudio(daRua: ReadonlyMap<string, Material>, doEstudio: ReadonlyMap<string, Material>): Map<string, Material> {
  const reflexo = pintarReflexo(new Color('#1c2036'), new Color('#7c86a8'), new Color('#3a383e'));
  const prontos = vestirKit(new Map([...doEstudio, ...daRua]), reflexo);
  const mapa = (nome: string): Texture | null => {
    const map = (doEstudio.get(nome) as MeshPhongMaterial | undefined)?.map ?? null;
    if (map) map.anisotropy = 8;
    return map;
  };
  const novo = (nome: string, m: Material) => {
    prontos.get(nome)?.dispose();
    m.name = nome;
    prontos.set(nome, m);
  };
  const vertexColors = true;
  // Pano pintado: a luz do palco só reforça o que já brilha.
  novo('nebulosa', new MeshPhongMaterial({ map: mapa('nebulosa'), vertexColors, emissive: '#fff4ec', emissiveIntensity: 1.5, emissiveMap: mapa('nebulosa'), specular: '#000000' }));
  novo('jato', new MeshBasicMaterial({ map: mapa('jato'), vertexColors, blending: AdditiveBlending, transparent: true, depthWrite: false }));
  novo('placa_luz', new MeshBasicMaterial({ map: mapa('placa_luz'), vertexColors }));
  novo('placa', new MeshPhongMaterial({ map: mapa('placa'), vertexColors, specular: '#242424', shininess: 24 }));
  novo('casco', new MeshPhongMaterial({ map: mapa('casco'), vertexColors, specular: '#7a8290', shininess: 40, envMap: reflexo, reflectivity: 0.12, combine: MixOperation }));
  novo('paralelepipedo', new MeshPhongMaterial({ map: mapa('paralelepipedo'), vertexColors, specular: '#3a3634', shininess: 22 }));
  novo('laje', new MeshPhongMaterial({ map: mapa('laje'), vertexColors, specular: '#33333a', shininess: 20 }));
  novo('piso_da_cozinha', new MeshPhongMaterial({ map: mapa('piso_da_cozinha'), vertexColors, specular: '#4a443a', shininess: 40, envMap: reflexo, reflectivity: 0.03, combine: AddOperation }));
  // Piso preto de palco, encerado.
  novo('piso_preto', new MeshPhongMaterial({ color: '#1c1d24', specular: '#6a6e84', shininess: 34, envMap: reflexo, reflectivity: 0.03, combine: AddOperation, vertexColors }));
  novo('noite', new MeshBasicMaterial({ map: pintarNoite(), vertexColors }));
  novo('halo', new MeshBasicMaterial({ map: pintarHalo(), vertexColors, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  novo('raio', new MeshBasicMaterial({ color: '#ff5a48', fog: false }));
  return prontos;
}
