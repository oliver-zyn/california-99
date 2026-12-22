import { BufferAttribute, type BufferGeometry, Color, CylinderGeometry, Group, type Material, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { PASSO } from '../../motor/laco';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import { Molde, costurar, criarConifera, porGalho, tomDaCasca } from './arvores';
import { type Escalada, QUEDA_LIVRE, TOPO, raioDaGigante } from './escalada';
import { type Mapa, noMorro } from './mapa';
import { COR_DA_COPA, plantar } from './mata';
import { criarMorro } from './morro';
import { type Texturas, material, materialDeGalho } from './materiais';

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
    const copa = materialDeGalho(t.galho, COR_DA_COPA);
    this.#criarTocos(escalada, casca);
    this.#criarCopas(copa, casca);
    this.#copas.add(criarSerras(mapa), this.#tapa);
    this.#morro = criarMorro(mapa, t);
    const [madeira, folhas] = criarGalhoQueCai();
    for (let i = 0; i < GALHOS; i++) {
      const g = new Group();
      g.name = 'galho_que_cai';
      g.rotation.order = 'YXZ';
      g.add(new Mesh(madeira, casca), new Mesh(folhas, copa));
      for (const parte of g.children) parte.castShadow = true;
      g.visible = false;
      this.#galhos.push(g);
      this.raiz.add(g);
    }
    this.raiz.add(this.#copas, this.#morro);
  }

  /** `copas`: a câmera já está na altura delas. `morro`: a encosta cortada tomou o lugar das que a tapavam. */
  desenhar(escalada: Escalada, copas: boolean, tapa: boolean, morro: boolean, alfa = 1): void {
    this.#copas.visible = copas;
    this.#tapa.visible = tapa;
    this.#morro.visible = morro;
    const { gigante } = this.mapa;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    this.#galhos.forEach((g, i) => {
      const q = escalada.quedas[i];
      g.visible = q !== undefined;
      if (!q) return;
      const solto = q.aviso <= 0;
      // O passo anterior estava mais alto: sem isto ele desceria aos saltos numa tela rápida.
      const falta = solto ? (1 - alfa) * PASSO : 0;
      const h = q.h + q.velocidade * falta;
      const caiu = Math.max(0, q.velocidade / QUEDA_LIVRE - falta);
      // Preso, a base entra na casca; solto, ele se afasta e a ponta despenca primeiro.
      const r = raioDaGigante(h) - 0.08 + Math.min(0.75, caiu * 1.6);
      g.position.set(gigante.x - Math.sin(q.a) * r, chao + h, gigante.z - Math.cos(q.a) * r);
      const treme = solto ? 0 : Math.sin(q.aviso * 70) * 0.05;
      const lado = i % 2 ? 1 : -1;
      g.rotation.set(-0.3 + treme + caiu * 2.4, q.a + Math.PI + lado * (0.3 + caiu * 0.5), lado * caiu * 1.8);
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

  #criarCopas(folha: Material, casca: Material): void {
    const { gigante } = this.mapa;
    const chao = this.mapa.altura(gigante.x, gigante.z);
    const s = new Sorteio(this.mapa.semente + 900);
    // De perto, galhos com raminhos; ao longe, as mesmas árvores com menos e mais largos.
    const perto = [
      criarConifera(21, { galhos: 66, alto: 15, raio: 5, ponta: 0.66, ramos: 1 }),
      criarConifera(22, { galhos: 62, alto: 13, raio: 5.6, ponta: 0.5, ramos: 1 }),
      criarConifera(23, { galhos: 58, alto: 17, raio: 4.2, ponta: 0.8, ramos: 1 }),
    ];
    const longe = [
      criarConifera(24, { galhos: 34, alto: 15, raio: 5.6, ponta: 0.62, ramos: 0 }),
      criarConifera(25, { galhos: 32, alto: 13, raio: 6.2, ponta: 0.5, ramos: 0 }),
    ];
    const lugares: { x: number; z: number; d: number; sobe?: number }[] = [];
    // Do mais perto ao mais longe, cada vez mais espaçadas e largas.
    for (let i = 0; i < 1500; i++) {
      const k = Math.sqrt((i + 0.5) / 1500);
      const d = misturar(11.5, 330, k ** 1.3);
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
      const pecas = onde.map(({ x, z, d, sobe }) => {
        // Uma ou outra fura o tapete, mais fina.
        const agulha = !sobe && d > 17 && s.valor() < 0.06;
        const largo = (agulha ? s.entre(0.6, 0.75) : s.entre(0.85, 1.2)) * misturar(1, 2, degrau(50, 300, d));
        const alto = (agulha ? s.entre(1.1, 1.35) : s.entre(0.85, 1.15)) * misturar(1, 1.3, degrau(50, 300, d));
        const topo = TOPO + misturar(-1.6, 4.6, degrau(9, 34, d)) + (sobe ?? 0) + s.entre(-2.6, 1.8) + (agulha ? s.entre(3, 7) : 0) + (0.35 + fractal(x * 0.01, z * 0.01, 3, 4)) * 16 * degrau(20, 160, d);
        const claro = s.entre(0.66, 1.12) * misturar(1, 0.8, degrau(60, 300, d));
        const velho = s.valor() ** 2;
        return {
          x, z, y: chao + topo - alto * 15, giro: s.entre(0, TAU), escala: [largo, alto, largo] as [number, number, number],
          // Do azulado ao verde-oliva.
          cor: new Color(claro * misturar(0.78, 1.25, velho), claro, claro * misturar(1.12, 0.62, velho)),
        };
      });
      const lugar = frente ? this.#tapa : this.#copas;
      plantar(lugar, forma.folhas, folha, pecas, { sombra: false, recebe: false });
      plantar(lugar, forma.tronco, casca, pecas.map(p => ({ ...p, cor: tomDaCasca(s.valor(), new Color()) })), { sombra: false, recebe: false });
    }
  }
}

/** Galho vivo que estala e despenca, com a base na origem e a ponta em +Z: a madeira afina e as folhas saem dela. */
function criarGalhoQueCai(): [BufferGeometry, BufferGeometry] {
  const comprido = 2.1;
  const madeira = new Molde();
  const [VOLTAS, PARTES] = [9, 8];
  for (let j = 0; j <= PARTES; j++) {
    const t = j / PARTES;
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      const r = 0.085 * (1 - t) ** 0.8 * (1 + 0.5 * Math.exp(-t * 14)) + 0.004;
      // Na base, a madeira rasgada: clara e em lascas.
      const lasca = j ? 0 : -0.3 * Math.abs(ruido(a * 1.9, 3, 12));
      const claro = j ? 0.8 : 1.9;
      madeira.ponto(Math.cos(a) * r, Math.sin(a) * r + 0.12 * t * (1 - t), t * comprido + lasca, i / VOLTAS / 2, t * 0.5, [claro, claro * 0.9, claro * 0.7]);
    }
  }
  madeira.grade(0, VOLTAS + 1, PARTES + 1);
  const folhas = new Molde();
  const s = new Sorteio(9);
  for (let i = 0; i < 11; i++) {
    const t = misturar(0.16, 0.92, i / 10);
    porGalho(folhas, s, {
      pe: new Vector3(0, 0.12 * t * (1 - t), t * comprido), rumo: i === 10 ? 0 : (i % 2 ? 1 : -1) * s.entre(0.5, 1), comprido: misturar(1.15, 0.6, t),
      sobe: s.entre(-0.1, 0.4), cai: 0.6, luz: [0.55, 1.05], ramos: 1,
    });
  }
  return [costurar(madeira.geometria()), folhas.geometria()];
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

