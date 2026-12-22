import { type ExtrudeGeometry, Mesh, MeshPhongMaterial } from 'three';
import { compartilhar } from './efeitos/texturas';
import { estrela3d } from './menus/letras3d';

let forma: ExtrudeGeometry | null = null;
let plastico: MeshPhongMaterial | null = null;

/** Estrela vermelha para o jogador pegar, com cerca de 1,1 m. Gire em `rotation.y` a cada passo. */
export function criarEstrela(): Mesh<ExtrudeGeometry, MeshPhongMaterial> {
  forma ??= compartilhar(estrela3d(0.4, 0.5).scale(0.55, 0.55, 0.55));
  plastico ??= compartilhar(
    new MeshPhongMaterial({ color: '#e01208', emissive: '#4a0400', shininess: 70, specular: '#ffb0a0' }),
  );
  const estrela = new Mesh(forma, plastico);
  estrela.castShadow = true;
  return estrela;
}
