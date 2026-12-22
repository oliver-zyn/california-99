import { Color, Fog, PointLight, Quaternion, Vector3 } from 'three';
import { aproximar, limitar, TAU } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Discos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import type { Contexto, Fase } from '../../motor/tipos';
import { AtrasDoOmbro, type Plano } from './camera';
import { Rua, SOL } from './cenario';
import { Corredor } from './corredor';
import { Filmagem, LIMITES } from './filmagem';
import { AGENTES, Gentes, PEDESTRES } from './gente';
import { Clarao, Contraste, Reflexos } from './luzes';
import {
  colado, COMECO, CRUZAMENTOS, FIM, LADO_DIREITO, LADO_ESQUERDO, MARCOS, type Mapa, MEIO_FIO, PAREDE, paredesDaRua, RUA, sortearMapa, TAPETE,
} from './mapa';
import { Multidao, type Pessoa } from './multidao';
import { Mundo } from './mundo';
import { Piloto } from './piloto';
import { RadarDaRua } from './radar';
import { ensinarSons } from './sons';
import { Cruzamentos } from './transito';

type Momento = 'abertura' | 'corrida' | 'atropelado' | 'final';

/** De perto, na altura do ombro: corta na coxa, com a rua aberta ao lado dele. */
const PERTO: Plano = { distancia: 1.5, altura: 1.52, mira: 1.36, desvio: 0.42, volta: 0, campo: 58 };
/** Com o caminho fechado à frente a câmera recua, para dar tempo de ver. */
const ABERTO: Plano = { distancia: 2.15, altura: 1.72, mira: 1.3, desvio: 0.46, volta: 0, campo: 60 };
/** Colada nas costas, com ele à direita e cortado no quadril: a rua corre livre à esquerda. */
const COLADA: Plano = { distancia: 1.02, altura: 1.5, mira: 1.43, desvio: 0.52, volta: 0, campo: 58 };
/** Diante dos agentes: de mais longe e com menos campo, o que está na frente dele chega perto na tela. */
const CERCO: Plano = { distancia: 3, altura: 1.75, mira: 1.3, desvio: 0.35, volta: 0, campo: 44 };
const VOLTA_INTEIRA = 0.62;
/** Onde a calçada fecha de lado a lado, em Z. */
const PASSAGENS = [
  MARCOS.rainha, MARCOS.agentes, MARCOS.agentes2, MARCOS.onibus, MARCOS.andaime, MARCOS.tapete + TAPETE, MARCOS.rosquinha, MARCOS.agentes3, ...CRUZAMENTOS,
];

/** O toldo sai 1,25 m da fachada; o resto é o corpo. */
const FORA_DO_TOLDO = PAREDE + 1.75;
const LONGITUDE = -118.33;
const LATITUDE = 34.1;
const ABERTURA = 3.4;
const FRENTE = new Vector3(0, 0, 1);
const CIMA = new Vector3(0, 1, 0);

/** MILO atravessa quatro quarteirões da calçada das estrelas, no meio da multidão. */
export default function calcada(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente, sorteio } = ctx;
  const mundo = new Mundo();
  const jogador = new Corredor(mundo);
  const transito = new Cruzamentos(semente);
  const gentes = new Gentes();
  const rua = new Rua();
  const radar = new RadarDaRua();
  const tela = new AtrasDoOmbro();
  const sol = new Sol({ direcao: SOL, sombra: 46, forca: 0.56, cor: '#ffc6c4' });
  const poeira = new Discos(240, '#e8dcc8');
  const faiscas = new Discos(160, '#ffd23a', true);
  const reflexos = new Reflexos(SOL);
  const filmagem = new Filmagem();
  /** Rebatimento curto: solta o personagem do fundo sem clarear a rua. */
  const rebatedor = new PointLight('#ecd8e4', 0, 4.5, 1.2);
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  let ceu: Ceu;
  let mapa: Mapa;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let relogio = 0;
  let cruzou = 0;
  let seguro = COMECO;
  let combo = 0;
  const antes = { posicao: new Vector3(), rumo: 0, inclinado: 0 };
  const visto = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const q = new Quaternion();
  const plano: Plano = { ...PERTO };
  /** Giro completo em volta da rainha: segundos que faltam, e para que lado. */
  let girando = 0;
  let sentidoDoGiro = 1;
  let girou = false;

  const perder = (segundos: number) => {
    placar.devolverTempo(-segundos);
    painel.aviso(`-${segundos} SEC`, 0.9);
    combo = 0;
  };
  const ganhar = (pontos: number, nome: string) => {
    placar.somar(pontos);
    painel.bonus(`${nome} +${pontos}`);
    som.tocar('bonus');
  };

  const gente = new Multidao(
    mundo,
    {
      esbarrou(p, forca) {
        jogador.tropecar();
        jogador.protegido = 0.9;
        som.tocar('esbarrao');
        som.tocar('ei', { volume: 0.8, tom: p.figura.modelo.startsWith('moca') ? 1.7 : 1 });
        camera.tremer(0.2 + limitar(forca / 40, 0, 0.2));
        entrada.vibrar(0.5, 0.12);
        perder(2);
      },
      agarrou() {
        som.tocar('esbarrao', { tom: 0.8 });
        som.tocar('ei', { tom: 0.85 });
        camera.tremer(0.25);
        entrada.vibrar(0.7, 0.2);
        perder(4);
      },
      soltou() {
        som.tocar('empurrao');
        camera.tremer(0.15);
      },
      derrubou(p) {
        som.tocar('batida', { volume: 0.7, tom: 1.2 });
        camera.tremer(0.3);
        entrada.vibrar(0.7, 0.12);
        ctx.congelar(0.05);
        levantarPoeira(p.posicao, 10, 1.6);
        ganhar(100, 'PUSH');
      },
      saltou() {
        combo++;
        ganhar(150 * combo, combo > 1 ? `OVER x${combo}` : 'OVER');
      },
      quicou() {
        jogador.impulsionar(10.6);
        som.tocar('mola');
        camera.empurrar(5);
      },
    },
    semente,
  );
  const piloto = new Piloto(mundo, gente, transito);

  jogador.aoPular = () => som.tocar('pulo', { volume: 0.55, tom: 1.2 });
  jogador.aoEmpurrar = () => som.tocar('empurrao', { volume: 0.7 });
  jogador.aoPisar = rapidez => som.tocar('passo', { volume: 0.1 + rapidez * 0.022 });
  jogador.aoPousar = impacto => {
    if (jogador.estado === 'livre') combo = 0;
    if (impacto < 3) return;
    som.tocar('pouso', { volume: limitar(impacto / 22, 0.12, 0.6), tom: 1.4 });
    camera.tremer(limitar(impacto / 45, 0, 0.3));
    levantarPoeira(jogador.posicao, 5, 1);
  };
  jogador.aoBater = (_, forca) => {
    som.tocar('batida', { volume: 0.4, tom: 1.3 });
    camera.tremer(0.25);
    entrada.vibrar(0.5, 0.1);
    if (forca > 5.6 && jogador.protegido <= 0) {
      jogador.tropecar();
      jogador.protegido = 0.9;
      perder(1);
    }
  };

  function levantarPoeira(onde: Vector3, quantos: number, forca: number): void {
    for (let i = 0; i < quantos; i++) {
      v.copy(onde).setY(onde.y + 0.08);
      w.set(sorteio.entre(-1, 1) * forca, sorteio.entre(0.2, 0.8) * forca, sorteio.entre(-1, 1) * forca);
      poeira.emitir({ posicao: v, velocidade: w, espalhar: 0.4, vida: 0.6, tamanho: 0.12, alfa: 0.28 });
    }
  }

  function atropelar(sentido: number): void {
    momento = 'atropelado';
    tempo = 0;
    gente.largar();
    filmagem.largar();
    jogador.cair(sentido * 6.5, 1.5, 4.4);
    som.tocar('freada');
    som.tocar('lataria', { volume: 0.7 });
    camera.tremer(0.8);
    entrada.vibrar(1, 0.35);
    ctx.congelar(0.08);
    perder(8);
  }

  function voltar(): void {
    momento = 'corrida';
    jogador.por(0, 0, seguro, 0);
    jogador.protegido = 2.4;
    guardar();
    tela.cortar(0, jogador.posicao, PERTO);
    camera.cortar();
  }

  function pegarEstrelas(): void {
    v.copy(jogador.posicao).setY(jogador.posicao.y + 1.1);
    for (const e of estrelas) {
      if (!e.visible) continue;
      const ultima = e === estrelas.at(-1);
      if (v.distanceTo(e.position) > (ultima ? 2.4 : 1.35)) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
      for (let i = 0; i < 40; i++) {
        w.set(sorteio.entre(-3, 3), sorteio.entre(-1, 5), sorteio.entre(-3, 3));
        faiscas.emitir({ posicao: e.position, velocidade: w, vida: 0.6, tamanho: 0.12 });
      }
      if (ultima) terminar();
    }
  }

  function terminar(): void {
    if (momento === 'final') return;
    momento = 'final';
    tempo = 0;
    gente.desistir();
    jogador.protegido = Infinity;
    placar.devolverTempo(25);
    placar.somar(500);
    som.tocar('zunido', { tom: 0.8 });
    painel.cabecas(personagem.id);
  }

  function guardar(): void {
    antes.posicao.copy(jogador.posicao);
    antes.rumo = jogador.rumo;
    antes.inclinado = jogador.inclinado;
  }

  function passoDaCorrida(dt: number): void {
    const { mover } = entrada;
    const apertou = entrada.apertou('pular') || entrada.apertou('acao');
    jogador.passo(
      dt,
      {
        x: filmagem.comandar(mover.x), y: mover.y, pular: entrada.apertou('pular'), segurandoPulo: entrada.segurando('pular'),
        empurrar: entrada.apertou('acao'), disparar: entrada.segurando('especial'),
      },
      tela.rumo,
    );
    const p = jogador.posicao;
    p.x = limitar(p.x, LADO_DIREITO, LADO_ESQUERDO);
    // No ar a cabeça chega à altura dos toldos: quem pula rente às lojas é levado para fora deles.
    if (jogador.noAr && p.y > 0.25) p.x = aproximar(p.x, Math.max(p.x, FORA_DO_TOLDO), 14, dt);
    p.z = Math.max(p.z, COMECO - 6);
    gente.passo(dt, relogio, jogador, apertou);
    p.x = limitar(p.x, LADO_DIREITO, LADO_ESQUERDO);

    const carro = transito.passo(relogio, jogador, perto => som.tocar('buzina', { volume: 0.25 + perto * 0.5 }));
    if (carro && jogador.protegido < 1.5) return atropelar(carro.sentido);
    filmagem.passo(dt, jogador, gente.ativas);
    rodopiar(dt);
    pegarEstrelas();
    if (momento !== 'corrida') return;

    // Cada cruzamento vencido devolve tempo e vira o ponto de volta.
    while (cruzou < CRUZAMENTOS.length && p.z > CRUZAMENTOS[cruzou]! + RUA / 2 + 1) {
      cruzou++;
      placar.devolverTempo(10);
      placar.somar(100);
      painel.aviso('+10 SEC', 1.2);
      som.tocar('confirmar');
    }
    const proximo = CRUZAMENTOS[cruzou];
    if (proximo && p.z > proximo - RUA / 2 - 4) seguro = proximo - RUA / 2 - 3;
    if (p.z > FIM + 3) terminar();
  }

  /** Quem passa rente à rainha sem encostar gira em volta dela. */
  function rodopiar(dt: number): void {
    girando = Math.max(0, girando - dt);
    if (girou || jogador.estado !== 'livre' || jogador.rapidez < 3) return;
    const rainha = gente.ativas.find(p => p.papel === 'rainha');
    if (!rainha) return;
    const [dx, dz] = [jogador.posicao.x - rainha.posicao.x, jogador.posicao.z - rainha.posicao.z];
    if (dz < -0.75 || dz > 0.5 || Math.abs(dx) > 1.9 || jogador.posicao.y > 1) return;
    girou = true;
    girando = VOLTA_INTEIRA;
    sentidoDoGiro = Math.sign(dx) || 1;
    jogador.protegido = Math.max(jogador.protegido, VOLTA_INTEIRA);
    som.tocar('zunido', { volume: 0.35, tom: 1.5 });
    ganhar(200, 'SPIN');
  }

  function atualizarRadar(): void {
    const p = jogador.posicao;
    const { alcance } = radar;
    const contatos = [];
    for (const o of gente.ativas) {
      const [x, z] = [p.x - o.posicao.x, o.posicao.z - p.z];
      if (Math.hypot(x, z) < alcance) contatos.push({ x, z, raio: o.deAgente ? 1 : 0.55, tipo: 'pessoa' as const });
    }
    for (const c of transito.carros) {
      const [x, z] = [p.x - c.x, c.z - p.z];
      if (Math.hypot(x, z) < alcance) contatos.push({ x, z, raio: 1.6, tipo: 'obstaculo' as const });
    }
    radar.contatos = contatos;
    const linhas: [number, number, number, number][] = [];
    for (const lado of [PAREDE, MEIO_FIO]) {
      let de = -alcance;
      for (const c of [...CRUZAMENTOS, Infinity]) {
        const [a, b] = [c - RUA / 2 - p.z, c + RUA / 2 - p.z];
        if (b < -alcance) continue;
        linhas.push([p.x - lado, de, p.x - lado, Math.min(a, alcance)]);
        if (a > alcance) break;
        for (const canto of [a, b]) linhas.push([p.x - lado, canto, p.x - lado * 12, canto]);
        de = b;
      }
    }
    radar.paredes = linhas;
    radar.rumo = 270 - (jogador.rumo * 180) / Math.PI;
  }

  function escolherPlano(): number {
    const { posicao: p, noAr } = jogador;
    if (jogador.estado === 'preso') {
      Object.assign(plano, PERTO, { distancia: 2.5, altura: 1.45, mira: 1.2, volta: 0.7, desvio: 0 });
      return 3.4;
    }
    const fechado = PASSAGENS.some(z => p.z > z - 13 && p.z < z + 1);
    const cerco = [MARCOS.agentes, MARCOS.agentes3].some(z => p.z > z - 13 && p.z < z);
    Object.assign(plano, cerco ? CERCO : colado(p.z) ? COLADA : fechado || jogador.rapidez > 7.6 ? ABERTO : PERTO);
    if (CRUZAMENTOS.some(c => Math.abs(p.z - 1 - c) < RUA / 2 + 0.5)) {
      Object.assign(plano, ABERTO, { distancia: 2.4, altura: 1.95 });
      // Um carro vai passar às costas dele: a câmera encosta, para ficar na frente do carro.
      const atras = transito.carros.filter(c => c.z < p.z - 1.1 && c.z > p.z - 5 && Math.abs(c.x - p.x) < 13).map(c => p.z - c.z - 1.4);
      if (atras.length) {
        const cabe = Math.min(...atras);
        plano.distancia = limitar(cabe, 1.05, 2.4);
        // Sem espaço entre os dois, passa por cima até da van.
        plano.altura = cabe < 1.05 ? 2.35 : 1.6;
        return 7;
      }
    }
    if (noAr) Object.assign(plano, { distancia: 2.7, altura: 1.75, campo: 61 });
    return noAr ? 5 : 2.6;
  }

  function filmar(alfa: number, dt: number): void {
    const relogioDoPlano = noDesenho(tempo, alfa);
    if (momento === 'abertura') {
      if (relogioDoPlano < 2.1) {
        // De frente, recuando enquanto ele vem correndo.
        const t = relogioDoPlano / 2.1;
        v.set(visto.x - 0.55 + t * 0.5, 1.5, visto.z + 2.15 - t * 0.35);
        w.set(visto.x + 0.28, 1.28, visto.z);
        camera.mirar({ posicao: v, olhar: w, campo: 50, taxa: Infinity }, dt);
        tela.cortar(0, visto, { ...PERTO, volta: 0.35, distancia: 2 });
      } else tela.mirar(camera, visto, 0, PERTO, mundo, dt, 1.6);
      return;
    }
    if (momento === 'final') {
      filmagem.fechar(relogioDoPlano / 2.6);
      filmagem.enquadrar(camera, visto, dt);
      return;
    }
    if (momento === 'atropelado') {
      v.set(visto.x * 0.6, 2.7, visto.z - 4.6);
      w.set(visto.x, 0.6, visto.z);
      camera.mirar({ posicao: v, olhar: w, campo: 56, taxa: 5 }, dt);
      return;
    }
    if (filmagem.enquadrar(camera, visto, dt)) return tela.cortar(0, visto, PERTO);
    const taxa = escolherPlano();
    // A câmera acompanha a rua e vira só um pouco com o corpo.
    const rumo = limitar(Math.sin(jogador.rumo) * 0.16, -0.16, 0.16) * (Math.cos(jogador.rumo) > 0 ? 1 : 0);
    tela.mirar(camera, visto, rumo, plano, mundo, dt, taxa);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      ensinarSons(som);
      mapa = sortearMapa(semente);
      mundo.por(...mapa.solidos, ...paredesDaRua());
      mundo.piso = (_, z) => (CRUZAMENTOS.some(c => Math.abs(z - c) < RUA / 2 - 0.2) ? -0.14 : 0);
      await gentes.carregar([...PEDESTRES, ...AGENTES, 'rainha', 'rosquinha', 'astronauta']);
      await pausa(0.4);
      await rua.carregar(mapa, semente);
      await pausa(0.75);
      cena.add(rua.raiz);
      gente.povoar(cena, gentes, mapa.gente);
      transito.montar(cena, sorte => rua.carro(sorte));
      await pausa(0.9);
      ceu = criarCeu({ topo: '#4a4e98', horizonte: '#546ca4', sombraDaNuvem: '#6c6ea6', sol: SOL, corDoSol: '#ffa868', cobertura: 0.36, repeticao: 2 });
      ceu.material.uniforms['forcaDoSol']!.value = 0.17;
      cena.add(ceu, sol, sol.target, luzAmbiente('#a08cc8', 0.33), rua.preenchimento, rebatedor, poeira, faiscas);
      cena.add(new Clarao(SOL, '#ffdccc', '#1e1014'), new Contraste(0.026, 0.82, new Color(0.595, 0.6, 0.645)), reflexos);
      // Névoa curta: o preto fica só perto da câmera, e o fim da rua sobe para o meio-tom.
      cena.fog = new Fog('#827ca6', 4, 165);
      for (const [i, lugar] of mapa.estrelas.entries()) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.y, lugar.z);
        if (i === mapa.estrelas.length - 1) e.scale.setScalar(1.7);
        estrelas.push(e);
        cena.add(e);
      }
      cena.add(personagem.raiz);
      progresso(1);
    },

    iniciar() {
      jogador.por(0, 0, COMECO, 0);
      jogador.cadencia = 1.22;
      tela.limites = LIMITES;
      guardar();
      visto.copy(jogador.posicao);
      momento = ctx.quieto ? 'corrida' : 'abertura';
      tela.cortar(0, visto, PERTO);
      painel.localizar(LONGITUDE, LATITUDE, radar);
      radar.alcance = 17;
      personagem.tocar(ctx.quieto ? 'parado' : 'correr', { transicao: 0 });
    },

    passo(dt) {
      guardar();
      tempo += dt;
      relogio += dt;
      if (momento === 'abertura') {
        jogador.passo(dt, { x: 0, y: 0.5, pular: false, segurandoPulo: false, empurrar: false, disparar: false }, 0);
        gente.passo(dt, relogio, jogador, false);
        transito.passo(relogio, jogador, () => undefined);
        const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
        if (tempo > ABERTURA || pular) {
          momento = 'corrida';
          painel.aviso('GO!');
          som.tocar('zunido', { volume: 0.5 });
        }
      } else if (momento === 'corrida') passoDaCorrida(dt);
      else if (momento === 'atropelado') {
        jogador.passo(dt, { x: 0, y: 0, pular: false, segurandoPulo: false, empurrar: false, disparar: false }, 0);
        jogador.posicao.x = limitar(jogador.posicao.x, LADO_DIREITO, LADO_ESQUERDO);
        gente.passo(dt, relogio, jogador, false);
        transito.passo(relogio, jogador, () => undefined);
        if (tempo > 1.7) voltar();
      } else {
        jogador.passo(dt, { x: 0, y: tempo < 0.8 ? 0.6 : 0, pular: false, segurandoPulo: false, empurrar: false, disparar: false }, 0);
        gente.passo(dt, relogio, jogador, false);
        transito.passo(relogio, jogador, () => undefined);
        if (tempo > 2.8) ctx.concluir();
      }

      if (momento === 'final' && tempo > 0.8 && !jogador.noAr && jogador.rapidez < 0.6) personagem.tocar('vitoria');
      else jogador.animar(personagem);
      for (const e of estrelas) e.rotation.y += dt * 2.6;
      const p = jogador.posicao;
      painel.linhas([
        [(240.1 + p.x * 0.4).toFixed(1), 'X-COORD'],
        [(159.2 + p.z * 0.35).toFixed(1), 'Y-COORD'],
        [(60.1 + p.y * 3).toFixed(1).padStart(5, '0'), 'Z-COORD'],
      ]);
      atualizarRadar();
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      visto.lerpVectors(antes.posicao, jogador.posicao, alfa);
      raiz.position.copy(visto);
      let giro = (jogador.rumo - antes.rumo) % TAU;
      if (giro > Math.PI) giro -= TAU;
      if (giro < -Math.PI) giro += TAU;
      raiz.quaternion.setFromAxisAngle(CIMA, antes.rumo + giro * alfa);
      const falta = girando > 0 ? limitar((girando - alfa / 60) / VOLTA_INTEIRA, 0, 1) : 0;
      raiz.quaternion.multiply(q.setFromAxisAngle(CIMA, falta * falta * (3 - 2 * falta) * TAU * sentidoDoGiro));
      raiz.quaternion.multiply(q.setFromAxisAngle(FRENTE, Math.sin(falta * Math.PI) * -0.22 * sentidoDoGiro + antes.inclinado + (jogador.inclinado - antes.inclinado) * alfa));
      raiz.visible = !(momento === 'corrida' && jogador.protegido > 1.4 && Math.floor(jogador.protegido * 12) % 3 === 2);
      personagem.atualizar(dt);
      gente.desenhar(alfa, dt);
      transito.desenhar(alfa, visto.z);
      poeira.atualizar(dt);
      faiscas.atualizar(dt);
      ceu.material.uniforms['deslocar']!.value += dt * 0.0012;
      filmar(alfa, dt);
      rua.desenhar(camera.three.position, relogio);
      v.set(visto.x + 1, 0, visto.z + 14);
      sol.seguir(v);
      const c = camera.three.position;
      const longe = Math.max(0.1, Math.hypot(c.x - visto.x, c.z - visto.z));
      const k = Math.min(0.65, 1.3 / longe);
      rebatedor.position.set(visto.x + (c.x - visto.x) * k - 0.5, visto.y + 1.9, visto.z + (c.z - visto.z) * k);
      rebatedor.intensity = filmagem.tomada === 'frente' ? 1.5 : filmagem.tomada && filmagem.tomada !== 'salto' ? 0.8 : 0.7 * limitar(longe / 1.5, 0.35, 1);
      esconderDaFrente(gente.ativas);
      reflexos.atualizar(camera.three, rua.solVisivel(camera.three.position), dt);
    },

    // Tudo o que vai para a placa de vídeo está na cena, e o motor libera a cena.
    encerrar() {},

    piloto: () => {
      if (momento !== 'corrida') return {};
      const c = piloto.comandos(jogador);
      return { ...c, x: filmagem.traduzir(c.x ?? 0) };
    },
  };

  /** Quem fica entre a câmera e o jogador some, para não tapar a vista. */
  function esconderDaFrente(pessoas: readonly Pessoa[]): void {
    const c = camera.three.position;
    for (const p of pessoas) {
      const { raiz } = p.figura;
      const perto = Math.hypot(raiz.position.x - c.x, raiz.position.z - c.z);
      // Entre a câmera e ele: distância até a linha que liga os dois.
      const [lx, lz] = [visto.x - c.x, visto.z - c.z];
      const t = limitar(((raiz.position.x - c.x) * lx + (raiz.position.z - c.z) * lz) / Math.max(0.01, lx * lx + lz * lz), 0, 1);
      const tapa = t > 0.02 && t < 0.72 && Math.hypot(raiz.position.x - c.x - lx * t, raiz.position.z - c.z - lz * t) < p.raio + 0.12;
      if (perto < 1 + p.raio * 0.5 || (tapa && filmagem.tomada !== 'salto')) raiz.visible = false;
    }
  }
}
