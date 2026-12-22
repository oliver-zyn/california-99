import {
  AddOperation, AdditiveBlending, Color, type Material, MeshBasicMaterial, MeshPhongMaterial, MixOperation, type Texture,
} from 'three';
import { degrau, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { pintarReflexo, vestirKit } from '../calcada/materiais';

/** Mancha redonda que some na borda, para os halos de luz. */
const pintarHalo = () => pintarTextura(64, 64, (u, v) => {
  const d = Math.hypot(u - 0.5, v - 0.5) * 2;
  const k = degrau(1, 0, d) ** 2.2;
  return [k, k, k];
});

/** Noite azul-violeta atrás dos arcos do ateliê, com mato escuro embaixo. */
const pintarNoite = () => pintarTextura(256, 128, (u, v) => {
  const mato = 0.2 + 0.05 * Math.sin(u * 37) + 0.035 * Math.sin(u * 101 + 2) + 0.06 * Math.sin(u * 12.566);
  if (v < mato) return [0.03, 0.035, 0.09];
  const k = degrau(0.15, 0.85, v);
  return [misturar(0.27, 0.1, k), misturar(0.25, 0.09, k), misturar(0.62, 0.34, k)];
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
  novo('nebulosa', new MeshPhongMaterial({ map: mapa('nebulosa'), vertexColors, emissive: '#9a9298', emissiveMap: mapa('nebulosa'), specular: '#000000' }));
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
