import { Scene } from 'three';
import { gravarAjustes, lerAjustes } from './ajustes';
import { CameraJogo } from './camera';
import { TAU, limitar } from './contas';
import { descartar } from './descarte';
import { EntradaJogo } from './entrada';
import { acharFase, carregarCodigo, faseDepoisDe, primeiraFase } from './fases';
import { Fisica, prepararFisica } from './fisica';
import { Laco, PASSO } from './laco';
import { carregarMiniaturas, desenharCarregando, desenharProxima, NAO, SIM } from './menus/mapa';
import { Pausa } from './menus/pausa';
import { Selecao } from './menus/selecao';
import { Subida } from './menus/subida';
import { Titulo } from './menus/titulo';
import { Elenco } from './modelos';
import { Musica } from './musica';
import { Cubo } from './painel/cubo';
import { escrever } from './painel/fonte';
import { Mapa } from './painel/instrumentos';
import { PainelJogo } from './painel/painel';
import { Memoria } from './partida';
import type { Personagem } from './personagem';
import { Placar } from './placar';
import { prepararCena } from './preparo';
import { SomJogo } from './som';
import { Sorteio } from './sorteio';
import type { Tela } from './tela';
import { type Contexto, type Escolha, type Fase, type FichaFase, type IdPersonagem, PERSONAGENS } from './tipos';

export type NomeDaTela = 'carregando' | 'subida' | 'titulo' | 'selecao' | 'fase' | 'fim' | 'proxima';

export interface Parametros {
  /** Abre direto nesta fase, sem menus. */
  fase?: string;
  semente?: number;
  /** Joga com este personagem quando a fase abre direto. */
  personagem?: IdPersonagem;
  /** Sem música, efeitos nem abertura. */
  quieto: boolean;
}

/** Botões do título, no quadro de 1440 × 1080, quando há uma partida guardada. */
const CONTINUAR = { x: 250, y: 953, l: 420, a: 96 };
const NOVO = { x: 770, y: 953, l: 420, a: 96 };

const espera = () => new Promise<void>(resolver => setTimeout(resolver, 0));

export class Jogo {
  readonly placar = new Placar();
  readonly entrada = new EntradaJogo(window);
  readonly laco: Laco;
  telaAtual: NomeDaTela = 'carregando';
  pausado = false;
  /** Fase em andamento. */
  fase: Fase | null = null;
  ficha: FichaFase | null = null;
  personagem: Personagem | null = null;
  camera: CameraJogo | null = null;

  readonly #tela: Tela;
  readonly #ajustes = lerAjustes();
  readonly #som: SomJogo;
  readonly #musica: Musica;
  readonly #painel: PainelJogo;
  readonly #pausa: Pausa;
  readonly #elenco = new Elenco();
  readonly #memoria = new Memoria();
  readonly #voz: HTMLElement;
  #subida: Subida | null = null;
  #titulo!: Titulo;
  #selecao!: Selecao;
  #cubo!: Cubo;
  #cena: Scene | null = null;
  #fisica: Fisica | null = null;
  #parte = 0;
  #parteMostrada = 0;
  #tempoDaTela = 0;
  #sim = true;
  #repetir = 0;
  #pedido: 'concluir' | 'falhar' | null = null;
  #escolhido: Escolha = 'elenco';
  /** Acabou a vida ou o tempo no meio do jogo: dá para tentar a mesma fase de novo. */
  #perdeu = false;
  /** O recorde caiu em alguma fase desta partida. */
  #bateuRecorde = false;
  /** Fase aberta direto pelo endereço: não conta para a partida guardada. Deixa de valer ao entrar nos menus. */
  #avulsa: boolean;
  #indo = false;
  /** A seleção já passou pelos quatro nesta visita. */
  #apresentados = false;
  /** A fase andou no último passo: só então há movimento para suavizar entre dois passos. */
  #andou = false;
  /** Tampa preta ou branca da troca de tela: 0 a 1. */
  #tampa = { valor: 0, alvo: 0, cor: '#000000' };

  constructor(
    tela: Tela,
    private readonly parametros: Parametros,
  ) {
    this.#tela = tela;
    this.#avulsa = !!parametros.fase;
    this.#som = new SomJogo(parametros.quieto);
    this.#musica = new Musica(tela.raiz, parametros.quieto);
    this.#painel = new PainelJogo(tela.painel, this.placar);
    this.#voz = document.createElement('p');
    this.#voz.className = 'voz';
    this.#voz.setAttribute('role', 'status');
    tela.raiz.append(this.#voz);
    this.#pausa = new Pausa(tela.raiz, {
      ajustes: this.#ajustes,
      musica: this.#musica,
      aoAjustar: () => this.#aplicarAjustes(),
      aoTestarEfeito: () => this.#som.amostra(),
      aoContinuar: () => this.pausar(false),
      aoSair: () => this.#sairDaFase(),
      aoSoar: som => this.#som.tocar(som),
    });
    this.#musica.aoMudar = () => this.#pausa.atualizar();
    this.#aplicarAjustes();
    this.laco = new Laco(
      dt => this.#passo(dt),
      (alfa, dt) => this.#desenhar(alfa, dt),
    );
    const liberar = () => this.#som.ligar();
    addEventListener('pointerdown', liberar);
    addEventListener('keydown', liberar);
    const largar = () => {
      if (this.telaAtual === 'fase' && !this.#indo && !this.pausado && !this.entrada.piloto) this.pausar(true);
    };
    addEventListener('blur', largar);
    // Na passagem da seleção, qualquer tecla vale, até as que o jogo não usa. Repetição não: é quem segurou o Enter do título.
    addEventListener('keydown', e => !e.repeat && this.telaAtual === 'selecao' && this.#selecao.pararDePassar());
    document.addEventListener('visibilitychange', () => document.hidden && largar());
  }

  /** Carrega o que os menus usam e segue para a subida ou direto para a fase pedida. */
  async comecar(): Promise<void> {
    const { renderer } = this.#tela;
    const etapas: (() => unknown)[] = [
      () => carregarMiniaturas(),
      () => this.#musica.lembrar(),
      () => this.#elenco.carregar(),
      () => Mapa.preparar(),
      () => (this.#cubo = new Cubo(this.#elenco)),
      () => (this.#painel.retratos = this.#cubo.retratar(renderer)),
      () => this.#cubo.preparar(renderer),
    ];
    const direto = this.parametros.fase ? acharFase(this.parametros.fase) : undefined;
    if (!direto) {
      etapas.push(
        async () => (this.#subida = await Subida.criar()),
        () => this.#subida!.preparar(renderer),
        () => (this.#titulo = new Titulo()),
        () => (this.#selecao = new Selecao(this.#elenco)),
        () => this.#selecao.preparar(renderer, this.#tela.g.canvas),
      );
    }
    for (const [i, etapa] of etapas.entries()) {
      await etapa();
      this.#parte = (i + 1) / etapas.length;
      await espera();
    }
    if (direto) {
      this.#escolhido = this.parametros.personagem ?? 'elenco';
      await this.#abrirFase(direto);
      return;
    }
    // A barra é rápida, mas não a ponto de ninguém ver a árvore.
    while (this.#tempoDaTela < 2.2 || this.#parteMostrada < 0.995) await new Promise(r => setTimeout(r, 30));
    this.#irPara('subida');
  }

  quadro(dt: number): void {
    this.laco.quadro(dt);
  }

  pausar(sim: boolean): void {
    if (this.telaAtual !== 'fase' || sim === this.pausado) return;
    this.pausado = sim;
    this.#som.silenciar(sim);
    if (sim) this.#pausa.abrir();
    else this.#pausa.fechar();
    this.entrada.soltarTudo();
    this.entrada.engolir();
  }

  #aplicarAjustes(): void {
    const { musica, efeitos, quatroPorTres, tremor } = this.#ajustes;
    this.#musica.volume = musica;
    this.#som.volume = efeitos;
    this.#tela.quatroPorTres = quatroPorTres;
    if (this.camera) this.camera.intensidade = tremor ? 1 : 0;
    gravarAjustes(this.#ajustes);
  }

  #irPara(tela: NomeDaTela): void {
    this.telaAtual = tela;
    if (tela === 'titulo' || tela === 'proxima') this.#avulsa = false;
    this.#andou = false;
    this.#tela.raiz.dataset['tela'] = tela;
    this.#tempoDaTela = 0;
    this.#repetir = 0;
    this.#painel.visivel = tela === 'fase' || tela === 'fim';
    this.entrada.engolir();
    const { g } = this.#tela;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);

    const confirmar = () => this.#confirmar();
    const virar = (lado: -1 | 1) => () => this.#virar(lado);
    const escolher = (sim: boolean) => () => {
      this.#sim = sim;
      this.#confirmar();
    };
    if (tela === 'subida') {
      this.#subida!.iniciar();
      this.#tela.porBotoes([{ rotulo: 'Pular abertura', x: 0, y: 0, l: 1440, a: 1080, aoClicar: confirmar }]);
      this.#dizer('Abertura');
    } else if (tela === 'titulo') {
      this.#titulo.iniciar();
      // Adianta o que só a fase usa enquanto o jogador escolhe. Se falhar, a fase tenta de novo.
      prepararFisica().catch(() => undefined);
      const { partida } = this.#memoria;
      this.#sim = true;
      if (partida) {
        this.#tela.porBotoes([
          { rotulo: 'Continuar', ...CONTINUAR, aoClicar: escolher(true) },
          { rotulo: 'Jogo novo', ...NOVO, aoClicar: escolher(false) },
        ]);
        this.#dizer(`California 99. Continuar na fase ${acharFase(partida.fase)!.nome} ou começar um jogo novo?`);
      } else {
        this.#tela.porBotoes([{ rotulo: 'Jogar', x: 0, y: 0, l: 1440, a: 1080, aoClicar: confirmar }]);
        this.#dizer('California 99. Aperte Enter para jogar.');
      }
    } else if (tela === 'selecao') {
      // Só na primeira vez: quem volta já conhece os quatro e acha a escolha onde deixou.
      this.#selecao.iniciar(!this.#apresentados && !this.parametros.quieto);
      this.#apresentados = true;
      this.#tela.porBotoes([
        { rotulo: 'Personagem anterior', x: 90, y: 880, l: 180, a: 150, aoClicar: virar(-1) },
        { rotulo: 'Próximo personagem', x: 1170, y: 880, l: 180, a: 150, aoClicar: virar(1) },
        { rotulo: 'Jogar com este personagem', x: 317, y: 243, l: 820, a: 760, aoClicar: confirmar },
      ]);
      this.#dizerPersonagem();
    } else if (tela === 'proxima') {
      this.#sim = true;
      this.#tela.porBotoes([
        { rotulo: 'Sim', x: SIM.x, y: SIM.y, l: SIM.lado, a: SIM.lado, aoClicar: escolher(true) },
        { rotulo: 'Não', x: NAO.x, y: NAO.y, l: NAO.lado, a: NAO.lado, aoClicar: escolher(false) },
      ]);
      this.#dizer(this.#perdeu ? 'Continuar da mesma fase? Sim ou não.' : 'Jogar de novo? Sim ou não.');
    } else {
      this.#tela.porBotoes([]);
      if (tela === 'fim') this.#dizer(`Fim de jogo. ${this.placar.pontos} pontos.${this.#bateuRecorde ? ' Recorde!' : ''}`);
    }
  }

  #dizer(texto: string): void {
    this.#voz.textContent = texto;
  }

  #dizerPersonagem(): void {
    const { atual } = this.#selecao;
    this.#dizer(`Escolha o personagem: ${atual === 'elenco' ? 'os quatro, cada fase com o seu' : PERSONAGENS[atual].nome}`);
  }

  /** Fecha a tampa, troca de tela no escuro e abre de novo. */
  async #trocar(fazer: () => unknown, cor = '#000000'): Promise<void> {
    if (this.#indo) return;
    this.#indo = true;
    this.#tampa.cor = cor;
    this.#tampa.alvo = 1;
    while (this.#tampa.valor < 1) await new Promise(r => setTimeout(r, 8));
    try {
      await fazer();
    } catch (erro) {
      // Sem internet no meio do jogo, por exemplo: volta ao começo em vez de travar no escuro.
      console.error(erro);
      this.#fecharFase();
      this.#criarMenus();
      this.#irPara('titulo');
      this.#dizer('A fase não carregou. Confira a internet e tente de novo.');
    } finally {
      this.#tampa.alvo = 0;
      this.#indo = false;
    }
  }

  /** Quem abriu a fase pelo endereço não carregou os menus. */
  #criarMenus(): void {
    this.#titulo ??= new Titulo();
    if (this.#selecao) return;
    this.#selecao = new Selecao(this.#elenco);
    this.#selecao.preparar(this.#tela.renderer, this.#tela.g.canvas);
  }

  #virar(lado: -1 | 1): void {
    if (this.telaAtual !== 'selecao' || this.#indo) return;
    this.#selecao.virar(lado);
    this.#virou();
  }

  #virou(): void {
    this.#som.tocar('zunido', { volume: 0.7 });
    this.#dizerPersonagem();
  }

  #confirmar(): void {
    if (this.#indo) return;
    switch (this.telaAtual) {
      case 'subida':
        void this.#trocar(() => this.#irPara('titulo'), '#2b34a2');
        break;
      case 'titulo':
        this.#som.tocar('confirmar');
        this.#musica.tocar();
        if (this.#memoria.partida && this.#sim) void this.#trocar(() => this.#continuar());
        else void this.#trocar(() => this.#irPara('selecao'), '#d40d06');
        break;
      case 'selecao': {
        this.#som.tocar('confirmar');
        this.#selecao.confirmar();
        this.#escolhido = this.#selecao.atual;
        this.placar.zerar();
        this.#bateuRecorde = false;
        void this.#trocar(async () => {
          this.#selecao.soltar();
          await this.#abrirFase(primeiraFase());
        });
        break;
      }
      case 'fim':
        if (this.#tempoDaTela > 1) this.#depoisDoFim();
        break;
      case 'proxima':
        this.#som.tocar(this.#sim ? 'confirmar' : 'voltar');
        if (this.#perdeu && this.#sim) void this.#trocar(() => this.#continuar());
        else {
          void this.#trocar(async () => {
            if (!this.#sim && !this.#subida) {
              this.#subida = await Subida.criar();
              this.#subida.preparar(this.#tela.renderer);
            }
            this.#irPara(this.#sim ? 'selecao' : 'subida');
          }, '#ffffff');
        }
        break;
    }
  }

  /** Volta para a entrada da fase em que o jogador parou ou perdeu. */
  async #continuar(): Promise<void> {
    const { partida } = this.#memoria;
    if (!partida) return this.#irPara('selecao');
    this.#escolhido = partida.escolha;
    this.placar.retomar(partida);
    this.#bateuRecorde = false;
    await this.#abrirFase(acharFase(partida.fase)!);
  }

  async #abrirFase(ficha: FichaFase): Promise<void> {
    this.#fecharFase();
    this.#subida?.liberar();
    this.#subida = null;
    this.ficha = ficha;
    this.#parte = this.#parteMostrada = 0;
    this.#irPara('carregando');
    this.#tampa.alvo = 0;
    await prepararFisica();
    const semente = this.parametros.semente ?? Math.floor(Math.random() * 1e6);
    const cena = (this.#cena = new Scene());
    const fisica = (this.#fisica = new Fisica());
    const camera = (this.camera = new CameraJogo());
    camera.intensidade = this.#ajustes.tremor ? 1 : 0;
    this.personagem = this.#elenco.criar(this.#escolhido === 'elenco' ? ficha.personagem : this.#escolhido);
    this.#painel.zerar();
    this.#pedido = null;
    const contexto: Contexto = {
      cena,
      camera,
      fisica,
      entrada: this.entrada,
      painel: this.#painel,
      som: this.#som,
      personagem: this.personagem,
      placar: this.placar,
      semente,
      sorteio: new Sorteio(semente),
      quieto: this.parametros.quieto,
      congelar: s => this.laco.congelar(s),
      concluir: () => (this.#pedido ??= 'concluir'),
      falhar: () => (this.#pedido ??= 'falhar'),
    };
    const criar = await carregarCodigo(ficha.id);
    const fase = (this.fase = criar(contexto));
    await fase.carregar(parte => (this.#parte = parte * 0.9));
    fase.iniciar();
    camera.three.aspect = this.#tela.aspecto;
    camera.three.updateProjectionMatrix();
    fase.desenhar(1, 0);
    await prepararCena(this.#tela.renderer, cena, camera.three);
    await this.#painel.preparar();
    this.#parte = 1;
    while (!this.parametros.quieto && this.#parteMostrada < 0.99) await new Promise(r => setTimeout(r, 16));
    this.laco.zerar();
    this.#irPara('fase');
    if (!this.parametros.quieto) this.#cubo.abrir();
    this.#dizer(`Fase ${ficha.nome}`);
    // Só depois de abrir: se a fase não carregar, vale a partida de antes.
    if (!this.#avulsa) this.#memoria.entrar(ficha.id, this.#escolhido, this.placar);
  }

  #fecharFase(): void {
    const { fase } = this;
    this.fase = null;
    fase?.encerrar();
    this.#som.pararContinuos();
    this.personagem?.soltar();
    if (this.personagem) descartar(this.personagem.raiz);
    this.personagem = null;
    if (this.#cena) descartar(this.#cena);
    this.#cena = null;
    this.#fisica?.liberar();
    this.#fisica = null;
    this.camera = null;
  }

  #sairDaFase(): void {
    this.pausar(false);
    void this.#trocar(async () => {
      this.#fecharFase();
      if (!this.#titulo) return location.assign(location.pathname);
      this.#irPara('titulo');
    });
  }

  #acabou(): void {
    const proxima = this.#pedido === 'concluir' && this.ficha ? faseDepoisDe(this.ficha) : undefined;
    const noJogo = !this.#avulsa;
    if (noJogo && this.#memoria.pontuar(this.placar.pontos)) this.#bateuRecorde = true;
    if (proxima && noJogo) {
      this.placar.passarDeFase();
      void this.#trocar(() => this.#abrirFase(proxima));
      return;
    }
    this.#perdeu = noJogo && this.#pedido === 'falhar';
    if (noJogo && !this.#perdeu) this.#memoria.terminar();
    this.#som.pararContinuos();
    this.#som.tocar('fim');
    this.#irPara('fim');
  }

  #depoisDoFim(): void {
    void this.#trocar(() => {
      this.#fecharFase();
      this.#criarMenus();
      this.#irPara('proxima');
    });
  }

  #passo(dt: number): void {
    this.entrada.amostrar();
    const { entrada } = this;
    this.#tempoDaTela += dt;
    this.#andou = false;
    if (this.telaAtual === 'fase') {
      if (this.pausado) return this.#passoDaPausa(dt);
      if (entrada.apertou('pausar') && !this.#indo) return this.pausar(true);
      if (this.#cubo.abrindo || this.#indo || !this.fase) return;
      this.#andou = true;
      this.#painel.antesDoPasso();
      this.#fisica?.passo();
      this.fase.passo(dt);
      if (this.placar.passo(dt)) this.#pedido ??= 'falhar';
      if (this.#pedido) this.#acabou();
      return;
    }
    const x = this.#toque(entrada.mover.x, dt);
    if (this.telaAtual === 'selecao') {
      if (x) this.#virar(x > 0 ? 1 : -1);
      else if (!this.#indo && this.#selecao.passar(dt)) this.#virou();
      if (entrada.apertou('pausar')) {
        this.#som.tocar('voltar');
        void this.#trocar(() => this.#irPara('titulo'), '#2b34a2');
      }
    }
    if (x && (this.telaAtual === 'proxima' || (this.telaAtual === 'titulo' && this.#memoria.partida))) {
      this.#sim = x < 0;
      this.#som.tocar('mover');
    }
    if (this.telaAtual === 'subida' && !this.#indo && this.#subida?.acabou) return this.#irPara('titulo');
    if (this.telaAtual === 'fim' && this.#tempoDaTela > 6) return this.#depoisDoFim();
    if (entrada.apertou('pular') || entrada.apertou('acao')) this.#confirmar();
  }

  #passoDaPausa(dt: number): void {
    const { entrada } = this;
    if (entrada.apertou('pausar')) return this.pausar(false);
    const { x, y } = entrada.mover;
    const forte = Math.abs(y) >= Math.abs(x) ? y : x;
    const toque = this.#toque(forte, dt);
    const vertical = Math.abs(y) >= Math.abs(x);
    this.#pausa.navegar(vertical ? 0 : toque, vertical ? toque : 0, entrada.apertou('pular'));
  }

  /** Transforma a direção segurada em toques: um na hora e outros depois de um tempo. */
  #toque(valor: number, dt: number): -1 | 0 | 1 {
    if (Math.abs(valor) < 0.5) {
      this.#repetir = 0;
      return 0;
    }
    const primeiro = this.#repetir === 0;
    this.#repetir += dt;
    if (!primeiro && this.#repetir < 0.42) return 0;
    if (!primeiro) this.#repetir = 0.28;
    return valor > 0 ? 1 : -1;
  }

  #desenhar(alfa: number, dt: number): void {
    const { renderer, aspecto, g } = this.#tela;
    renderer.info.reset();
    const parte = Math.min(this.#parte, this.#parteMostrada + dt * 0.75);
    this.#parteMostrada = parte;
    switch (this.telaAtual) {
      case 'carregando':
        desenharCarregando(g, parte, this.ficha?.id);
        break;
      case 'subida':
        this.#subida!.desenhar(renderer, aspecto, dt);
        this.#limparMenu();
        break;
      case 'titulo':
        this.#titulo.desenhar(renderer, aspecto, dt);
        this.#limparMenu();
        this.#chamada();
        break;
      case 'selecao': {
        const player = this.#musica.lugarDoPlayer;
        const u = this.#tela.unidade;
        // De pixels para o quadro de 1440 × 1080, centrado na tela.
        const coberto = player && { esquerda: player.esquerda / u - aspecto * 540 + 720, fundo: player.fundo / u };
        this.#selecao.desenhar(renderer, g, aspecto, dt, coberto);
        break;
      }
      case 'proxima':
        desenharProxima(g, this.#sim, this.#perdeu ? 'CONTINUE?' : 'NEXT GAME?');
        break;
      case 'fase':
      case 'fim':
        this.#desenharFase(alfa, dt);
        break;
    }
    this.#painel.recuoDasCabecas = this.#musica.noYouTube ? 200 / this.#tela.unidade : 0;
    this.#painel.desenhar(this.pausado ? 0 : dt, this.#entre(alfa));
    this.#desenharTampa(dt);
  }

  /** Sem passo novo não há movimento para misturar: vale a posição atual. */
  #entre(alfa: number): number {
    return this.#andou && !this.pausado ? alfa : 1;
  }

  #desenharFase(alfa: number, dt: number): void {
    const { renderer, aspecto } = this.#tela;
    const { fase, camera } = this;
    if (!fase || !camera || !this.#cena) return;
    camera.three.aspect = aspecto;
    camera.three.updateProjectionMatrix();
    fase.desenhar(this.#entre(alfa), this.pausado ? 0 : dt);
    renderer.render(this.#cena, camera.three);
    // A abertura é o próprio cubo, e a fase só anda quando ela acaba.
    if (this.#painel.comCubo || this.#cubo.abrindo) this.#cubo.desenhar(renderer, aspecto, this.pausado ? 0 : dt);
    this.#limparMenu();
    if (this.telaAtual === 'fim') this.#letreiroDoFim();
  }

  #limparMenu(): void {
    const { g } = this.#tela;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  }

  #noQuadro(): CanvasRenderingContext2D {
    const { g } = this.#tela;
    const { width: l, height: a } = g.canvas;
    const u = a / 1080;
    g.setTransform(u, 0, 0, u, l / 2 - 720 * u, 0);
    return g;
  }

  #chamada(): void {
    const g = this.#noQuadro();
    const { partida, recorde } = this.#memoria;
    const chegou = limitar((this.#tempoDaTela - 1) * 2, 0, 1);
    const pulsa = 0.62 + 0.38 * Math.sin(this.#tempoDaTela * TAU * 0.8);
    const letra = { cor: '#f4f6ff', tipo: 'vazada', alinhar: 'centro', peso: 1.45, relevo: 'rgba(20,24,110,.6)' } as const;
    const opcao = (texto: string, lugar: { x: number; y: number; l: number }, acesa: boolean) => {
      // A escolhida brilha sempre: piscando até sumir, pareceria a apagada.
      g.globalAlpha = chegou * (acesa ? 0.75 + pulsa * 0.25 : 0.5);
      const luz = acesa ? { tipo: 'cheia', cor: '#fbffe0', brilho: 'rgba(214,240,60,.95)' } as const : {};
      escrever(g, texto, lugar.x + lugar.l / 2, lugar.y + 22, { ...letra, ...luz, altura: 46 });
    };
    if (partida) {
      opcao('CONTINUE', CONTINUAR, this.#sim);
      opcao('NEW GAME', NOVO, !this.#sim);
    } else {
      g.globalAlpha = chegou * pulsa;
      escrever(g, 'PRESS START', 724, 975, { ...letra, altura: 46 });
    }
    g.globalAlpha = chegou;
    if (recorde) {
      escrever(g, `HI-SCORE ${String(recorde).padStart(5, '0')}`, 1372, 54, { ...letra, altura: 30, alinhar: 'direita', peso: 1.3 });
    }
    g.globalAlpha = 1;
  }

  #letreiroDoFim(): void {
    const g = this.#noQuadro();
    const quente = Math.sin(this.#tempoDaTela * 7) > 0;
    g.globalAlpha = limitar(this.#tempoDaTela * 3, 0, 1);
    escrever(g, 'GAME OVER', 720, 770, {
      altura: 78,
      cor: quente ? '#fbffe0' : '#e6fbff',
      alinhar: 'centro',
      peso: 1.4,
      brilho: quente ? 'rgba(214,240,60,.95)' : 'rgba(70,200,240,.95)',
      relevo: 'rgba(0,0,0,.75)',
    });
    if (this.#bateuRecorde) {
      escrever(g, `NEW RECORD ${String(this.placar.pontos).padStart(5, '0')}`, 720, 880, {
        altura: 40,
        cor: '#fbffe0',
        alinhar: 'centro',
        fio: 'rgba(0,0,0,.75)',
      });
    }
    g.globalAlpha = 1;
  }

  #desenharTampa(dt: number): void {
    const t = this.#tampa;
    t.valor = limitar(t.valor + Math.sign(t.alvo - t.valor) * dt * 5.5, 0, 1);
    if (t.alvo === 0 && t.valor < 0.09) t.valor = 0;
    if (t.valor === 0) return;
    const { g } = this.#tela;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = t.valor;
    g.fillStyle = t.cor;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.globalAlpha = 1;
  }

  /** Avança a lógica sem esperar o relógio. Só para testes. */
  avancar(passos: number): void {
    for (let i = 0; i < passos; i++) this.#passo(PASSO);
  }
}
