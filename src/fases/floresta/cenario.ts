import {
  AdditiveBlending, Color, DirectionalLight, Fog, Group, HemisphereLight, type Material, type Mesh, type Object3D, type PerspectiveCamera, PointLight, Quaternion, Sprite, SpriteMaterial, Vector3,
} from 'three';
import { aproximar, degrau, misturar } from '../../motor/contas';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Discos } from '../../motor/efeitos/particulas';
import { Sol } from '../../motor/luz';
import { type Modelo, carregarModelo } from '../../motor/modelos';
import type { Personagem } from '../../motor/personagem';
import { Sorteio } from '../../motor/sorteio';
import { Alto } from './alto';
import { Atirador } from './atirador';
import { criarCabana } from './cabana';
import type { Cacador } from './cacador';
import type { Carrinho } from './carrinho';
import type { Escalada } from './escalada';
import { QUANTOS, type Turma } from './lenhadores';
import { Fera } from './fera';
import { Moradora, Serrador } from './gente';
import { BOCA, CACADOR, LONGE, type Mapa } from './mapa';
import { type Matas, criarMatas } from './mata';
import { COR_DO_SOL, SOL, ajustar, carregarTexturas, comum, pintarManchas, semTela } from './materiais';
import { type Mina, criarCarrinho, criarMina, iluminarQuemAnda, pintarHalo } from './mina';
import type { Urso } from './urso';

export interface Vivos {
  urso: Urso;
  turma: Turma;
  escalada: Escalada;
  carrinho: Carrinho;
  cacador: Cacador;
}

interface Clima {
  nevoa: string;
  perto: number;
  longe: number;
  ceu: string;
  chao: string;
  ambiente: number;
  sol: number;
  /** Luz de contorno: cor e força. */
  contra: string;
  forca: number;
}

const CLIMAS = {
  mata: { nevoa: '#060d0c', perto: 14, longe: 74, ceu: '#9cc4c0', chao: '#2c3224', ambiente: 0.58, sol: 1.7, contra: '#a8c8c0', forca: 0.16 },
  mina: { nevoa: '#0c0a09', perto: 14, longe: 62, ceu: '#6c7078', chao: '#3c3632', ambiente: 0.08, sol: 1.6, contra: '#000000', forca: 0 },
  alto: { nevoa: '#46628c', perto: 90, longe: 900, ceu: '#a0b0c4', chao: '#1c3424', ambiente: 0.5, sol: 1.4, contra: '#8fa8ff', forca: 0.15 },
  abertura: { nevoa: '#060d0c', perto: 14, longe: 74, ceu: '#9cc4c0', chao: '#2c3224', ambiente: 0.4, sol: 1.7, contra: '#ffb070', forca: 0.95 },
} satisfies Record<string, Clima>;

/** Tudo o que se vê na fase. Não decide nada: só mostra o que a lógica manda. */
export class Cenario {
  readonly raiz = new Group();
  readonly nevoa = new Fog(CLIMAS.mata.nevoa, 16, 88);
  readonly #sol = new Sol({ direcao: SOL, cor: COR_DO_SOL, sombra: 52, forca: 1.25 });
  /** Sem sombra e sem textura de copa: o contorno de quem corre e a luz de frente da abertura. */
  readonly #contra = new DirectionalLight('#ffffff', 0);
  /** Acende o bicho e o caçador: a mata é escura demais para eles se destacarem sozinhos. */
  readonly #claro = new PointLight('#ffc890', 0, 11, 1.6);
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
  #atirador: Atirador | null = null;
  readonly #serradores: Serrador[] = [];
  #moradora: Moradora | null = null;
  readonly #desfazer: (() => void)[] = [];
  readonly #paredes: Object3D[] = [];
  /** Chão, plantas e cabana da segunda mata: lá do topo não se veem. */
  #rasteiro: Object3D[] = [];
  #morro = false;
  #quadros = 0;
  #solto: { velocidade: Vector3; eixo: Vector3; giro: number } | null = null;
  #pesos = { mina: 0, alto: 0, abertura: 0 };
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
    const t = await carregarTexturas(() => progresso((++prontas / 17) * 0.6));
    comum.mancha.value = pintarManchas();
    comum.dentro.value = [BOCA - 2, this.mapa.saida.z - 1];
    comum.tempo.value = 0;
    comum.lampada.value.set(0, 0, 0);
    comum.sombra.value.set(5, 13);
    comum.noCorpo.value.set(1, 1);
    this.#matas = criarMatas(this.mapa, t);
    for (const mata of [this.#matas.primeira, this.#matas.segunda]) this.#paredes.push(...mata.children.filter(c => c.name === 'parede'));
    progresso(0.8);
    this.#mina = criarMina(this.mapa, t);
    this.#matas.segunda.add(criarCabana(this.mapa, t));
    this.#rasteiro = this.#matas.segunda.children.filter(c => c !== this.#matas.altas && c.name !== 'gigante' && c.name !== 'parede');
    this.#carrinho = criarCarrinho(t);
    this.#farol = new Sprite(new SpriteMaterial({ map: pintarHalo(), color: '#ff3418', blending: AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    // Nos primeiros quadros tudo é desenhado para aquecer: longe dos olhos de quem joga.
    this.#farol.position.copy(this.mapa.trilho.em(this.mapa.trilho.perigos[0]!.s, 1).posicao);
    this.#alto = new Alto(this.mapa, this.escalada, t);
    this.#ceu = criarCeu({ topo: '#27357c', horizonte: '#6a86c4', nuvem: '#cfd4ea', sombraDaNuvem: '#5f6ea8', cobertura: 0.42, sol: SOL, corDoSol: COR_DO_SOL });
    this.#vestir(this.personagem.raiz, 0.56);
    this.#faiscas.gravidade = -9;
    // A copa deixa passar um pouco: sombra cheia apagaria a trilha inteira.
    this.#sol.shadow.intensity = 0.8;
    this.raiz.add(
      this.#ceu, this.#sol, this.#sol.target, this.#contra, this.#contra.target, this.#claro, this.#ambiente, this.#matas.primeira, this.#matas.segunda,
      this.#mina.raiz, this.#farol, this.#carrinho, this.#alto.raiz, this.#folhas, this.#faiscas,
    );
    progresso(0.9);
    if (!semTela) await this.#povoar();
    progresso(0.98);
  }

  async #povoar(): Promise<void> {
    const [urso, lenhador, moradora, serra, animacoes, cacador] = await Promise.all(
      ['floresta/urso.glb', 'floresta/lenhador.glb', 'floresta/moradora.glb', 'floresta/motosserra.glb', 'personagens/animacoes.glb', 'floresta/cacador.glb'].map(carregarModelo),
    ) as [Modelo, Modelo, Modelo, Modelo, Modelo, Modelo];
    this.#fera = new Fera(this.mapa, urso);
    for (let i = 0; i < QUANTOS; i++) this.#serradores.push(new Serrador(lenhador, animacoes, serra, i));
    this.#moradora = new Moradora(this.mapa, moradora, animacoes);
    this.#atirador = new Atirador(cacador, animacoes);
    this.raiz.add(this.#atirador.raiz, this.#fera.raiz, ...this.#serradores.map(s => s.raiz), this.#moradora.raiz);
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

  disparar(): void {
    this.#atirador?.disparar();
  }

  acenar(): void {
    this.#moradora?.acenar();
  }

  /** O carrinho bate no fim da linha e sai rodando para o lado: reto, taparia quem voa. */
  empinar(p: Vector3, rumo: number): void {
    this.#solto = {
      velocidade: new Vector3(Math.sin(rumo) * 12 - 5.2, 7.4, Math.cos(rumo) * 12),
      eixo: new Vector3(1, 0.25, 0.3).normalize(),
      giro: 6.2,
    };
    this.#carrinho.position.copy(p);
  }

  porCarrinho(p: Vector3, q: Quaternion): void {
    if (this.#solto) return;
    this.#carrinho.position.copy(p);
    this.#carrinho.quaternion.copy(q);
  }

  passo(_dt: number, v: Vivos): void {
    this.#fera?.passo(v.urso);
    this.#atirador?.passo(v.cacador);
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
    // No corte para as costas de quem sobe, a mata inteira dá lugar às copas vistas de cima.
    const acima = momento === 'topo' || (momento === 'escalada' && v.escalada.acima);
    this.#pesos.alto = acima ? 1 : 0;
    this.#pesos.abertura = momento === 'abertura' ? 1 : aproximar(this.#pesos.abertura, 0, 4, dt);
    this.#aplicarClima();

    const base = mapa.altura(mapa.gigante.x, mapa.gigante.z);
    comum.acimaDaCopa.value = acima ? base - 40 : 1e6;
    const segunda = visto.z > mapa.saida.z - 70 && momento !== 'abertura' && momento !== 'embarque';
    const aquece = this.#quadros++ < 3;
    camera.getWorldDirection(this.#v).setY(0).normalize();
    const rumoDaCamera = Math.atan2(this.#v.x, this.#v.z);
    this.#matas.primeira.visible = aquece || visto.z < BOCA + 55;
    this.#matas.segunda.visible = aquece || segunda;
    this.#mina.raiz.visible = aquece || (visto.z > BOCA - 80 && visto.z < mapa.saida.z + 60);
    this.#alto.raiz.visible = aquece || momento === 'escalada' || momento === 'topo' || (segunda && visto.z > mapa.saida.z + 60);
    // A troca espera a câmera olhar para o outro lado.
    if (momento !== 'topo') this.#morro = false;
    else if (rumoDaCamera > -0.12 && rumoDaCamera < 1) this.#morro = true;
    const morro = this.#morro;
    comum.noCorpo.value.set(misturar(1, 0.4, dentro) * (acima ? 0.5 : 1), acima ? 0.55 : 1);
    // Passada a cabeça dele, a viga ficaria entre os dois: some antes de encostar na lente.
    for (const { malha, lugar } of this.#mina.vigas) {
      const falta = (lugar.x - olho.x) * this.#v.x + (lugar.z - olho.z) * this.#v.z;
      malha.material.opacity = degrau(1.9, 3.6, falta);
      malha.visible = aquece || falta > 1.9;
    }
    this.#alto.desenhar(v.escalada, aquece || acima, aquece || !morro, aquece || morro, alfa);
    this.#matas.altas.visible = aquece || !acima;
    for (const c of this.#rasteiro) c.visible = aquece || !morro;
    this.#ceu.visible = dentro < 1;
    // De cima, a parede que fecha o horizonte apareceria como um muro atrás das copas.
    for (const p of this.#paredes) p.visible = aquece || !acima;

    this.#foco.copy(visto).addScaledVector(this.#v, 15);
    this.#sol.seguir(this.#foco);
    if (naMina || momento === 'embarque') iluminarQuemAnda(this.#mina.lampadas, visto, 1.1);
    else comum.lampada.value.set(0, 0, 0);
    comum.quem.value.copy(visto);
    this.#acenderQuemAmeaca(dt, visto, v, momento, segunda, acima);
    if (this.#fera) {
      this.#fera.raiz.visible = aquece || (momento === 'mata' && !segunda) || momento === 'embarque' || momento === 'abertura';
      if (this.#fera.raiz.visible) this.#fera.desenhar(alfa, dt, v.urso);
    }
    if (this.#atirador) {
      const { raiz } = this.#atirador;
      raiz.visible = aquece || (!segunda && visto.z > CACADOR.z - 50 && visto.z < BOCA + 14);
      if (raiz.visible) this.#atirador.desenhar(alfa, dt, v.cacador, (x, z) => mapa.altura(x, z));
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

  #quemAmeaca({ cacador, urso, turma }: Vivos, segunda: boolean): { x: number; y: number; z: number } | null {
    if (segunda) return turma.todos.find(l => l.estado === 'avisando' || l.estado === 'investindo') ?? null;
    if (cacador.estado !== 'escondido' && cacador.estado !== 'passou') return cacador;
    return urso.estado === 'pastando' || urso.estado === 'desistiu' ? null : urso;
  }

  /** A luz fica do lado da câmera, acima de quem ela acende. */
  #acenderQuemAmeaca(dt: number, visto: Vector3, v: Vivos, momento: string, segunda: boolean, acima: boolean): void {
    const { cacador, turma } = v;
    const naMina = momento === 'mina' || momento === 'capotou';
    const naRoda = momento === 'cerco' || momento === 'escalada';
    const quem = momento === 'mata' ? this.#quemAmeaca(v, segunda) : null;
    const forca = naRoda ? 34 : quem === null ? 0 : quem === cacador ? 44 : 26;
    this.#claro.intensity = aproximar(this.#claro.intensity, forca, forca ? 9 : 3, dt);
    if (naMina) {
      // A lanterna do carrinho: entre uma lâmpada e outra ainda se vê quem joga.
      this.#claro.intensity = 3.2;
      this.#claro.position.set(visto.x, visto.y + 2, visto.z).addScaledVector(this.#v, -0.9);
    }
    if (naRoda && turma.roda) this.#claro.position.set(turma.roda.x + 1.5, this.mapa.altura(turma.roda.x, turma.roda.z) + 6, turma.roda.z - 2);
    if (quem) {
      const [dx, dz] = [visto.x - quem.x, visto.z - quem.z];
      const d = Math.hypot(dx, dz) || 1;
      const perto = Math.min(2.6, d * 0.6);
      this.#claro.position.set(quem.x + (dx / d) * perto + (dz / d) * 1.3, quem.y + (quem === cacador ? 4.6 : 2.9), quem.z + (dz / d) * perto - (dx / d) * 1.3);
    }
    // No encontro e lá no alto o sol chega até ele.
    const { sombra } = comum;
    const { cabana } = this.mapa;
    const aberto = quem !== null || naRoda || (segunda && (this.mapa.naClareira(visto.x, visto.z) || Math.abs(visto.z - cabana.z + 6) < 16));
    // A segunda mata é mais rala: o sol entra mais perto dele.
    const [perto, longe] = aberto ? [1.6, 5] : segunda ? [3, 8] : [5, 13];
    if (acima) sombra.value.set(-2, -1);
    else sombra.value.set(aproximar(Math.max(0, sombra.value.x), perto, 3, dt), aproximar(Math.max(0.1, sombra.value.y), longe, 3, dt));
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
    const { mina, alto, abertura } = this.#pesos;
    const { abertura: d, mata: a, mina: b, alto: c } = CLIMAS;
    const cor = (alvo: Color, nome: 'nevoa' | 'ceu' | 'chao' | 'contra') =>
      alvo.set(a[nome]).lerp(this.#cor.set(d[nome]), abertura).lerp(this.#cor.set(b[nome]), mina).lerp(this.#cor.set(c[nome]), alto);
    const n = (nome: 'perto' | 'longe' | 'ambiente' | 'sol' | 'forca') => misturar(misturar(misturar(a[nome], d[nome], abertura), b[nome], mina), c[nome], alto);
    cor(this.nevoa.color, 'nevoa');
    this.nevoa.near = n('perto');
    this.nevoa.far = n('longe');
    cor(this.#ambiente.color, 'ceu');
    cor(this.#ambiente.groundColor, 'chao');
    this.#ambiente.intensity = n('ambiente') * Math.PI;
    this.#sol.intensity = n('sol') * Math.PI;
    cor(this.#contra.color, 'contra');
    this.#contra.intensity = n('forca') * Math.PI;
    // Na corrida vem da frente e contorna os ombros; na abertura, da frente dele e da esquerda da tela.
    this.#contra.position.set(misturar(0.7, -0.62, abertura), 0.62, 0.7);
  }

  encerrar(): void {
    for (const f of this.#desfazer) f();
  }
}
