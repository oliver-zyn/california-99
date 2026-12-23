import { Fog, Quaternion, Vector3 } from 'three';
import { TAU, degrau, limitar } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Discos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import type { Contexto, Fase } from '../../motor/tipos';
import { AtrasDoOmbro, type Plano } from '../calcada/camera';
import { Corredor } from '../calcada/corredor';
import { Mundo } from '../calcada/mundo';
import { RadarDaRua } from '../calcada/radar';
import { ensinarSons } from '../calcada/sons';
import { desfazer, guardar as guardarOsso } from '../centro/poses';
import { Estudio } from './cenario';
import { Elenco } from './elenco';
import { Equipe } from './equipe';
import { Filmagem, maisPertoAdiante, PERTO, planoDoTrecho } from './filmagem';
import { Luzes } from './luzes';
import { CANCELA, CAVALETE, CHEGADA, type IdSala, type Mapa, PORTAS, SALAS, salaEm, sortearMapa, Trilho } from './mapa';
import { Mecanismos } from './mecanismos';
import { Piloto } from './piloto';

type Momento = 'abertura' | 'corrida' | 'expulso' | 'final';

/** Metros do trilho de onde se recomeça no pátio, que é comprido. */
const VOLTAS = [66, 97] as const;
const LONGITUDE = -118.34;
const LATITUDE = 34.08;
const COMECO = 2;
const ABERTURA = 3;
/** Onde ele para no fim: entre o quadro e o esboço, sem tapar nenhum dos dois. */
const PARADA = { x: CAVALETE.x - 1.45, z: CAVALETE.z - 1.95 } as const;
/** Para onde ele olha parado: de lado para a câmera, de frente para o quadro. */
const RUMO_FINAL = 0.72;
const FINAL = 5.2;
const FRENTE = new Vector3(0, 0, 1);
const CIMA = new Vector3(0, 1, 0);
const ESQUERDA = new Vector3(1, 0, 0);
const ORDEM_VAZIA = { x: 0, y: 0, pular: false, segurandoPulo: false, empurrar: false, disparar: false };

/** MILO invade o estúdio e atravessa quatro cenários até o cavalete. */
export default function estudio(ctx: Contexto): Fase {
  const { cena, camera, entrada, controles, painel, placar, som, personagem, semente, sorteio } = ctx;
  const mundo = new Mundo();
  const jogador = new Corredor(mundo);
  const trilho = new Trilho();
  const elenco = new Elenco();
  const cenario = new Estudio();
  const luzes = new Luzes(trilho);
  const radar = new RadarDaRua();
  const tela = new AtrasDoOmbro();
  const filmagem = new Filmagem();
  const poeira = new Discos(200, '#d8d0c8');
  const faiscas = new Discos(220, '#ffd23a', true);
  const fogo = new Discos(160, '#ff7a1e', true);
  fogo.gravidade = 0.6;
  fogo.arrasto = 2.6;
  const estrelas: ReturnType<typeof criarEstrela>[] = [];
  let ceu: Ceu;
  let mapa: Mapa;
  let mecanismos: Mecanismos;
  let piloto: Piloto;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let relogio = 0;
  let sala: IdSala = 'patio';
  /** Metros do trilho já andados, e os do ponto de onde se recomeça. */
  let s = 0;
  let porta = 0;
  let combo = 0;
  let proximoTiro = 0;
  const antes = { posicao: new Vector3(), rumo: 0, inclinado: 0 };
  const visto = new Vector3();
  const v = new Vector3();
  const w = new Vector3();
  const q = new Quaternion();
  const plano: Plano = { ...PERTO };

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
  const levarSusto = (tremor: number) => {
    camera.tremer(tremor);
    entrada.vibrar(0.6, 0.15);
    jogador.protegido = 1.1;
  };

  const equipe = new Equipe(mundo, trilho, {
    esbarrou(p) {
      jogador.tropecar();
      levarSusto(0.25);
      som.tocar('esbarrao');
      som.tocar('ei', { volume: 0.8, tom: p.alguem.modelo === 'cavaleiro' ? 0.7 : 1 });
      perder(2);
    },
    agarrou() {
      som.tocar('esbarrao', { tom: 0.8 });
      som.tocar('ei', { tom: 0.85 });
      camera.tremer(0.25);
      entrada.vibrar(0.7, 0.2);
      perder(3);
    },
    soltou() {
      som.tocar('empurrao');
      camera.tremer(0.15);
    },
    expulsou: () => expulsar(),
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
  });

  jogador.aoPular = () => som.tocar('pulo', { volume: 0.55, tom: 1.2 });
  jogador.aoEmpurrar = () => som.tocar('empurrao', { volume: 0.7 });
  jogador.aoPisar = rapidez => som.tocar('passo', { volume: 0.1 + rapidez * 0.022, tom: sala === 'castelo' || sala === 'atelie' ? 1.25 : 1 });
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

  function faiscar(onde: Vector3, quantos: number, forca = 3): void {
    for (let i = 0; i < quantos; i++) {
      w.set(sorteio.entre(-forca, forca), sorteio.entre(-1, forca * 1.6), sorteio.entre(-forca, forca));
      faiscas.emitir({ posicao: onde, velocidade: w, vida: 0.6, tamanho: 0.12 });
    }
  }

  /** Batalha de maquete por cima do cenário do espaço: um raio e uma explosão adiante de quem corre. */
  function batalhar(): void {
    if (sala !== 'espaco' || relogio < proximoTiro) return;
    proximoTiro = relogio + sorteio.entre(2.2, 4);
    const { x0, x1, z0, z1 } = SALAS.espaco;
    const a = tela.rumo + sorteio.entre(-0.45, 0.45);
    v.set(limitar(visto.x + Math.sin(a) * 17, x0 + 2, x1 - 2), sorteio.entre(3.6, 6), limitar(visto.z + Math.cos(a) * 17, z0 + 2, z1 - 2));
    const lado = sorteio.chance(0.5) ? 1 : -1;
    w.set(v.x + Math.cos(a) * 16 * lado, v.y + sorteio.entre(0.6, 1.6), v.z - Math.sin(a) * 16 * lado);
    cenario.atirar(w, v, relogio);
    som.tocar('zunido', { volume: 0.22, tom: 1.7 });
    faiscar(v, 34, 4.5);
    const onde = v.clone();
    for (let i = 0; i < 46; i++) {
      w.set(sorteio.entre(-1, 1), sorteio.entre(-1, 1), sorteio.entre(-1, 1)).multiplyScalar(i < 18 ? 1.4 : 4.4);
      fogo.emitir({ posicao: onde, velocidade: w, espalhar: 0.6, vida: sorteio.entre(0.4, 1), tamanho: i < 18 ? sorteio.entre(1, 1.9) : sorteio.entre(0.3, 0.9), alfa: 0.4 });
    }
  }

  function ferir(quanto: number): boolean {
    const vivo = placar.ferir(quanto);
    if (!vivo) ctx.falhar();
    return vivo;
  }

  /** Seguraram tempo demais: rua. Volta para o último ponto com menos vida. */
  function expulsar(): void {
    momento = 'expulso';
    tempo = 0;
    jogador.cair(-Math.sin(tela.rumo) * 4, -Math.cos(tela.rumo) * 4, 3.4);
    som.tocar('batida');
    painel.aviso('OUT!', 1.4);
    camera.tremer(0.6);
    entrada.vibrar(1, 0.35);
    ferir(0.2);
    perder(5);
  }

  function voltar(): void {
    momento = 'corrida';
    s = porta;
    const [x, z] = trilho.ponto(s);
    jogador.por(x, 0, z, trilho.rumo(s));
    jogador.protegido = 2.2;
    equipe.recuar(s);
    entrar(salaEm(x, z, sala));
    guardar();
    filmagem.parar(jogador.posicao);
    tela.cortar(trilho.rumo(s), jogador.posicao, planoDoTrecho(s, plano));
    camera.cortar();
  }

  function entrar(nova: IdSala): void {
    if (nova === sala) return;
    sala = nova;
    luzes.trocar(nova);
    cenario.mostrar(nova);
  }

  function pegarEstrelas(): void {
    v.copy(jogador.posicao).setY(jogador.posicao.y + 1.1);
    for (const e of estrelas) {
      if (!e.visible || v.distanceTo(e.position) > 1.35) continue;
      e.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
      faiscar(e.position, 40);
    }
  }

  function terminar(): void {
    momento = 'final';
    tempo = 0;
    equipe.largar(jogador);
    const ultima = estrelas.at(-1);
    if (ultima?.visible) {
      ultima.visible = false;
      placar.estrela();
      som.tocar('estrela');
      faiscar(ultima.position, 60);
    }
    placar.devolverTempo(20);
    ganhar(500, 'MASTERPIECE');
    som.tocar('zunido', { tom: 0.8 });
    painel.cabecas(personagem.id);
  }

  /** No fim, ele se inclina para olhar o quadro de perto. */
  function espiar(t: number): void {
    const k = degrau(1.3, 2.4, t);
    if (k <= 0) return;
    for (const [osso, graus] of [['coluna', 20], ['peito', 14], ['pescoco', 8], ['cabeca', -14]] as const) {
      guardarOsso(personagem.osso(osso));
      personagem.girarOsso(osso, ESQUERDA, (graus * k * Math.PI) / 180);
    }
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
        x: mover.x, y: mover.y, pular: entrada.apertou('pular'), segurandoPulo: entrada.segurando('pular'),
        empurrar: entrada.apertou('acao'), disparar: entrada.segurando('especial'),
      },
      tela.rumo,
    );
    const p = jogador.posicao;
    s = trilho.onde(p.x, p.z, s);
    equipe.passo(dt, jogador, sala, s, apertou);
    if (momento !== 'corrida') return;
    pegarEstrelas();

    const nova = salaEm(p.x, p.z, sala);
    if (nova !== sala) {
      const chegou = PORTAS.find(o => o.de === sala && o.para === nova);
      entrar(nova);
      const agora = chegou ? trilho.onde(chegou.x, chegou.z, s) + 2.5 : 0;
      if (agora > porta) {
        porta = agora;
        placar.devolverTempo(6);
        placar.somar(150);
        painel.aviso('+6 SEC', 1.2);
        som.tocar('confirmar');
      }
    }
    for (const volta of VOLTAS) if (s > volta) porta = Math.max(porta, volta);
    if (Math.hypot(p.x - CHEGADA.x, p.z - CHEGADA.z) < CHEGADA.raio) terminar();
  }

  function atualizarRadar(): void {
    const p = jogador.posicao;
    const { alcance } = radar;
    const [sen, cos] = [Math.sin(tela.rumo), Math.cos(tela.rumo)];
    // Metros à direita e à frente de quem está no centro.
    const ver = (x: number, z: number): [number, number] => {
      const [dx, dz] = [x - p.x, z - p.z];
      return [dz * sen - dx * cos, dx * sen + dz * cos];
    };
    radar.contatos = equipe.ativas
      .map(o => ({ em: ver(o.posicao.x, o.posicao.z), raio: o.persegue ? 1 : 0.55 }))
      .filter(o => Math.hypot(...o.em) < alcance)
      .map(({ em, raio }) => ({ x: em[0], z: em[1], raio, tipo: 'pessoa' as const }));
    const linhas: [number, number, number, number][] = [];
    mundo.perto(p.x, p.z, alcance, o => {
      if (o.topo < 0.5) return;
      const cantos = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ver(o.x + a! * o.hx, o.z + b! * o.hz));
      cantos.forEach((c, i) => linhas.push([...c, ...cantos[(i + 1) % 4]!]));
    });
    radar.paredes = linhas;
    // Virar à direita diminui o rumo e aumenta a bússola.
    radar.rumo = -(tela.rumo * 180) / Math.PI;
  }

  /** Metros até o perigo mais perto que está à frente: quem pega, raio, barril ou grade. */
  function perigoAdiante(): number {
    const { x, z } = jogador.posicao;
    const lugares: [number, number][] = equipe.ativas.filter(p => p.persegue && !p.fora).map(p => [p.posicao.x, p.posicao.z]);
    for (const l of mecanismos.lasers) if (z > l.z0 && z < l.z1) lugares.push([l.x, z]);
    if (sala === 'castelo') {
      for (const b of mecanismos.barris) lugares.push([b.x, b.z]);
      for (const g of mecanismos.grades) lugares.push([g.x, z]);
    }
    return maisPertoAdiante(x, z, jogador.rumo, lugares);
  }

  function escolherPlano(): number {
    planoDoTrecho(s, plano);
    if (jogador.estado === 'preso') {
      Object.assign(plano, { distancia: 2.1, altura: 1.35, mira: 1.25, volta: 0.75, desvio: 0 });
      return 3.4;
    }
    const { posicao: p, noAr, tempoNoAr } = jogador;
    // O salto da cancela é visto de baixo, como no clipe.
    if (noAr && tempoNoAr > 0.08 && sala === 'patio' && Math.abs(p.z - CANCELA) < 3) {
      Object.assign(plano, { distancia: 2.5, altura: 0.5, mira: 1.4, campo: 64 });
      return 6;
    }
    if (noAr) Object.assign(plano, { distancia: 2.2, campo: 60 });
    else if (jogador.rapidez > 7.6) Object.assign(plano, { distancia: plano.distancia + 0.2, campo: 61 });
    return 4;
  }

  function filmar(alfa: number, dt: number): void {
    const relogioDoPlano = noDesenho(tempo, alfa);
    if (momento === 'abertura') {
      planoDoTrecho(s, plano);
      if (relogioDoPlano < 1.6) {
        // De frente e do chão, recuando mais devagar do que ele chega.
        const t = relogioDoPlano / 1.6;
        v.set(0.95 + t * 0.2, 0.34 + t * 0.2, COMECO + 4.7 + t * 1.7);
        w.set(visto.x + 0.1, 1.2, visto.z);
        camera.mirar({ posicao: v, olhar: w, campo: 50, taxa: Infinity }, dt);
        tela.cortar(0, visto, { ...plano, distancia: 2.2 });
      } else tela.mirar(camera, visto, 0, plano, mundo, dt, 2);
      return;
    }
    if (momento === 'final') {
      const t = limitar(relogioDoPlano / (FINAL - 1), 0, 1);
      if (relogioDoPlano < 0.9) {
        // Ainda atrás da equipe, com a câmera de cinema cortada pela borda.
        v.set(CAVALETE.x - 3.1, 1.35, CAVALETE.z - 8.2);
        w.set(CAVALETE.x - 0.9, 1.45, CAVALETE.z - 1);
        camera.mirar({ posicao: v, olhar: w, campo: 44, taxa: 5 }, dt);
        return;
      }
      v.set(CAVALETE.x - 1.15 + t * 0.2, 1.25 + t * 0.1, CAVALETE.z - 6.1 + t * 0.8);
      w.set(CAVALETE.x - 0.45, 1.42, CAVALETE.z - 0.6);
      camera.mirar({ posicao: v, olhar: w, campo: 46, taxa: Infinity }, dt);
      return;
    }
    const taxa = momento === 'expulso' ? 3 : escolherPlano();
    const rumo = trilho.rumo(s + 0.5);
    // A câmera atrasa. Quem salta ou corta de lado sairia do quadro se ela não mirasse um pouco adiante.
    const { velocidade } = jogador;
    const [dx, dz] = [Math.cos(tela.rumo), -Math.sin(tela.rumo)];
    const deLado = (velocidade.x * dx + velocidade.z * dz) * 0.06;
    const alvo = v.set(visto.x + dx * deLado, Math.max(0, visto.y + velocidade.y * 0.09), visto.z + dz * deLado);
    tela.mirar(camera, alvo, rumo, plano, mundo, dt, taxa, 3);
    if (momento !== 'corrida') return;
    if (filmagem.filmar(camera, { jogador, visto, sala, perigo: perigoAdiante() }, dt) !== 'volta') return;
    tela.cortar(tela.rumo, alvo, plano);
    tela.mirar(camera, alvo, rumo, plano, mundo, 0, taxa, 3);
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      ensinarSons(som);
      mapa = sortearMapa(semente);
      mundo.por(...mapa.solidos);
      mecanismos = new Mecanismos(mapa, mundo, {
        laser() {
          jogador.tropecar();
          levarSusto(0.35);
          som.tocar('esbarrao', { tom: 1.8 });
          v.copy(jogador.posicao).setY(0.6);
          faiscar(v, 26, 2.4);
          if (ferir(0.08)) perder(2);
        },
        barril(sentido) {
          jogador.cair(sentido * 4.5, 0, 3.6);
          levarSusto(0.5);
          som.tocar('batida');
          if (ferir(0.08)) perder(2);
        },
        grade(x, z) {
          const longe = Math.hypot(jogador.posicao.x - x, jogador.posicao.z - z);
          if (longe > 22 || sala !== 'castelo') return;
          som.tocar('lataria', { volume: 0.5 * (1 - longe / 22), tom: 0.7 });
          if (longe < 9) camera.tremer(0.18);
        },
      });
      piloto = new Piloto(mundo, trilho, equipe, mecanismos);
      await elenco.carregar(new Set(mapa.gente.map(g => g.modelo)));
      await pausa(0.4);
      await cenario.carregar(mapa, mecanismos);
      await pausa(0.85);
      equipe.povoar(cena, elenco, mapa.gente, semente);
      ceu = criarCeu({ topo: '#2f4fae', horizonte: '#a9bdf0', sombraDaNuvem: '#8b9ad8', cobertura: 0.55, repeticao: 2 });
      cena.add(cenario.raiz, ceu, luzes.raiz, poeira, faiscas, fogo);
      cena.fog = new Fog('#8f9ccc', 120, 900);
      for (const lugar of mapa.estrelas) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.y, lugar.z);
        estrelas.push(e);
        cena.add(e);
      }
      cena.add(personagem.raiz);
      progresso(1);
    },

    iniciar() {
      jogador.por(0, 0, COMECO, 0);
      s = porta = trilho.onde(0, COMECO, 16);
      guardar();
      visto.copy(jogador.posicao);
      momento = ctx.quieto ? 'corrida' : 'abertura';
      cenario.mostrar(sala);
      filmagem.parar(visto);
      tela.cortar(0, visto, planoDoTrecho(s, plano));
      painel.localizar(LONGITUDE, LATITUDE, radar);
      radar.alcance = 15;
      personagem.tocar(ctx.quieto ? 'parado' : 'correr', { transicao: 0 });
    },

    passo(dt) {
      guardar();
      tempo += dt;
      controles.modo(momento !== 'corrida' ? null : jogador.estado === 'preso' ? 'preso' : 'a pé');
      relogio += dt;
      mecanismos.passo(relogio, jogador);
      if (momento === 'abertura') {
        placar.devolverTempo(dt);
        jogador.passo(dt, { ...ORDEM_VAZIA, y: 0.5 }, 0);
        equipe.passo(dt, jogador, sala, s, false);
        const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
        if (tempo > ABERTURA || pular) {
          momento = 'corrida';
          painel.aviso('GO!');
          som.tocar('zunido', { volume: 0.5 });
        }
      } else if (momento === 'corrida') passoDaCorrida(dt);
      else if (momento === 'expulso') {
        jogador.passo(dt, ORDEM_VAZIA, tela.rumo);
        equipe.assistir();
        if (tempo > 1.5) voltar();
      } else {
        // Anda até parar na frente do quadro.
        const falta = Math.hypot(PARADA.x - jogador.posicao.x, PARADA.z - jogador.posicao.z);
        const rumo = Math.atan2(PARADA.x - jogador.posicao.x, PARADA.z - jogador.posicao.z);
        jogador.passo(dt, { ...ORDEM_VAZIA, y: falta > 0.35 && tempo < 2 ? 0.45 : 0 }, falta > 0.35 ? rumo : 0);
        if (falta <= 0.35 || tempo >= 2) jogador.rumo += (RUMO_FINAL - jogador.rumo) * (1 - Math.exp(-6 * dt));
        equipe.assistir();
        if (tempo > FINAL) ctx.concluir();
      }

      if (momento === 'final' && tempo > 1 && !jogador.noAr && jogador.rapidez < 0.6) personagem.tocar('parado', { transicao: 0.3 });
      else jogador.animar(personagem);
      for (const e of estrelas) e.rotation.y += dt * 2.6;
      const p = jogador.posicao;
      painel.linhas([
        [(240.4 - p.x * 0.28).toFixed(1), 'X-COORD'],
        [(161.2 + p.z * 0.11).toFixed(1), 'Y-COORD'],
        [(60.2 + p.y * 3).toFixed(1).padStart(5, '0'), 'Z-COORD'],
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
      raiz.quaternion.multiply(q.setFromAxisAngle(FRENTE, antes.inclinado + (jogador.inclinado - antes.inclinado) * alfa));
      raiz.visible = !(momento === 'corrida' && jogador.protegido > 1.4 && Math.floor(jogador.protegido * 12) % 3 === 2);
      desfazer();
      personagem.atualizar(dt);
      if (momento === 'final') espiar(noDesenho(tempo, alfa));
      equipe.desenhar(alfa, dt);
      cenario.desenhar(mecanismos, alfa, relogio);
      poeira.atualizar(dt);
      faiscas.atualizar(dt);
      fogo.atualizar(dt);
      batalhar();
      ceu.material.uniforms['deslocar']!.value += dt * 0.0012;
      ceu.visible = sala === 'patio' || visto.x > SALAS.espaco.x1 - 5;
      filmar(alfa, dt);
      const olho = camera.three.position;
      v.set(visto.x + Math.sin(tela.rumo) * 14, 0, visto.z + Math.cos(tela.rumo) * 14);
      luzes.atualizar(v, visto, s, olho, tela.rumo, cenario.nave, relogio, dt);
      equipe.enquadrar(camera.three);
    },

    // Tudo o que vai para a placa de vídeo está na cena, e o motor libera a cena.
    encerrar() {
      desfazer();
    },

    piloto: () => (momento === 'corrida' ? piloto.comandos(jogador, s, tela.rumo) : {}),
  };
}
