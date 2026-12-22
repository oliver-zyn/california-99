import { Fog, Quaternion, Vector3 } from 'three';
import { aproximar, limitar, TAU } from '../../motor/contas';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { Lente } from '../../motor/efeitos/lente';
import { Discos } from '../../motor/efeitos/particulas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import type { Contexto, Fase } from '../../motor/tipos';
import { AtrasDoOmbro, CORRENDO, type Plano } from './camera';
import { Rua, SOL } from './cenario';
import { Corredor } from './corredor';
import { AGENTES, Gentes, PEDESTRES } from './gente';
import {
  COMECO, CRUZAMENTOS, FIM, LADO_DIREITO, LADO_ESQUERDO, MARCOS, type Mapa, MEIO_FIO, PAREDE, paredesDaRua, RUA, sortearMapa,
} from './mapa';
import { Multidao, type Pessoa } from './multidao';
import { Mundo } from './mundo';
import { Piloto } from './piloto';
import { RadarDaRua } from './radar';
import { ensinarSons } from './sons';
import { Cruzamentos } from './transito';

type Momento = 'abertura' | 'corrida' | 'atropelado' | 'final';

/** O toldo sai 1,25 m da fachada; o resto é o corpo. */
const FORA_DO_TOLDO = PAREDE + 1.75;
const LONGITUDE = -118.33;
const LATITUDE = 34.1;
const ABERTURA = 3.4;
const FRENTE = new Vector3(0, 0, 1);
const CIMA = new Vector3(0, 1, 0);

/** MILO atravessa cinco quarteirões da calçada das estrelas, no meio da multidão. */
export default function calcada(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente, sorteio } = ctx;
  const mundo = new Mundo();
  const jogador = new Corredor(mundo);
  const transito = new Cruzamentos(semente);
  const gentes = new Gentes();
  const rua = new Rua();
  const radar = new RadarDaRua();
  const tela = new AtrasDoOmbro();
  const sol = new Sol({ direcao: SOL, sombra: 46, forca: 0.95, cor: '#ffdcae' });
  const poeira = new Discos(240, '#e8dcc8');
  const faiscas = new Discos(160, '#ffd23a', true);
  const lente = new Lente(SOL);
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
  const plano: Plano = { ...CORRENDO };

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
    tela.cortar(0, jogador.posicao, CORRENDO);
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
        x: mover.x, y: mover.y, pular: entrada.apertou('pular'), segurandoPulo: entrada.segurando('pular'),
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
    Object.assign(plano, CORRENDO);
    const { posicao: p, noAr, tempoNoAr } = jogador;
    if (jogador.estado === 'preso') {
      Object.assign(plano, { distancia: 2.7, altura: 1.5, mira: 1.2, volta: 0.75, desvio: 0 });
      return 3.4;
    }
    // O salto por cima dos agentes é visto de baixo, contra o céu.
    const agentes = [MARCOS.agentes, MARCOS.agentes3].some(z => p.z > z - 4 && p.z < z + 2.4);
    if (noAr && agentes && tempoNoAr > 0.08) {
      Object.assign(plano, { distancia: 3.3, altura: 0.35, mira: 1.7, campo: 66 });
      return 6;
    }
    if (noAr) Object.assign(plano, { distancia: 2.9, campo: 59 });
    if (jogador.rapidez > 7.6) Object.assign(plano, { distancia: 2.6, campo: 59 });
    return 4;
  }

  function filmar(dt: number): void {
    if (momento === 'abertura') {
      if (tempo < 2.1) {
        // De frente, recuando enquanto ele vem correndo.
        const t = tempo / 2.1;
        v.set(visto.x - 0.55 + t * 0.5, 1.5, visto.z + 2.15 - t * 0.35);
        w.set(visto.x + 0.28, 1.28, visto.z);
        camera.mirar({ posicao: v, olhar: w, campo: 50, taxa: Infinity }, dt);
        tela.cortar(0, visto, { ...CORRENDO, volta: 0.35, distancia: 2.2, desvio: 0.7 });
      } else tela.mirar(camera, visto, 0, CORRENDO, mundo, dt, 1.6);
      return;
    }
    if (momento === 'final') {
      const t = limitar(tempo / 2.6, 0, 1);
      v.set(visto.x + 1.9 - t * 0.7, 0.55 + t * 0.4, visto.z + 3.9 - t * 0.8);
      w.set(visto.x - 0.35, visto.y * 0.8 + 1.35, visto.z);
      camera.mirar({ posicao: v, olhar: w, campo: 58, taxa: Infinity }, dt);
      return;
    }
    if (momento === 'atropelado') {
      v.set(visto.x * 0.6, 2.7, visto.z - 4.6);
      w.set(visto.x, 0.6, visto.z);
      camera.mirar({ posicao: v, olhar: w, campo: 56, taxa: 5 }, dt);
      return;
    }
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
      ceu = criarCeu({ topo: '#26309c', horizonte: '#9aa4f2', sombraDaNuvem: '#8490e0', sol: SOL, corDoSol: '#ffc07a', cobertura: 0.36, repeticao: 2 });
      cena.add(ceu, sol, sol.target, luzAmbiente('#8d90c8', 0.42), rua.preenchimento, poeira, faiscas, lente);
      cena.fog = new Fog('#8a88d8', 120, 1100);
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
      guardar();
      visto.copy(jogador.posicao);
      momento = ctx.quieto ? 'corrida' : 'abertura';
      tela.cortar(0, visto, CORRENDO);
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
      raiz.quaternion.multiply(q.setFromAxisAngle(FRENTE, antes.inclinado + (jogador.inclinado - antes.inclinado) * alfa));
      raiz.visible = !(momento === 'corrida' && jogador.protegido > 1.4 && Math.floor(jogador.protegido * 12) % 3 === 2);
      personagem.atualizar(dt);
      gente.desenhar(alfa, dt);
      transito.desenhar(alfa, visto.z);
      poeira.atualizar(dt);
      faiscas.atualizar(dt);
      ceu.material.uniforms['deslocar']!.value += dt * 0.0012;
      filmar(dt);
      rua.desenhar(camera.three.position, relogio);
      v.set(visto.x + 1, 0, visto.z + 14);
      sol.seguir(v);
      esconderDaFrente(gente.ativas);
      lente.atualizar(camera.three, rua.solVisivel(camera.three.position), dt);
    },

    // Tudo o que vai para a placa de vídeo está na cena, e o motor libera a cena.
    encerrar() {},

    piloto: () => (momento === 'corrida' ? piloto.comandos(jogador) : {}),
  };

  /** Quem fica entre a câmera e o jogador some, para não tapar a vista. */
  function esconderDaFrente(pessoas: readonly Pessoa[]): void {
    const c = camera.three.position;
    for (const p of pessoas) {
      const { raiz } = p.figura;
      const perto = Math.hypot(raiz.position.x - c.x, raiz.position.z - c.z);
      if (perto < 0.75 + p.raio * 0.5) raiz.visible = false;
    }
  }
}
