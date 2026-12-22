import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import { TAU, degrau, limitar, misturar } from '../../motor/contas';
import { Sorteio, fractal, ruido } from '../../motor/sorteio';
import {
  Molde, costurar, criarCapim, criarCopa, criarCopaCheia, criarMoita, criarPedra, criarSamambaia, criarTronco, tomDaCasca,
} from './arvores';
import { type Arvore, BOCA, LONGE, MATA, type Mapa, type Mata, TIPOS_DE_ARVORE } from './mapa';
import { type Texturas, material, materialDeFolha, materialDoChao } from './materiais';

/** Metros de Z por bloco: cada bloco some inteiro quando sai da tela. */
const BLOCO = 26;
const CIMA = new Vector3(0, 1, 0);

interface Peca {
  x: number;
  y: number;
  z: number;
  giro: number;
  escala: [number, number, number];
  cor?: Color;
  /** Inclina a peça para acompanhar o chão. */
  inclina?: Quaternion;
}

/** Instâncias repartidas em blocos de Z. */
export function plantar(
  grupo: Group,
  geometria: BufferGeometry,
  mat: Material,
  pecas: readonly Peca[],
  { sombra = true, recebe = true }: { sombra?: boolean; recebe?: boolean } = {},
): void {
  const blocos = new Map<number, Peca[]>();
  for (const p of pecas) {
    const k = Math.floor(p.z / BLOCO);
    const lista = blocos.get(k);
    if (lista) lista.push(p);
    else blocos.set(k, [p]);
  }
  const m = new Matrix4();
  const q = new Quaternion();
  for (const lista of blocos.values()) {
    const malha = new InstancedMesh(geometria, mat, lista.length);
    lista.forEach((p, i) => {
      q.setFromAxisAngle(CIMA, p.giro);
      if (p.inclina) q.premultiply(p.inclina);
      malha.setMatrixAt(i, m.compose(new Vector3(p.x, p.y, p.z), q, new Vector3(...p.escala)));
      if (p.cor) malha.setColorAt(i, p.cor);
    });
    malha.castShadow = sombra;
    malha.receiveShadow = recebe;
    grupo.add(malha);
  }
}

export interface Matas {
  primeira: Group;
  segunda: Group;
}

export function criarMatas(mapa: Mapa, t: Texturas): Matas {
  const casca = material({ map: t.casca, normalMap: t.casca_relevo, color: new Color(1.02, 1.24, 0.8), vertexColors: true, shininess: 8, specular: '#140c06' });
  casca.normalScale.set(1.5, 1.5);
  const pedra = material({ map: t.pedra, normalMap: t.pedra_relevo, vertexColors: true, triplanar: 1.9, shininess: 14, specular: '#1c1b18' });
  const chao = materialDoChao(t);
  const copa = materialDeFolha(t.ramos, '#8fd6bc', 0);
  const muda = materialDeFolha(t.ramos, '#79c8c0', 0);
  const moita = materialDeFolha(t.tufo, '#a8d89a', 0.03, 0.4);
  const samambaia = materialDeFolha(t.samambaia, '#d6f0a8', 0.03, 0.4);
  const capim = materialDeFolha(t.capim, '#d8e08c', 0.05, 0.35);
  const parede = material({ map: t.parede, color: '#a5cfc8', shininess: 1, side: DoubleSide });

  const troncos = Array.from({ length: TIPOS_DE_ARVORE }, (_, i) => criarTronco(i));
  const troncosDeLonge = Array.from({ length: TIPOS_DE_ARVORE }, (_, i) => criarTronco(i, true));
  const copas = [criarCopa(1, 120), criarCopa(2, 120)];
  const mudas = [criarCopa(5, 130, { tamanho: 0.7 }), criarCopa(6, 130, { tamanho: 0.7 })];
  const moitas = [criarMoita(1, 24), criarMoita(2, 24)];
  const samambaias = [criarSamambaia(3, 11), criarSamambaia(4, 9)];
  const capins = [criarCapim(0), criarCapim(1), criarCapim(3)];
  const pedras = [0, 1, 2, 3].map(i => criarPedra(i + 1));

  const plantarMata = (qual: Mata): Group => {
    const grupo = new Group();
    grupo.name = `mata_${qual}`;
    const s = new Sorteio(mapa.semente * 3 + (qual === 'primeira' ? 1 : 2));
    const [z0, z1] = qual === 'primeira' ? [-34, BOCA - 1.6] : [mapa.saida.z - 2.6, mapa.saida.z + LONGE.fim + 70];
    grupo.add(criarChao(mapa, chao, z0, z1));

    // Em volta da árvore que se escala as outras são mais baixas: lá de cima se vê a copa delas.
    const postas = qual === 'primeira' ? [...mapa.arvores.primeira, ...fecharAtras(mapa, s)] : mapa.arvores.segunda;
    const arvores = postas.filter(a => a !== mapa.gigante).map(a => {
      const baixa = qual === 'segunda' ? misturar(0.5, 0.62, degrau(95, 125, Math.hypot(a.x - mapa.gigante.x, a.z - mapa.gigante.z))) : 1;
      return { ...a, escala: a.escala * baixa };
    });
    for (let tipo = 0; tipo < TIPOS_DE_ARVORE; tipo++) {
      const [perto, longe]: [Peca[], Peca[]] = [[], []];
      for (const a of arvores) {
        if (a.tipo !== tipo) continue;
        const peca: Peca = {
          x: a.x, y: mapa.altura(a.x, a.z) - 0.12, z: a.z, giro: a.giro, escala: [a.raio, a.escala, a.raio],
          cor: tomDaCasca(a.tom, new Color()),
        };
        (Math.abs(mapa.desvio(a.x, a.z)) < 24 ? perto : longe).push(peca);
      }
      plantar(grupo, troncos[tipo]!, casca, perto);
      plantar(grupo, troncosDeLonge[tipo]!, casca, longe);
    }
    // Copa alta das sequoias: começa bem acima da câmera.
    [0, 1].forEach(k => {
      const pecas = arvores
        .filter((_, i) => i % 2 === k)
        .map(a => {
          const claro = misturar(0.75, 1.1, a.tom);
          const largo = 2.6 + a.raio * 1.5;
          return {
            x: a.x, y: mapa.altura(a.x, a.z) + 17 * a.escala, z: a.z, giro: a.giro * 3, escala: [largo, 25 * a.escala, largo] as [number, number, number],
            cor: new Color(claro, claro, claro * 1.05),
          };
        });
      plantar(grupo, copas[k]!, copa, pecas, { sombra: false });
    });

    // Coníferas novas entre os troncos: é o azulado que se vê ao fundo no clipe.
    const novas: [Peca[], Peca[]] = [[], []];
    for (let i = 0; i < (z1 - z0) * 1.5; i++) {
      const z = s.entre(z0, z1);
      const u = s.entre(17, MATA + 4) * (s.chance(0.5) ? 1 : -1);
      const x = mapa.centro(z) + u;
      if (Math.hypot(x - mapa.cabana.x, z - mapa.cabana.z) < 13) continue;
      if (mapa.arvores[qual].some(a => Math.hypot(a.x - x, a.z - z) < a.raio + 1.5)) continue;
      const alto = s.entre(6, 17) * misturar(0.7, 1.15, degrau(18, 45, Math.abs(u)));
      const claro = s.entre(0.6, 1.1);
      novas[i % 2]!.push({
        x, y: mapa.altura(x, z) - 0.3, z, giro: s.entre(0, TAU), escala: [alto * 0.27, alto, alto * 0.27],
        cor: new Color(claro * s.entre(0.8, 1.1), claro, claro * s.entre(0.95, 1.2)),
      });
    }
    novas.forEach((pecas, i) => plantar(grupo, mudas[i]!, muda, pecas, { sombra: false }));

    const pe = (x: number, z: number, fundo: number) => mapa.altura(x, z) - fundo;
    const verdes = (tipo: string, tom: number): Color => {
      const claro = misturar(0.62, 1.12, tom);
      return tipo === 'moita'
        ? new Color(claro * misturar(0.72, 1.05, (tom * 5) % 1), claro, claro * misturar(0.7, 1, (tom * 11) % 1))
        : new Color(claro * misturar(0.85, 1.15, (tom * 5) % 1), claro, claro * 0.85);
    };
    const inclinar = (x: number, z: number) => {
      const n = new Vector3(mapa.altura(x - 0.5, z) - mapa.altura(x + 0.5, z), 1, mapa.altura(x, z - 0.5) - mapa.altura(x, z + 0.5)).normalize();
      return new Quaternion().setFromUnitVectors(CIMA, n);
    };
    for (const [tipo, formas, mat, sombra] of [
      ['moita', moitas, moita, true], ['samambaia', samambaias, samambaia, true], ['capim', capins, capim, false],
    ] as const) {
      formas.forEach((forma, k) => {
        const pecas = mapa.moitas[qual]
          .filter((mm, i) => mm.tipo === tipo && i % formas.length === k)
          .map(mm => {
            const e = mm.escala * (tipo === 'capim' ? 0.85 : 1);
            const l = tipo === 'moita' ? e * 1.12 : e;
            return {
              x: mm.x, y: pe(mm.x, mm.z, 0.05), z: mm.z, giro: mm.giro, escala: [l, e, l] as [number, number, number],
              cor: verdes(tipo, mm.tom), inclina: inclinar(mm.x, mm.z),
            };
          });
        plantar(grupo, forma, mat, pecas, { sombra });
      });
    }

    pedras.forEach((forma, k) => {
      const pecas = mapa.pedras[qual].filter(p => p.tipo === k).map(p => {
        const claro = misturar(0.85, 1.15, (p.giro * 3) % 1);
        return {
          x: p.x, y: pe(p.x, p.z, p.raio * 0.12), z: p.z, giro: p.giro, escala: [p.raio * 1.05, p.raio * p.achatada * 1.12, p.raio * 1.05] as [number, number, number],
          cor: new Color(claro * 1.05, claro, claro * 0.92),
        };
      });
      plantar(grupo, forma, pedra, pecas);
    });

    for (const tora of mapa.toras) if (mapa.mata(tora.z1) === qual) grupo.add(new Mesh(criarTora(mapa, tora), casca));
    grupo.children.forEach(c => {
      if (c instanceof Mesh && !(c instanceof InstancedMesh)) c.castShadow = c.receiveShadow = true;
    });
    grupo.add(qual === 'primeira' ? criarParede(mapa, parede, z0 - 6, z1, 20, true) : criarParede(mapa, parede, z0, z1 + 6, 9, false));
    if (qual === 'segunda') grupo.add(...criarGigante(mapa, casca, copa));
    return grupo;
  };
  return { primeira: plantarMata('primeira'), segunda: plantarMata('segunda') };
}

function criarChao(mapa: Mapa, mat: Material, z0: number, z1: number): Mesh {
  const m = new Molde();
  const seco: number[] = [];
  // Mais fino perto da trilha, onde os pés tocam.
  const colunas: number[] = [];
  for (let i = -46; i <= 46; i++) colunas.push(Math.sign(i) * (Math.abs(i) * 0.42 + Math.max(0, Math.abs(i) - 24) ** 1.75 * 0.23));
  const linhas = Math.round((z1 - z0) / 0.6);
  for (let j = 0; j <= linhas; j++) {
    const z = misturar(z0, z1, j / linhas);
    const c = mapa.centro(z);
    for (const u of colunas) {
      const x = c - u;
      const y = mapa.altura(x, z);
      const amplo = 0.5 + fractal(x * 0.06, z * 0.06, 3, 33);
      const claro = limitar(misturar(0.72, 1.35, amplo) + ruido(x * 0.7, z * 0.7, 8) * 0.12, 0.4, 1.5);
      m.ponto(x, y, z, x / 3.1, z / 3.1, [claro * misturar(1.05, 0.9, amplo), claro, claro * 0.9]);
      // A trilha é batida; o resto alterna musgo e folha seca.
      const batida = 0.62 * (1 - degrau(0.7, 2.6, Math.abs(u + ruido(z * 0.3, 3, 2) * 0.8)));
      seco.push(limitar(batida + fractal(x * 0.09 + 40, z * 0.09, 3, 12) * 0.9 + 0.12, 0, 1));
    }
  }
  m.grade(0, colunas.length, linhas + 1);
  const g = m.geometria();
  g.setAttribute('seco', new BufferAttribute(new Float32Array(seco), 1));
  const chao = new Mesh(g, mat);
  chao.name = 'chao';
  return chao;
}

/** Tronco caído, com musgo em cima e as pontas quebradas. */
function criarTora(mapa: Mapa, t: { x1: number; z1: number; x2: number; z2: number; raio: number }): BufferGeometry {
  const m = new Molde();
  const comp = Math.hypot(t.x2 - t.x1, t.z2 - t.z1);
  const partes = Math.ceil(comp / 0.5);
  const VOLTAS = 20;
  const eixo = new Vector3(t.x2 - t.x1, 0, t.z2 - t.z1).normalize();
  const lado = new Vector3(-eixo.z, 0, eixo.x);
  const semente = Math.round(t.x1 * 10);
  for (let j = -1; j <= partes + 1; j++) {
    const k = limitar(j / partes, 0, 1);
    const [x, z] = [misturar(t.x1, t.x2, k), misturar(t.z1, t.z2, k)];
    const y = mapa.altura(x, z) + t.raio * 0.8;
    const tampa = j < 0 || j > partes;
    for (let i = 0; i <= VOLTAS; i++) {
      const a = (i / VOLTAS) * TAU;
      const r = tampa ? 0.02 : t.raio * (1 + 0.1 * ruido(Math.cos(a) * 2 + k * comp * 0.7, Math.sin(a) * 2, semente) - 0.05 * Math.abs(Math.sin(a * 4)));
      const ponta = !tampa && (j === 0 || j === partes) ? (j ? 1 : -1) * 0.3 * ruido(a * 2.2, 4, semente) : 0;
      const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
      const musgo = limitar(Math.sin(a) * 1.1 - 0.15 + ruido(k * comp * 1.4, Math.cos(a) * 3, 5) * 0.6, 0, 1);
      const claro = misturar(0.5, 0.95, degrau(-0.7, 0.4, Math.sin(a)));
      m.ponto(
        x + lado.x * c + eixo.x * ponta, y + s, z + lado.z * c + eixo.z * ponta,
        tampa ? 0.5 : i / VOLTAS, k * comp * 0.24,
        tampa ? [0.5, 0.42, 0.34] : [claro * misturar(0.9, 0.38, musgo), claro * misturar(0.85, 0.95, musgo), claro * misturar(0.8, 0.5, musgo)],
      );
    }
  }
  m.grade(0, VOLTAS + 1, partes + 3, true);
  return costurar(m.geometria());
}

/** Atrás de onde se começa ninguém anda: troncos fecham o fundo da cena de abertura. */
function fecharAtras(mapa: Mapa, s: Sorteio): Arvore[] {
  const atras: Arvore[] = [];
  for (let i = 0; i < 260 && atras.length < 34; i++) {
    const z = s.entre(-32, -10);
    const x = mapa.centro(z) + s.entre(-20, 20);
    const raio = s.entre(1, 2);
    if ([...mapa.arvores.primeira, ...atras].some(a => Math.hypot(a.x - x, a.z - z) < a.raio + raio + 1.1)) continue;
    atras.push({ x, z, raio, topo: Infinity, tipo: s.inteiro(0, TIPOS_DE_ARVORE - 1), giro: s.entre(0, TAU), escala: s.entre(0.9, 1.15), tom: s.valor() });
  }
  return atras;
}

/** Fecha o horizonte atrás das coníferas novas. Fica aberta do lado da mina, onde o paredão de pedra fecha. */
function criarParede(mapa: Mapa, mat: Material, z0: number, z1: number, alto: number, abreNoFim: boolean): Mesh {
  const m = new Molde();
  const pontos: [number, number][] = [];
  for (let z = z0; z <= z1; z += 8) pontos.push([mapa.centro(z) + MATA + 5, z]);
  const outro = pontos.map(([x, z]): [number, number] => [x - 2 * (MATA + 5), z]).reverse();
  const cantos = abreNoFim ? [...outro, ...pontos] : [...pontos, ...outro];
  let andou = 0;
  let colunas = 0;
  cantos.forEach(([x1, z1], i) => {
    const [x0, z0] = cantos[i - 1] ?? [x1, z1];
    const comprimento = Math.hypot(x1 - x0, z1 - z0);
    const partes = Math.max(1, Math.round(comprimento / 1.6));
    for (let k = 1; k <= partes; k++, colunas++) {
      const [x, z] = [misturar(x0, x1, k / partes), misturar(z0, z1, k / partes)];
      andou += comprimento / partes;
      const baixo = mapa.altura(mapa.centro(z), z);
      // Recorte de pontas de conífera: uma linha reta contra o céu entregaria o cenário.
      const ponta = (colunas % 2 ? 2.6 : 0) + 3.2 * ruido(colunas * 0.37, 3, 14);
      // Desce até o chão do meio: nas pontas a parede cruza a trilha, bem abaixo das encostas.
      m.ponto(x, baixo - 3, z, andou / 30, 0, [0.5, 0.5, 0.5]);
      m.ponto(x, Math.max(baixo + 9, mapa.altura(x, z)) + alto + ponta, z, andou / 30, 1, [1, 1, 1]);
    }
  });
  m.grade(0, 2, colunas, true);
  const malha = new Mesh(m.geometria(), mat);
  malha.name = 'parede';
  return malha;
}

/** A árvore que se escala: tronco com mais detalhe e a copa em que se sai lá em cima. */
function criarGigante(mapa: Mapa, casca: Material, copa: Material): (Mesh | Group)[] {
  const { gigante } = mapa;
  const base = mapa.altura(gigante.x, gigante.z);
  const tronco = new Mesh(criarTronco(0, false, true), casca);
  tronco.position.set(gigante.x, base, gigante.z);
  tronco.castShadow = tronco.receiveShadow = true;
  tronco.name = 'gigante';
  const grupo = new Group();
  // Galhos cheios só do outro lado: a face por onde se sobe fica livre.
  const galhos: Peca[] = [[1.75, 18.5, 1.7], [2.7, 20.6, 1.9], [-2.2, 19.4, 1.8], [-1.7, 22.3, 1.5], [2.1, 23.2, 1.5], [-2.9, 23.6, 1.6]].map(([a, h, largo], i) => ({
    x: gigante.x - Math.sin(a!) * 1.9, y: base + h!, z: gigante.z - Math.cos(a!) * 1.9, giro: i * 1.7,
    escala: [largo!, 2.5, largo!], cor: new Color(1, 1, 1),
  }));
  plantar(grupo, criarCopaCheia(31, 46, { ponta: 0.45, tufo: 0.62, folhas: 7, miolo: false }), copa, galhos, { sombra: false });
  return [tronco, grupo];
}

