import { BufferAttribute, Color, CylinderGeometry, Group, type Material, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Molde, costurar, criarCopa, criarCopaCheia } from './arvores';
import { type Escalada, TOPO, raioDaGigante } from './escalada';
import { type Mapa, noMorro } from './mapa';
import { COR_DA_COPA, plantar } from './mata';
import { criarMorro } from './morro';
import { type Texturas, material, materialDeFolha } from './materiais';

const GALHOS = 4;

/** O que só aparece subindo: tocos, galhos que caem, o mar de copas e as serras no fundo. */
export class Alto {
  readonly raiz = new Group();
  readonly #copas = new Group();
  /** As copas do lado do morro, que somem quando ele aparece. */
  readonly #tapa = new Group();
  readonly #morro: Group;
  readonly #galhos: Group[] = [];

  constructor(
    private readonly mapa: Mapa,
    escalada: Escalada,
    t: Texturas,
  ) {
    const casca = material({ map: t.casca, normalMap: t.casca_relevo, color: new Color(0.94, 1.07, 0.76), vertexColors: true, shininess: 6 });
    const folha = materialDeFolha(t.ramos, new Color(1.3, 2.1, 2.1), 0);
    const copa = materialDeFolha(t.copa, COR_DA_COPA, 0);
    this.#criarTocos(escalada, casca);
    this.#criarCopas(copa);
    this.#copas.add(criarSerras(mapa), this.#tapa);
    this.#morro = criarMorro(mapa, t);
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
    this.raiz.add(this.#copas, this.#morro);
  }

  /** `copas`: a câmera já está na altura delas. `morro`: a encosta cortada tomou o lugar das que a tapavam. */
  desenhar(escalada: Escalada, copas: boolean, tapa: boolean, morro: boolean): void {
    this.#copas.visible = copas;
    this.#tapa.visible = tapa;
    this.#morro.visible = morro;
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
    // De perto, copas cheias; ao longe, as mesmas com menos folhas.
    const perto = [criarCopaCheia(21, 130, { tufo: 0.27 }), criarCopaCheia(22, 130, { ponta: 0.6, tufo: 0.27 }), criarCopaCheia(23, 120, { ponta: 0.95, tufo: 0.24 })];
    const longe = [criarCopaCheia(24, 30, { folhas: 4, tufo: 0.5 }), criarCopaCheia(25, 30, { folhas: 4, tufo: 0.5, ponta: 0.6 })];
    const lugares: { x: number; z: number; d: number; sobe?: number }[] = [];
    // Do mais perto ao mais longe, cada vez mais espaçadas e largas.
    for (let i = 0; i < 1500; i++) {
      const k = Math.sqrt((i + 0.5) / 1500);
      const d = misturar(9.5, 330, k ** 1.3);
      const a = i * 2.39996;
      const [x, z] = [gigante.x + Math.sin(a) * d + s.entre(-1.5, 1.5), gigante.z + Math.cos(a) * d + s.entre(-1.5, 1.5)];
      if (z < gigante.z - 30) continue;
      lugares.push({ x, z, d });
    }
    // Duas pontas altas dos lados de quem chega ao topo.
    const altas = [[0.42, 15, 7.5], [-0.3, 21, 6.5], [0.95, 13, 3.5], [-0.75, 14, 3]].map(([a, d, sobe]) => ({ x: gigante.x + Math.sin(a!) * d!, z: gigante.z + Math.cos(a!) * d!, d: d!, sobe }));
    lugares.unshift(...altas);
    const LONGE = 75;
    const naFrente = (l: { x: number; z: number }) => noMorro(this.mapa, l.x, l.z);
    const grupos = [false, true].flatMap(frente => [
      ...perto.map((forma, k) => ({ forma, onde: lugares.filter((l, i) => l.d < LONGE && i % perto.length === k) })),
      ...longe.map((forma, k) => ({ forma, onde: lugares.filter((l, i) => l.d >= LONGE && i % longe.length === k) })),
    ].map(g => ({ ...g, frente, onde: g.onde.filter(l => naFrente(l) === frente) })));
    for (const { forma, onde, frente } of grupos) {
      plantar(
        frente ? this.#tapa : this.#copas, forma, folha,
        onde.map(({ x, z, d, sobe }) => {
          // Uma ou outra fura o tapete, mais fina.
          const agulha = !sobe && d > 17 && s.valor() < 0.13;
          const largo = (agulha ? s.entre(2.2, 3) : s.entre(3.2, 4.8)) * misturar(1, 2.3, degrau(50, 300, d));
          const alto = agulha ? s.entre(17, 21) : s.entre(12, 17);
          const topo = TOPO + misturar(-1.6, 4.6, degrau(9, 34, d)) + (sobe ?? 0) + s.entre(-2.6, 1.8) + (agulha ? s.entre(3, 7) : 0) + (0.35 + fractal(x * 0.01, z * 0.01, 3, 4)) * 16 * degrau(20, 160, d);
          const claro = s.entre(0.66, 1.12) * misturar(1, 0.8, degrau(60, 300, d));
          return {
            x, z, y: chao + topo - alto, giro: s.entre(0, TAU), escala: [largo, alto, largo] as [number, number, number],
            cor: new Color(claro * s.entre(0.7, 1), claro, claro * s.entre(1, 1.3)),
          };
        }),
        { sombra: false, recebe: false },
      );
    }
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
  const cores = ['#3f5c58', '#566f78', '#7288a4'];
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

