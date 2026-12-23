import {
  BufferAttribute,
  type BufferGeometry,
  type Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Mesh,
  MeshPhongMaterial,
  MultiplyOperation,
  MixOperation,
  type Object3D,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { misturar, degrau, limitar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { carregarModelo, existeModelo } from '../../motor/modelos';
import { fractal, ruido } from '../../motor/sorteio';

/** Nos testes não há navegador: a fase roda com caixas no lugar dos modelos. */
export const semTela = typeof document === 'undefined';

export async function abrirModelo(nome: string): Promise<Object3D | null> {
  const caminho = `carro/${nome}.glb`;
  return semTela || !existeModelo(caminho) ? null : (await carregarModelo(caminho)).objeto;
}

/** Reflexo falso da época: céu claro, linha de prédios e chão escuro numa imagem só. */
export function pintarReflexo(): Texture {
  const t = pintarTextura(256, 128, (u, v) => {
    const alto = (v - 0.5) * 2;
    const predio = 0.05 + 0.2 * Math.max(0, ruido(Math.floor(u * 34), 1, 3, 34)) + 0.05 * fractal(u * 6, 2, 2, 4, 6);
    if (alto < 0) {
      const g = misturar(0.16, 0.05, -alto) + 0.03 * fractal(u * 12, v * 10, 3, 6, 12);
      return [g, g, g * 1.12];
    }
    if (alto < predio) {
      const g = 0.2 + 0.12 * ruido(Math.floor(u * 34), 7, 3, 34);
      return [g, g * 1.05, g * 1.7];
    }
    const nuvem = limitar(fractal(u * 5, v * 6, 4, 9, 5) * 2 + 0.1, 0, 1) * degrau(1, 0.3, alto);
    return [misturar(misturar(0.62, 0.2, alto), 1, nuvem), misturar(misturar(0.68, 0.25, alto), 1, nuvem), misturar(misturar(0.95, 0.68, alto), 1, nuvem)];
  });
  t.mapping = EquirectangularReflectionMapping;
  return t;
}

export interface Lataria {
  pintura: MeshPhongMaterial;
  cromo: MeshPhongMaterial;
  vidro: MeshPhongMaterial;
  /** O resto, com a cor de cada peça nos vértices. */
  cores: MeshPhongMaterial;
}

/** `claro`: o mínimo de luz que a peça recebe. Na sombra dos prédios o carro continua legível, e no sol nada muda. */
export function materiaisDoCarro(reflexo: Texture, mapa: Texture | null, claro = { value: 0 }): Lataria {
  const naSombra = (m: MeshPhongMaterial) => {
    m.onBeforeCompile = shader => {
      shader.uniforms['claro'] = claro;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float claro;')
        // Mais forte no que olha para cima e para a lente, como a luz do céu aberto no fim da rua.
        .replace('#include <opaque_fragment>', `{
          vec3 cima = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          outgoingLight = max(outgoingLight, diffuseColor.rgb * claro * (0.45 + 0.35 * max(normal.z, 0.0) + 0.4 * max(dot(normal, cima), 0.0)));
        }
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'carro-na-sombra';
    return m;
  };
  return {
    pintura: naSombra(new MeshPhongMaterial({ map: mapa, color: mapa ? '#ffffff' : '#0a0b60', specular: '#7c84c0', shininess: 120, envMap: reflexo, combine: MixOperation, reflectivity: 0.07 })),
    cromo: naSombra(new MeshPhongMaterial({ vertexColors: true, specular: '#ffffff', shininess: 120, envMap: reflexo, combine: MixOperation, reflectivity: 0.42, emissive: '#1c1e26' })),
    vidro: new MeshPhongMaterial({ color: '#8fa0d8', specular: '#ffffff', shininess: 160, envMap: reflexo, combine: MultiplyOperation, reflectivity: 0.4, transparent: true, opacity: 0.17, side: DoubleSide, depthWrite: false }),
    cores: naSombra(new MeshPhongMaterial({ vertexColors: true, specular: '#5a5c68', shininess: 45 })),
  };
}

const DE_METAL = new Set(['cromo', 'prata', 'aluminio', 'espelho']);

/** Junta as dezenas de peças do modelo em até quatro malhas, para o carro custar poucos desenhos. */
export function enxugar(objeto: Object3D, m: Lataria): Mesh[] {
  const grupos = new Map<keyof Lataria, BufferGeometry[]>();
  objeto.updateWorldMatrix(true, true);
  objeto.traverse(o => {
    const malha = o as Mesh<BufferGeometry, MeshPhongMaterial>;
    if (!malha.isMesh) return;
    const nome = malha.material.name;
    const grupo: keyof Lataria = nome === 'pintura' ? 'pintura' : nome === 'vidro' ? 'vidro' : DE_METAL.has(nome) ? 'cromo' : 'cores';
    const g = malha.geometry.clone();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (grupo !== 'pintura') g.deleteAttribute('uv');
    if (grupo === 'cores' || grupo === 'cromo') pintar(g, malha.material.color, malha.material.emissive);
    grupos.set(grupo, [...(grupos.get(grupo) ?? []), g]);
  });
  return [...grupos].map(([grupo, partes]) => {
    const malha = new Mesh(mergeGeometries(partes), m[grupo]);
    for (const p of partes) p.dispose();
    malha.name = grupo;
    malha.castShadow = grupo !== 'vidro';
    malha.receiveShadow = grupo !== 'vidro';
    if (grupo === 'vidro') malha.renderOrder = 5;
    return malha;
  });
}

function pintar(g: BufferGeometry, cor: Color, brilho: Color): void {
  const cores = new Float32Array(g.attributes['position']!.count * 3);
  for (let i = 0; i < cores.length; i += 3) {
    cores[i] = cor.r + brilho.r * 0.6;
    cores[i + 1] = cor.g + brilho.g * 0.6;
    cores[i + 2] = cor.b + brilho.b * 0.6;
  }
  g.setAttribute('color', new BufferAttribute(cores, 3));
}
