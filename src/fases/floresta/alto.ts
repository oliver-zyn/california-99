import { BufferAttribute, Color, CylinderGeometry, Group, type Material, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Molde, costurar, criarCopa } from './arvores';
import { type Escalada, TOPO, raioDaGigante } from './escalada';
import type { Mapa } from './mapa';
import { plantar } from './mata';
import { type Texturas, material, materialDeFolha } from './materiais';

const GALHOS = 4;

/** O que só aparece subindo: tocos, galhos que caem, o mar de copas e as serras no fundo. */
export class Alto {
  readonly raiz = new Group();
  readonly #copas = new Group();
  readonly #galhos: Group[] = [];

  constructor(
    private readonly mapa: Mapa,
    escalada: Escalada,
    t: Texturas,
  ) {
    const casca = material({ map: t.casca, normalMap: t.casca_relevo, vertexColors: true, shininess: 6 });
    const folha = materialDeFolha(t.ramos, '#8fd6bc', 0);
    this.#criarTocos(escalada, casca);
    this.#criarCopas(folha);
    this.#copas.add(criarSerras(mapa));
    const ramo = criarCopa(9, 26, { cone: 0.2, tamanho: 0.9 });
    const pau = criarPau(2.3, 0.075, 3);
    for (let i = 0; i < GALHOS; i++) {
      const g = new Group();
      const madeira = new Mesh(pau, casca);
      const folhas = new Mesh(ramo, folha);
      folhas.scale.set(0.42, 1.5, 0.42);
      folhas.position.y = 0.9;
      madeira.castShadow = folhas.castShadow = true;
      g.add(madeira, folhas);
      g.visible = false;
      this.#galhos.push(g);
      this.raiz.add(g);
    }
    this.raiz.add(this.#copas);
  }

  /** `alto` de 0 a 1: quanto a câmera já subiu. */
  desenhar(escalada: Escalada, alto: number): void {
    this.#copas.visible = alto > 0;
    const { gigante } = this.mapa;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    this.#galhos.forEach((g, i) => {
      const q = escalada.quedas[i];
      g.visible = q !== undefined;
      if (!q) return;
      const r = raioDaGigante(q.h) + 0.42;
      g.position.set(gigante.x - Math.sin(q.a) * r, chao + q.h, gigante.z - Math.cos(q.a) * r);
      // Treme enquanto avisa; depois cai rodando.
      const treme = q.aviso > 0 ? Math.sin(q.aviso * 70) * 0.07 : 0;
      g.rotation.set(0.35 + (q.aviso > 0 ? 0 : q.velocidade * 0.13), q.a, 1.35 + treme + (q.aviso > 0 ? 0 : q.velocidade * 0.22));
    });
  }

  #criarTocos(escalada: Escalada, casca: Material): void {
    const { gigante } = this.mapa;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    escalada.tocos.forEach((toco, i) => {
      const r = raioDaGigante(toco.h) - 0.12;
      const malha = new Mesh(criarPau(toco.comprimento + 0.12, 0.2, i + 11), casca);
      malha.position.set(gigante.x - Math.sin(toco.a) * r, chao + toco.h, gigante.z - Math.cos(toco.a) * r);
      malha.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-Math.sin(toco.a), 0.28, -Math.cos(toco.a)).normalize());
      malha.castShadow = malha.receiveShadow = true;
      this.raiz.add(malha);
    });
  }

  #criarCopas(folha: Material): void {
    const { gigante } = this.mapa;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    const s = new Sorteio(this.mapa.semente + 900);
    const formas = [criarCopa(21, 90), criarCopa(22, 90)];
    const lugares: { x: number; z: number; d: number }[] = [];
    // Do mais perto ao mais longe, cada vez mais espaçadas e largas.
    for (let i = 0; i < 1500; i++) {
      const k = Math.sqrt((i + 0.5) / 1500);
      const d = misturar(16, 330, k ** 1.25);
      const a = i * 2.39996;
      const [x, z] = [gigante.x + Math.sin(a) * d + s.entre(-3, 3), gigante.z + Math.cos(a) * d + s.entre(-3, 3)];
      if (z < gigante.z - 30) continue;
      lugares.push({ x, z, d });
    }
    formas.forEach((forma, k) => {
      plantar(
        this.#copas, forma, folha,
        lugares.filter((_, i) => i % 2 === k).map(({ x, z, d }) => {
          const largo = s.entre(3.4, 5.2) * misturar(1, 2.1, degrau(60, 300, d));
          const alto = s.entre(13, 19);
          const topo = TOPO - 3.5 + s.entre(-4.5, 2.2) + fractal(x * 0.01, z * 0.01, 3, 4) * 16 * degrau(20, 160, d);
          const claro = s.entre(0.62, 1.12);
          return {
            x, z, y: chao + topo - alto, giro: s.entre(0, TAU), escala: [largo, alto, largo] as [number, number, number],
            cor: new Color(claro * s.entre(0.7, 1), claro, claro * s.entre(1, 1.3)),
          };
        }),
        { sombra: false, recebe: false },
      );
    });
  }
}

/** Galho quebrado, com a ponta lascada e mais claro no corte. */
function criarPau(comprimento: number, raio: number, semente: number) {
  const m = new Molde();
  const VOLTAS = 14;
  const PARTES = 8;
  for (let j = 0; j <= PARTES + 1; j++) {
    const k = Math.min(1, j / PARTES);
    const tampa = j > PARTES;
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      const r = tampa ? 0 : raio * misturar(1.5, 0.72, Math.sqrt(k)) * (1 + 0.16 * ruido(Math.cos(a) * 2 + 3, Math.sin(a) * 2 + k * 5, semente));
      const lasca = k === 1 ? ruido(a * 2, 1, semente) * raio * 1.6 : 0;
      const claro = tampa ? 1.7 : k === 1 ? 1.4 : 0.9;
      m.ponto(Math.cos(a) * r, k * comprimento + (tampa ? -raio * 0.6 : lasca), -Math.sin(a) * r, (i / VOLTAS) * 0.7, k * comprimento * 0.25, [claro, claro * 0.9, claro * 0.75]);
    }
  }
  m.grade(0, VOLTAS + 1, PARTES + 2);
  return costurar(m.geometria());
}

/** Serras azuladas em volta, já com a cor da distância. */
function criarSerras(mapa: Mapa): Group {
  const grupo = new Group();
  const { gigante } = mapa;
  const chao = mapa.altura(gigante.x, gigante.z) + TOPO;
  const cores = ['#24405f', '#33527a', '#4a679a'];
  cores.forEach((cor, i) => {
    const g = new CylinderGeometry(1, 1, 1, 220, 1, true);
    const p = g.attributes['position'] as BufferAttribute;
    const raio = 420 + i * 60;
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getX(k), p.getZ(k));
      const cima = p.getY(k) > 0;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const alto = limitar(0.5 + fractal(c * 2.6 + i * 7, s * 2.6, 5, 30 + i), 0, 1) * (22 + i * 22) + i * 16 - 14;
      p.setXYZ(k, s * raio, cima ? alto : -90, c * raio);
    }
    const malha = new Mesh(g, new MeshBasicMaterial({ color: cor, side: 2, fog: false }));
    malha.position.set(gigante.x, chao, gigante.z);
    malha.renderOrder = -900 - i;
    grupo.add(malha);
  });
  return grupo;
}

