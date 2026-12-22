import {
  AdditiveBlending, Color, Fog, Group, type Object3D, HemisphereLight, type Material, type Mesh, type PerspectiveCamera, Quaternion, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { aproximar, degrau, limitar, misturar } from '../../motor/contas';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Discos } from '../../motor/efeitos/particulas';
import { Sol } from '../../motor/luz';
import { type Modelo, carregarModelo } from '../../motor/modelos';
import type { Personagem } from '../../motor/personagem';
import { Sorteio } from '../../motor/sorteio';
import { Alto } from './alto';
import { criarCabana } from './cabana';
import type { Carrinho } from './carrinho';
import { type Escalada, TOPO } from './escalada';
import type { Turma } from './lenhadores';
import { Fera } from './fera';
import { Moradora, Serrador } from './gente';
import { BOCA, LONGE, type Mapa } from './mapa';
import { type Matas, criarMatas } from './mata';
import { COR_DO_SOL, SOL, ajustar, carregarTexturas, comum, pintarManchas, semTela } from './materiais';
import { type Mina, criarCarrinho, criarMina, iluminarQuemAnda, pintarHalo } from './mina';
import type { Urso } from './urso';

export interface Vivos {
  urso: Urso;
  turma: Turma;
  escalada: Escalada;
  carrinho: Carrinho;
}

interface Clima {
  nevoa: string;
  perto: number;
  longe: number;
  ceu: string;
  chao: string;
  ambiente: number;
  sol: number;
}

const CLIMAS = {
  mata: { nevoa: '#173a38', perto: 16, longe: 88, ceu: '#9cc4b4', chao: '#5a5230', ambiente: 0.95, sol: 1.6 },
  mina: { nevoa: '#0c0a09', perto: 14, longe: 62, ceu: '#6c7078', chao: '#3c3632', ambiente: 0.7, sol: 1.6 },
  alto: { nevoa: '#4a6fa0', perto: 60, longe: 430, ceu: '#93a8d8', chao: '#24443c', ambiente: 0.95, sol: 1.3 },
} satisfies Record<string, Clima>;

/** Tudo o que se vê na fase. Não decide nada: só mostra o que a lógica manda. */
export class Cenario {
  readonly raiz = new Group();
  readonly nevoa = new Fog(CLIMAS.mata.nevoa, 16, 88);
  readonly #sol = new Sol({ direcao: SOL, cor: COR_DO_SOL, sombra: 52, forca: 1.25 });
  readonly #ambiente = new HemisphereLight('#ffffff', '#ffffff', 1);
  readonly #folhas = new Discos(260, '#6b5a2a');
  readonly #faiscas = new Discos(420, '#ffc25a', true);
  readonly #sorteio = new Sorteio(5);
  #ceu!: Ceu;
  #matas!: Matas;
  #mina!: Mina;
  #alto!: Alto;
  /** Luz vermelha que pisca em cima do próximo perigo da mina. */
  #farol!: Sprite;
  #carrinho!: Group;
  #fera: Fera | null = null;
  readonly #serradores: Serrador[] = [];
  #moradora: Moradora | null = null;
  readonly #desfazer: (() => void)[] = [];
  readonly #paredes: Object3D[] = [];
  #quadros = 0;
  #solto: { velocidade: Vector3; eixo: Vector3; giro: number } | null = null;
  #pesos = { mina: 0, alto: 0 };
  #foco = new Vector3();
  readonly #v = new Vector3();
  readonly #cor = new Color();

  constructor(
    readonly mapa: Mapa,
    readonly personagem: Personagem,
    private readonly escalada: Escalada,
  ) {}

  async carregar(progresso: (parte: number) => void): Promise<void> {
    let prontas = 0;
    const t = await carregarTexturas(() => progresso((++prontas / 16) * 0.6));
    comum.mancha.value = pintarManchas();
    comum.dentro.value = [BOCA - 2, this.mapa.saida.z - 1];
    comum.tempo.value = 0;
    comum.lampada.value.set(0, 0, 0);
    this.#matas = criarMatas(this.mapa, t);
    for (const mata of [this.#matas.primeira, this.#matas.segunda]) this.#paredes.push(...mata.children.filter(c => c.name === 'parede'));
    progresso(0.8);
    this.#mina = criarMina(this.mapa, t);
    this.#matas.segunda.add(criarCabana(this.mapa, t));
    this.#carrinho = criarCarrinho(t);
    this.#farol = new Sprite(new SpriteMaterial({ map: pintarHalo(), color: '#ff3418', blending: AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    this.#alto = new Alto(this.mapa, this.escalada, t);
    this.#ceu = criarCeu({ topo: '#3b3f9c', horizonte: '#8aa0dc', nuvem: '#e8e4ff', sombraDaNuvem: '#7c86cc', cobertura: 0.42, sol: SOL, corDoSol: COR_DO_SOL });
    this.#vestir(this.personagem.raiz, 0.3);
    this.#faiscas.gravidade = -9;
    // A copa deixa passar um pouco: sombra cheia apagaria a trilha inteira.
    this.#sol.shadow.intensity = 0.8;
    this.raiz.add(
      this.#ceu, this.#sol, this.#sol.target, this.#ambiente, this.#matas.primeira, this.#matas.segunda,
      this.#mina.raiz, this.#farol, this.#carrinho, this.#alto.raiz, this.#folhas, this.#faiscas,
    );
    progresso(0.9);
    if (!semTela) await this.#povoar();
    progresso(0.98);
  }

  async #povoar(): Promise<void> {
    const [urso, lenhador, moradora, serra, animacoes] = await Promise.all(
      ['floresta/urso.glb', 'floresta/lenhador.glb', 'floresta/moradora.glb', 'floresta/motosserra.glb', 'personagens/animacoes.glb'].map(carregarModelo),
    ) as [Modelo, Modelo, Modelo, Modelo, Modelo];
    this.#fera = new Fera(this.mapa, urso);
    for (let i = 0; i < 6; i++) this.#serradores.push(new Serrador(lenhador, animacoes, serra, i));
    this.#moradora = new Moradora(this.mapa, moradora, animacoes);
    this.raiz.add(this.#fera.raiz, ...this.#serradores.map(s => s.raiz), this.#moradora.raiz);
  }

  /** O personagem é do motor: troca só o material por uma cópia que recebe a luz da mata. */
  #vestir(raiz: Group, preenche: number): void {
    const copias = new Map<Material, Material>();
    raiz.traverse(o => {
      const malha = o as Mesh;
      if (!malha.isMesh) return;
      const trocar = (m: Material): Material => {
        let copia = copias.get(m);
        if (!copia) {
          copia = m.clone();
          copia.userData = {};
          ajustar(copia, { preenche });
          copias.set(m, copia);
        }
        return copia;
      };
      const original = malha.material;
      malha.material = Array.isArray(original) ? original.map(trocar) : trocar(original);
      this.#desfazer.push(() => {
        malha.material = original;
      });
    });
    this.#desfazer.push(() => copias.forEach(m => m.dispose()));
  }

  levantarFolhas(p: Vector3, n: number): void {
    for (let i = 0; i < n; i++) {
      this.#folhas.emitir({ posicao: p, velocidade: this.#v.set(0, 1.6, 0), espalhar: 2, vida: 0.7, tamanho: this.#sorteio.entre(0.03, 0.09), alfa: 0.8 });
    }
  }

  faiscar(p: Vector3, rumo: number, n: number): void {
    const atras = new Vector3(-Math.sin(rumo) * 4, 1.6, -Math.cos(rumo) * 4);
    for (let i = 0; i < n; i++) {
      const lado = i % 2 ? 0.46 : -0.46;
      this.#v.set(p.x - Math.cos(rumo) * lado, p.y + 0.05, p.z + Math.sin(rumo) * lado);
      this.#faiscas.emitir({ posicao: this.#v, velocidade: atras, espalhar: 2.6, vida: 0.45, tamanho: 0.035, alfa: 1 });
    }
  }

  acenar(): void {
    this.#moradora?.acenar();
  }
  /** O carrinho bate no fim da linha e passa rodando por cima do jogador. */
  empinar(p: Vector3, rumo: number): void {
    this.#solto = {
      velocidade: new Vector3(Math.sin(rumo) * 11 - 2.4, 9.4, Math.cos(rumo) * 11),
      eixo: new Vector3(1, 0.25, 0.3).normalize(),
      giro: 6.2,
    };
    this.#carrinho.position.copy(p);
  }


  porCarrinho(p: Vector3, q: Quaternion, _s: number): void {
    if (this.#solto) return;
    this.#carrinho.position.copy(p);
    this.#carrinho.quaternion.copy(q);
  }

  passo(_dt: number, v: Vivos): void {
    this.#fera?.passo(v.urso);
    this.#serradores.forEach((s, i) => s.passo(v.turma.todos[i]!));
  }

  desenhar(alfa: number, dt: number, camera: PerspectiveCamera, visto: Vector3, momento: string, v: Vivos): void {
    comum.tempo.value += dt;
    const { mapa } = this;
    const naMina = momento === 'mina' || momento === 'capotou';
    const olho = camera.position;
    // Dentro da mina o clima é o de onde a câmera está, não o do momento.
    const dentro = naMina || momento === 'embarque' || momento === 'voo'
      ? degrau(BOCA - 4, BOCA + 8, olho.z) * (1 - degrau(mapa.saida.z - 9, mapa.saida.z + 1, olho.z))
      : 0;
    this.#pesos.mina = dentro;
    const subiu = momento === 'topo' ? 1 : momento === 'escalada' ? degrau(TOPO * 0.55, TOPO, v.escalada.h) : 0;
    this.#pesos.alto = aproximar(this.#pesos.alto, subiu, 3, dt);
    this.#aplicarClima();

    const base = mapa.altura(mapa.gigante.x, mapa.gigante.z);
    comum.acimaDaCopa.value = momento === 'topo' || momento === 'escalada' ? base + TOPO - 2 : 1e6;
    const segunda = visto.z > mapa.saida.z - 70 && (naMina || momento === 'voo' || momento === 'mata' || momento === 'escalada' || momento === 'topo');
    const aquece = this.#quadros++ < 3;
    this.#matas.primeira.visible = aquece || visto.z < BOCA + 55;
    this.#matas.segunda.visible = aquece || segunda;
    this.#mina.raiz.visible = aquece || (visto.z > 70 && visto.z < mapa.saida.z + 60);
    this.#alto.raiz.visible = aquece || momento === 'escalada' || momento === 'topo' || (segunda && visto.z > mapa.saida.z + 90);
    this.#alto.desenhar(v.escalada, aquece ? 1 : momento === 'topo' || momento === 'escalada' ? limitar(v.escalada.h - 8, 0, 1) : 0);
    this.#ceu.visible = dentro < 1;
    // De cima, a parede que fecha o horizonte apareceria como um muro atrás das copas.
    for (const p of this.#paredes) p.visible = aquece || !((momento === 'escalada' || momento === 'topo') && v.escalada.h > 8);

    this.#foco.copy(visto).addScaledVector(camera.getWorldDirection(this.#v).setY(0).normalize(), 15);
    this.#sol.seguir(this.#foco);
    if (naMina || momento === 'embarque') iluminarQuemAnda(this.#mina.lampadas, visto, 1.1);
    else comum.lampada.value.set(0, 0, 0);
    if (this.#fera) {
      this.#fera.raiz.visible = aquece || (momento === 'mata' && !segunda) || momento === 'embarque' || momento === 'abertura';
      if (this.#fera.raiz.visible) this.#fera.desenhar(alfa, dt, v.urso);
    }
    const naClareira = segunda && visto.z > mapa.saida.z + LONGE.cabana + 20;
    this.#serradores.forEach((s, i) => {
      s.raiz.visible = aquece || (naClareira && momento !== 'topo');
      if (s.raiz.visible) s.desenhar(alfa, dt, v.turma.todos[i]!);
    });
    if (this.#moradora) {
      this.#moradora.raiz.visible = aquece || (segunda && visto.z < mapa.saida.z + LONGE.cabana + 40);
      if (this.#moradora.raiz.visible) this.#moradora.desenhar(dt, visto);
    }
    this.#avisar(v.carrinho, naMina);
    this.#rolarCarrinho(dt);
    this.#folhas.atualizar(dt);
    this.#faiscas.atualizar(dt);
  }

  #avisar(carrinho: Carrinho, naMina: boolean): void {
    const { proximo } = carrinho;
    this.#farol.visible = this.#quadros < 3 || (naMina && proximo !== null && proximo.tipo !== 'vao' && proximo.falta < 45);
    if (!this.#farol.visible || !proximo) return;
    const { posicao } = this.mapa.trilho.em(carrinho.s + proximo.falta, carrinho.ramo);
    const alto = proximo.tipo === 'viga' ? 2.15 : 0.75;
    this.#farol.position.set(posicao.x, posicao.y + alto, posicao.z);
    this.#farol.scale.setScalar(0.7 + 0.9 * (0.5 + 0.5 * Math.sin(comum.tempo.value * 15)));
  }

  #rolarCarrinho(dt: number): void {
    const s = this.#solto;
    if (!s || s.giro === 0) return;
    const { position: p, quaternion: q } = this.#carrinho;
    s.velocidade.y -= 11 * dt;
    p.addScaledVector(s.velocidade, dt);
    q.premultiply(new Quaternion().setFromAxisAngle(s.eixo, s.giro * dt));
    const chao = this.mapa.altura(p.x, p.z) + 0.55;
    if (p.y > chao || s.velocidade.y > 0) return;
    p.y = chao;
    this.levantarFolhas(p, 14);
    s.velocidade.set(s.velocidade.x * 0.45, -s.velocidade.y * 0.3, s.velocidade.z * 0.45);
    s.giro *= 0.45;
    if (s.velocidade.y < 1.2) s.giro = 0;
  }

  #aplicarClima(): void {
    const { mina, alto } = this.#pesos;
    const { mata: a, mina: b, alto: c } = CLIMAS;
    const cor = (alvo: Color, nome: 'nevoa' | 'ceu' | 'chao') =>
      alvo.set(a[nome]).lerp(this.#cor.set(b[nome]), mina).lerp(this.#cor.set(c[nome]), alto);
    const n = (nome: 'perto' | 'longe' | 'ambiente' | 'sol') => misturar(misturar(a[nome], b[nome], mina), c[nome], alto);
    cor(this.nevoa.color, 'nevoa');
    this.nevoa.near = n('perto');
    this.nevoa.far = n('longe');
    cor(this.#ambiente.color, 'ceu');
    cor(this.#ambiente.groundColor, 'chao');
    this.#ambiente.intensity = n('ambiente') * Math.PI;
    this.#sol.intensity = n('sol') * Math.PI;
  }

  encerrar(): void {
    for (const f of this.#desfazer) f();
  }
}
