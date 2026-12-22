import { BufferAttribute, type BufferGeometry, Color, Group, Mesh } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Molde, costurar } from './arvores';
import { TOPO } from './escalada';
import { type Mapa, noMorro } from './mapa';
import { plantar } from './mata';
import { type Texturas, material, materialDoChao } from './materiais';

const RAIO = 330;

/** O que se descobre lá de cima: a encosta sem uma árvore em pé, só tocos até o horizonte. */
export function criarMorro(mapa: Mapa, t: Texturas): Group {
  const grupo = new Group();
  const { gigante } = mapa;
  const base = mapa.altura(gigante.x, gigante.z);
  const altura = (d: number, x: number, z: number) =>
    base + misturar(3, TOPO - 3, degrau(4, 215, d) ** 0.72) - 9 * degrau(230, RAIO, d) +
    fractal(x * 0.011, z * 0.011, 3, 41) * 15 * degrau(15, 110, d) + ruido(x * 0.13, z * 0.13, 6) * 0.7;

  const m = new Molde();
  const seco: number[] = [];
  const [VOLTAS, ANEIS] = [180, 62];
  for (let j = 0; j <= ANEIS; j++) {
    const d = 0.5 + (RAIO - 0.5) * (j / ANEIS) ** 1.9;
    for (let i = 0; i <= VOLTAS; i++) {
      const a = -(i / VOLTAS) * TAU;
      const [x, z] = [gigante.x + Math.sin(a) * d, gigante.z + Math.cos(a) * d];
      const claro = limitar(0.85 + fractal(x * 0.05, z * 0.05, 3, 17) * 0.9, 0.45, 1.35);
      m.ponto(x, altura(d, x, z), z, x / 4.2, z / 4.2, [claro * 0.82, claro * 1.12, claro * 0.6]);
      seco.push(limitar(0.2 + fractal(x * 0.045, z * 0.045, 3, 9) * 1.1, 0, 0.7));
    }
  }
  m.grade(0, VOLTAS + 1, ANEIS + 1);
  const g = m.geometria();
  g.setAttribute('seco', new BufferAttribute(new Float32Array(seco), 1));
  const chao = new Mesh(g, materialDoChao(t));
  chao.receiveShadow = true;
  grupo.add(chao);

  const s = new Sorteio(mapa.semente + 1700);
  const madeira = material({ map: t.casca, normalMap: t.casca_relevo, color: new Color(1.25, 1.28, 0.86), vertexColors: true, shininess: 4 });
  const postos: { x: number; z: number; r: number; d: number }[] = [];
  for (let i = 0; i < 5200 && postos.length < 1150; i++) {
    const d = misturar(9, 285, s.valor() ** 0.72);
    const a = s.entre(-Math.PI, Math.PI);
    const [x, z] = [gigante.x + Math.sin(a) * d, gigante.z + Math.cos(a) * d];
    if (!noMorro(mapa, x, z, 0.12)) continue;
    const r = 0.45 + 1.15 * s.valor() ** 1.7;
    if (postos.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r + 1.6)) continue;
    postos.push({ x, z, r, d });
  }
  [0, 1, 2].forEach(k => plantar(grupo, criarToco(k), madeira, postos.filter((_, i) => i % 3 === k).map(({ x, z, r, d }) => {
    const claro = s.entre(0.75, 1.2);
    return {
      x, z, y: altura(d, x, z) - 0.15, giro: s.entre(0, TAU), escala: [r, s.entre(0.9, 2.1), r] as [number, number, number],
      cor: new Color(claro, claro * s.entre(0.88, 1), claro * s.entre(0.75, 1)),
    };
  }), { sombra: false }));
  return grupo;
}

/** Toco serrado com 1 de altura: pé aberto, corte claro e uma lasca onde a árvore se soltou. */
function criarToco(semente: number): BufferGeometry {
  const m = new Molde();
  const VOLTAS = 13;
  for (const [h, abre, claro] of [[0, 1.45, 0.42], [0.16, 1.12, 0.7], [0.55, 0.98, 0.95], [1, 0.92, 1.05], [1, 0.9, 1.9], [0.97, 0, 1.7]] as const) {
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      const [c, z] = [Math.cos(a), Math.sin(a)];
      const r = abre * (1 + 0.16 * ruido(c * 1.7 + 4, z * 1.7 + h * 0.4, semente + 60));
      const lasca = h === 1 ? 0.3 * Math.max(0, ruido(c * 1.3, z * 1.3 + 7, semente + 80)) + 0.1 * c : 0;
      m.ponto(c * r, h + lasca, -z * r, i / VOLTAS * 2, h * 0.5, [claro, claro * 0.93, claro * 0.74]);
    }
  }
  m.grade(0, VOLTAS + 1, 6);
  return costurar(m.geometria());
}
