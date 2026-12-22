import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { sobras } from './sobras';

describe('descarte', () => {
  it('solta geometria, material e textura, e poupa o que é compartilhado', () => {
    const cena = new Scene();
    const comum = new DataTexture(new Uint8Array(4), 1, 1);
    comum.userData = { compartilhado: true };
    let soltou = false;
    comum.addEventListener('dispose', () => (soltou = true));
    cena.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new DataTexture(new Uint8Array(4), 1, 1) })));
    cena.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: comum })));
    expect(sobras(cena)).toEqual([]);
    expect(soltou).toBe(false);
    expect(cena.children).toHaveLength(0);
  });
});
