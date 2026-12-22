import {
  AddOperation, type Color, EquirectangularReflectionMapping, type Material, MeshBasicMaterial, MeshPhongMaterial, MixOperation, type Texture,
} from 'three';
import { degrau, misturar } from '../../motor/contas';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { fractal } from '../../motor/sorteio';

/** Reflexo falso da época: céu, uma linha de prédios e chão, desenhados uma vez só. */
export function pintarReflexo(topo: Color, horizonte: Color, chao: Color): Texture {
  const t = pintarTextura(256, 128, (u, v) => {
    const alto = (v - 0.5) * 2;
    const predio = 0.1 + 0.32 * Math.abs(fractal(Math.floor(u * 26) * 1.7, 3, 2, 5));
    if (alto < 0) {
      const k = degrau(-0.35, 0, alto);
      return [chao.r * (0.6 + k * 0.6), chao.g * (0.6 + k * 0.6), chao.b * (0.6 + k * 0.6)];
    }
    if (alto < predio) {
      const janela = (u * 208) % 1 > 0.5 && (v * 90) % 1 > 0.45 ? 0.16 : 0.06;
      return [janela, janela, janela * 1.4];
    }
    const nuvem = degrau(0.05, 0.45, fractal(Math.cos(u * 6.283) * 2.4 + 9, Math.sin(u * 6.283) * 2.4 + v * 5, 4, 3)) * 0.6;
    const k = degrau(0, 0.9, alto);
    return [
      misturar(misturar(horizonte.r, topo.r, k), 1, nuvem),
      misturar(misturar(horizonte.g, topo.g, k), 1, nuvem),
      misturar(misturar(horizonte.b, topo.b, k), 1, nuvem),
    ];
  });
  t.mapping = EquirectangularReflectionMapping;
  return t;
}

/**
 * Materiais do jogo para os nomes que vêm do kit. As texturas são as do GLB; brilho, reflexo e luz
 * própria são daqui.
 */
export function vestirKit(doKit: ReadonlyMap<string, Material>, reflexo: Texture): Map<string, Material> {
  const mapa = (nome: string) => (doKit.get(nome) as MeshPhongMaterial | undefined)?.map ?? null;
  const prontos = new Map<string, Material>();
  for (const [nome, m] of doKit) {
    const lados = { side: m.side };
    const map = mapa(nome);
    if (map) map.anisotropy = 8;
    const comum = { map, vertexColors: true, ...lados };
    switch (nome) {
      case 'luz':
      case 'cartaz_luz':
        prontos.set(nome, new MeshBasicMaterial(comum));
        break;
      case 'luz_do_carro':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, emissive: '#4a3a34', specular: '#ffffff', shininess: 60 }));
        break;
      case 'pintura':
      case 'brilho':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#c8c8d0', shininess: 70, envMap: reflexo, reflectivity: nome === 'pintura' ? 0.24 : 0.14, combine: MixOperation }));
        break;
      case 'metal':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#d8d8e0', shininess: 50, envMap: reflexo, reflectivity: 0.3, combine: MixOperation }));
        break;
      case 'janela':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#ffffff', shininess: 110, envMap: reflexo, reflectivity: 0.5, combine: MixOperation }));
        break;
      case 'vidro':
        prontos.set(nome, new MeshPhongMaterial({
          ...comum, color: '#20283a', specular: '#ffffff', shininess: 120, envMap: reflexo, reflectivity: 0.75, combine: AddOperation, transparent: true, opacity: 0.2, depthWrite: false,
        }));
        break;
      case 'dentro':
        // A vitrine tem luz própria: não escurece quando o sol sai.
        prontos.set(nome, new MeshBasicMaterial({ ...comum, color: '#c4bccc' }));
        break;
      case 'folha':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, alphaTest: 0.5, specular: '#3a4a20', shininess: 14, emissive: '#1a2208' }));
        break;
      case 'chao':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#3a332c', shininess: 60, envMap: reflexo, reflectivity: 0.09, combine: MixOperation }));
        break;
      case 'cartaz':
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#303030', shininess: 30 }));
        break;
      default:
        prontos.set(nome, new MeshPhongMaterial({ ...comum, specular: '#141416', shininess: 10 }));
    }
    prontos.get(nome)!.name = nome;
  }
  return prontos;
}
