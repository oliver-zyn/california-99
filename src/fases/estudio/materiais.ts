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

/** Noite azul-violeta atrás dos arcos do ateliê, com mato escuro embaixo. */
const pintarNoite = () => pintarTextura(512, 256, (u, v) => {
  const a = u * TAU;
  const mato = 0.17 + 0.035 * Math.sin(a * 2 + 1) + 0.02 * Math.sin(a * 5) + 0.012 * Math.abs(Math.sin(a * 23)) + 0.007 * Math.sin(a * 61);
  const k = degrau(0.15, 0.95, v);
  const m = degrau(mato - 0.004, mato + 0.004, v);
  return [misturar(0.05, misturar(0.33, 0.13, k), m), misturar(0.05, misturar(0.31, 0.12, k), m), misturar(0.13, misturar(0.72, 0.4, k), m)];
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
  novo('nebulosa', new MeshPhongMaterial({ map: mapa('nebulosa'), vertexColors, emissive: '#b8b0b4', emissiveMap: mapa('nebulosa'), specular: '#000000' }));
  novo('placa_luz', new MeshBasicMaterial({ map: mapa('placa_luz'), vertexColors }));
  novo('placa', new MeshPhongMaterial({ map: mapa('placa'), vertexColors, specular: '#242424', shininess: 24 }));
  novo('casco', new MeshPhongMaterial({ map: mapa('casco'), vertexColors, specular: '#7a8290', shininess: 40, envMap: reflexo, reflectivity: 0.12, combine: MixOperation }));
  novo('paralelepipedo', new MeshPhongMaterial({ map: mapa('paralelepipedo'), vertexColors, specular: '#4a4644', shininess: 26 }));
  novo('piso_da_cozinha', new MeshPhongMaterial({ map: mapa('piso_da_cozinha'), vertexColors, specular: '#4a443a', shininess: 50, envMap: reflexo, reflectivity: 0.05, combine: AddOperation }));
  // Piso preto de palco, encerado.
  novo('piso_preto', new MeshPhongMaterial({ color: '#17181e', specular: '#55586a', shininess: 38, envMap: reflexo, reflectivity: 0.07, combine: AddOperation, vertexColors }));
  novo('noite', new MeshBasicMaterial({ map: pintarNoite(), vertexColors }));
  novo('halo', new MeshBasicMaterial({ map: pintarHalo(), vertexColors, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  novo('raio', new MeshBasicMaterial({ color: '#ff5a48', fog: false }));
  return prontos;
}
