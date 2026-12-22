import { Fog, Group, HemisphereLight, type Object3D, PointLight, Quaternion, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import { Elenco } from '../../motor/modelos';
import { CorteDaTerra } from '../../motor/painel/instrumentos';
import { Personagem } from '../../motor/personagem';
import type { Contexto, Fase, IdPersonagem } from '../../motor/tipos';
import { alcancar } from '../floresta/membros';
import { Chao, type Racha } from '../terremoto/chao';
import { criarPredios } from '../terremoto/cidade';
import { endireitar, torcer } from '../terremoto/elenco';
import { criarFachadas } from '../terremoto/fachadas';
import { criarLava } from '../terremoto/lava';
import { carregarTextura, CEU, comum, NEBLINA, pintarGrao, semTela, SOL } from '../terremoto/materiais';
import { criarMobiliario } from '../terremoto/mobiliario';
import { FASE_DA_FENDA, FENDA, TRECHOS } from '../terremoto/trajeto';
import { Caverna } from './caverna';
import { Creditos, PAGINAS, SEGUNDOS_POR_PAGINA } from './creditos';
import { CuboNoMundo } from './cubo';
import { Explosao } from './explosao';
import { Poco } from './poco';
import { type Retrato, retratar } from './retrato';
import { calor } from './rocha';
import { alturaDoCarro, ALTO, ateBater, BOCA, FREADA, livre, MERGULHO, type Perigo, QUEDA, RAIO_LIVRE, sortearDescida } from './roteiro';

type Momento = 'rua' | 'queda' | 'pouso' | 'roda' | 'fim' | 'desmaio';

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);
const PARA_O_LADO = 12;
const QUADRIL = 0.97;
/** Onde, no mundo, a rua da abertura fica: bem acima do poço. */
const RUA = ALTO + 60;
const MEIA_FENDA = 8.6;
const BEIRA = -9.2;
/** Segundos da abertura: corrida, salto e a passagem pela beira. */
const ABERTURA = { salto: 2.3, corte: 3.35, fim: 4.4 };
const POUSO = 2.5;
/** Segundos da roda, a partir do pouso de RAY. */
const RODA = { milo: 1.1, buck: 1.8, maos: 2.7, carga: 3.1, apaga: 4.3, estouro: 6.3 };
const CUBO = new Vector3(0, 1.3, 0);
/** Lugar de cada um em volta do cubo: ângulo e distância. */
const LUGARES: Record<IdPersonagem, [number, number]> = { ray: [-0.95, 1.4], dutch: [-2.5, 1.36], buck: [0.5, 1.42], milo: [1.6, 1.4] };
const TODOS = Object.keys(LUGARES) as IdPersonagem[];

/** A queda pela fenda até o centro da Terra, a roda em volta do cubo e o fim do jogo. */
export default function centro(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, semente, sorteio } = ctx;
  const descida = sortearDescida(semente);
  const corte = new CorteDaTerra();
  const creditos = new Creditos();
  const estrelas = descida.estrelas.map(e => ({ ...e, malha: criarEstrela() }));
  const passados = new Set<Perigo>();
  const sol = new Sol({ direcao: SOL, sombra: 44, forca: 0.7, cor: '#fff4e2' });
  const ambiente = luzAmbiente('#a3aede', 0.6);
  const brasas = new HemisphereLight('#3a2c4e', '#ff7022', 0);
  const lanterna = new PointLight('#ffd9b4', 6, 26, 1.1);
  const luzDoCubo = new PointLight('#d9d4ff', 0, 14, 1.2);
  const nevoa = new Fog(NEBLINA, 55, 330);
  const rua = new Group();
  const debaixo = new Group();
  let quatro: Record<IdPersonagem, Personagem>;
  let retratos: Retrato[] = [];
  let ceu: Object3D;
  let poco: Poco;
  let caverna: Caverna;
  let cubo: CuboNoMundo;
  let explosao: Explosao;
  let sons: Record<'vento' | 'lava', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'rua';
  let tempo = 0;
  let desdeOComeco = 0;
  let desce = QUEDA;
  let protegido = 0;
  let rodopio = 0;
  let girado = 0;
  /** Segundos desde o estouro. Continua a correr depois de `concluir`, enquanto o motor mostra o fim. */
  let depois = 0;
  let acabou = false;
  /** De 0 a 1 depois dos créditos. */
  let saiu = 0;
  let trocou = false;
  /** Quadros já desenhados: nos dois primeiros o que só aparece no fim passa pela placa de vídeo. */
  let quadros = 0;
  let bonusDeTempo = 0;
  /** Pontos desse bônus que já entraram no placar. */
  let bonusPago = 0;
  let resta = 0;
  const posicao = new Vector3();
  const vel = new Vector3();
  const chegada = new Vector3();
  const inclina = { lado: 0, frente: -0.8 };
  const antes = { posicao: new Vector3(), giro: new Quaternion(), tempo: 0 };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), tempo: 0 };
  const visto = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const fora = { x: 0, y: 0 };
  const corpos = TODOS.map(() => new Vector3());

  som.receita('gongo', (a, s, t, tom) => {
    for (const [f, x] of [[62, 0.6], [93, 0.35], [147, 0.22], [221, 0.12]] as const) a.nota(a.envelope(s, t, x, 3, 0.02), t, f * tom, f * tom * 0.98, 2.9, 'triangle');
    a.chiado(a.envelope(s, t, 0.3, 1.4), t, 1.4, 'bandpass', 900, 200, 0.8);
  });
  som.receita('carga', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 0.28, 3.4, 2.8), t, 90 * tom, 900 * tom, 3.2, 'sawtooth');
    a.nota(a.envelope(s, t, 0.2, 3.4, 2.8), t, 135 * tom, 1350 * tom, 3.2, 'triangle');
    a.chiado(a.envelope(s, t, 0.5, 3.4, 3), t, 3.4, 'bandpass', 400, 5200, 1);
  });
  som.receita('estouro', (a, s, t, tom) => {
    a.nota(a.envelope(s, t, 1, 2.2), t, 92 * tom, 22, 2, 'triangle');
    a.chiado(a.envelope(s, t, 1, 2.4), t, 2.4, 'lowpass', 6500, 120, 0.7);
    [0, 5, 9, 14, 19, 24].forEach((n, i) => {
      const f = 1050 * tom * 2 ** (n / 12);
      a.nota(a.envelope(s, t + 0.1 + i * 0.08, 0.09, 1.6), t + 0.1 + i * 0.08, f, f, 1.5, 'triangle');
    });
  });
  som.receita('quebra', (a, s, t, tom) => {
    a.chiado(a.envelope(s, t, 0.9, 0.3, 0.002), t, 0.3, 'bandpass', 900 * tom, 240, 0.9);
    a.nota(a.envelope(s, t, 0.8, 0.28), t, 120 * tom, 40, 0.24, 'triangle');
  });

  const lugarDe = (id: IdPersonagem, alvo: Vector3) => {
    const [a, d] = LUGARES[id];
    // Depois do estouro a roda aperta: é uma conversa.
    const perto = momento === 'fim' ? d * 0.75 : d;
    return alvo.set(Math.sin(a) * perto, 0, Math.cos(a) * perto);
  };

  function irPara(novo: Momento): void {
    momento = novo;
    tempo = 0;
  }

  function cairNoPoco(): void {
    irPara('queda');
    rua.visible = ceu.visible = false;
    debaixo.visible = true;
    posicao.set(0, ALTO, 0);
    vel.set(0, 0, 0);
    girado = 0;
    quatro.ray.misturar({ queda_livre: 1 }, 0.1);
    painel.cabecas(null);
    painel.aviso('DODGE!', 1.6);
    camera.cortar();
    posar();
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
  }

  function passoDaRua(dt: number): void {
    const { ray } = quatro;
    if (tempo > 0.3 && (entrada.apertou('pular') || entrada.apertou('acao'))) return cairNoPoco();
    if (tempo < ABERTURA.salto) {
      posicao.z = BEIRA + 0.3 - (ABERTURA.salto - tempo) * 7.6;
      if (Math.floor(tempo * 4.7) !== Math.floor((tempo - dt) * 4.7)) som.tocar('passo', { volume: 0.4 });
      if (tempo + dt >= ABERTURA.salto) {
        ray.misturar({ ar: 1 }, 0.12);
        som.tocar('pulo');
        vel.set(0, 5.4, 6.2);
      }
    } else {
      vel.y -= 13 * dt;
      posicao.addScaledVector(vel, dt);
      if (tempo - dt < ABERTURA.corte && tempo >= ABERTURA.corte) {
        ray.misturar({ queda_livre: 1 }, 0.4);
        som.tocar('zunido');
        camera.cortar();
      }
      if (tempo > ABERTURA.fim) cairNoPoco();
    }
  }

  function bater(o: Perigo): void {
    passados.add(o);
    protegido = 1.25;
    vel.x = fora.x * 13;
    vel.z = fora.y * 13;
    desce *= 0.4;
    rodopio = (sorteio.chance(0.5) ? 1 : -1) * 8;
    som.tocar(o.tipo === 'carro' ? 'lataria' : o.tipo === 'cristal' ? 'estrela' : 'quebra', { volume: 0.9, tom: o.tipo === 'cristal' ? 0.6 : 1 });
    camera.tremer(0.6);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.06);
    if (!placar.ferir(o.tipo === 'jato' ? 0.2 : 0.15)) irPara('desmaio');
  }

  function passoDaQueda(dt: number): void {
    protegido -= dt;
    const { x, y } = entrada.mover;
    const solta = protegido > 0.95 ? 0.2 : 1;
    vel.x = aproximar(vel.x, -x * PARA_O_LADO, 4.6 * solta, dt);
    vel.z = aproximar(vel.z, y * PARA_O_LADO, 4.6 * solta, dt);
    const alvo = entrada.segurando('especial') ? MERGULHO : entrada.segurando('pular') ? FREADA : QUEDA;
    desce = aproximar(desce, alvo, 1.7, dt);
    posicao.x += vel.x * dt;
    posicao.z += vel.z * dt;
    posicao.y -= desce * dt;
    const r = Math.hypot(posicao.x, posicao.z);
    if (r > RAIO_LIVRE) {
      const [nx, nz] = [posicao.x / r, posicao.z / r];
      posicao.x = nx * RAIO_LIVRE;
      posicao.z = nz * RAIO_LIVRE;
      const contra = vel.x * nx + vel.z * nz;
      if (contra > 0) {
        vel.x -= nx * contra;
        vel.z -= nz * contra;
      }
    }
    rodopio *= Math.exp(-1.9 * dt);
    girado += rodopio * dt;
    if (Math.abs(rodopio) < 1.5) girado += giroCurto(girado, 0) * (1 - Math.exp(-2.5 * dt));
    if (Math.floor(tempo * 3) !== Math.floor((tempo - dt) * 3)) placar.somar(desce / 2);

    for (const o of descida.perigos) {
      const altura = o.tipo === 'carro' ? alturaDoCarro(o, posicao.y) : o.y;
      const passou = posicao.y < (o.tipo === 'jato' ? o.y - o.comprido : altura);
      if (altura < posicao.y - 6 || (passou && passados.has(o))) continue;
      const d = ateBater(o, posicao.x, posicao.y, posicao.z, fora);
      if (d < 0) {
        if (protegido <= 0) {
          bater(o);
          if (momento !== 'queda') return;
        }
        posicao.x -= fora.x * d;
        posicao.z -= fora.y * d;
      } else if (d < 1.1 && !passados.has(o) && protegido <= 0) {
        passados.add(o);
        som.tocar('zunido', { volume: 0.9 });
        placar.somar(100);
        painel.bonus('CLOSE +100');
        camera.empurrar(3);
      }
    }
    v.copy(posicao);
    for (const e of estrelas) {
      if (!e.malha.visible || v.distanceToSquared(e.malha.position) > 2.6 ** 2) continue;
      e.malha.visible = false;
      placar.estrela();
      som.tocar('estrela');
      painel.bonus('STAR +250');
    }
    if (posicao.y < BOCA + 6) {
      irPara('pouso');
      chegada.copy(posicao);
      som.tocar('ronco');
      painel.aviso('LAND ON THE PLATFORM!', 1.6);
    }
  }

  /** O fim da queda: ele ainda empurra para os lados, e o vento o leva até a plataforma. */
  function passoDoPouso(dt: number): void {
    placar.devolverTempo(dt);
    const k = tempo / POUSO;
    rodopio = 0;
    girado = aproximar(girado, 0, 3, dt);
    lugarDe('ray', w);
    const leva = degrau(0, 0.9, k);
    posicao.x = misturar(chegada.x, w.x, leva);
    posicao.z = misturar(chegada.z, w.z, leva);
    posicao.y = misturar(chegada.y, QUADRIL, k ** 1.12);
    if (k < 1) return;
    irPara('roda');
    posicao.y = QUADRIL;
    placar.somar(500);
    painel.bonus('LANDING +500');
    pousar('ray');
    camera.cortar();
  }

  function pousar(id: IdPersonagem): void {
    const p = quatro[id];
    p.misturar({ prancha_base: 1 }, 0.05);
    som.tocar('pouso', { volume: 0.9 });
    som.tocar('gongo', { volume: 0.5 });
    camera.tremer(0.4);
    entrada.vibrar(0.6, 0.15);
  }

  /** Como no fim do clipe: o painel some e só ficam o cubo, os pontos e o relógio. */
  function apagarPainel(): void {
    painel.instrumento(null);
    painel.vida(false);
  }

  function passoDaRoda(dt: number): void {
    // O relógio só corre enquanto há o que fazer.
    placar.devolverTempo(dt);
    const pular = tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
    if (pular && tempo < RODA.estouro - 0.75) {
      // O que ficaria para trás acontece agora: todos de pé e o painel apagado.
      if (tempo < RODA.apaga) apagarPainel();
      for (const p of Object.values(quatro)) p.misturar({ parado: 1 }, 0.2);
      tempo = RODA.estouro - 0.75;
    }
    const passou = (t: number) => tempo - dt < t && tempo >= t;
    for (const id of ['milo', 'buck'] as const) {
      if (passou(RODA[id])) pousar(id);
      if (passou(RODA[id] + 0.55)) quatro[id].misturar({ parado: 1 }, 0.5);
    }
    if (passou(0.55)) quatro.ray.misturar({ parado: 1 }, 0.5);
    if (passou(RODA.carga)) som.tocar('carga', { volume: 0.9 });
    if (passou(RODA.apaga)) apagarPainel();
    if (tempo > RODA.carga) {
      const k = degrau(RODA.carga, RODA.estouro, tempo);
      camera.tremer(dt * (0.8 + k * 1.4));
      entrada.vibrar(k * 0.6, 0.05);
    }
    if (tempo < RODA.estouro) return;
    irPara('fim');
    for (const p of Object.values(quatro)) p.misturar({ parado: 1 }, 0);
    som.tocar('estouro');
    camera.tremer(1);
    entrada.vibrar(1, 0.9);
    resta = bonusDeTempo = placar.tempo;
    placar.somar(2000);
  }

  /** Dez pontos por segundo gasto. Soma só a diferença, para o arredondamento não comer nada. */
  function pagarBonus(gasto: number): void {
    const pontos = Math.round(gasto * 10);
    placar.somar(pontos - bonusPago);
    bonusPago = pontos;
  }

  function passoDoFim(dt: number): void {
    depois += dt;
    // O tempo que sobrou vira pontos, com o relógio correndo até zero.
    resta = bonusDeTempo * (1 - degrau(1.1, 4, tempo));
    pagarBonus(bonusDeTempo - resta);
    placar.tempo = Math.max(0.02, resta) + dt;
    if (tempo - dt < 2.4 && tempo >= 2.4) painel.instrumento(creditos);
    creditos.tempo = Math.max(0, tempo - 2.9);
    if (tempo - dt < 1.3 && tempo >= 1.3) painel.bonus('TIME BONUS');
    const pular = tempo > 1.2 && (entrada.apertou('pular') || entrada.apertou('acao'));
    if (!pular && creditos.tempo < PAGINAS.length * SEGUNDOS_POR_PAGINA) return;
    if (acabou) return;
    acabou = true;
    pagarBonus(bonusDeTempo);
    painel.instrumento(null);
    painel.linhas([]);
    ctx.concluir();
  }

  function posar(): void {
    agora.tempo = tempo;
    if (momento === 'rua') {
      agora.posicao.copy(posicao);
      agora.giro.setFromAxisAngle(ESQUERDA, -0.35 * degrau(ABERTURA.salto, ABERTURA.fim, tempo));
      return;
    }
    if (momento === 'roda' || momento === 'fim') {
      lugarDe('ray', agora.posicao);
      agora.giro.setFromAxisAngle(CIMA, LUGARES.ray[0] + Math.PI);
      return;
    }
    const cai = momento === 'pouso' ? degrau(0.55, 1, tempo / POUSO) : 0;
    agora.giro
      .setFromAxisAngle(CIMA, girado + cai * (LUGARES.ray[0] + Math.PI))
      .multiply(q.setFromAxisAngle(FRENTE, inclina.lado))
      .multiply(q.setFromAxisAngle(ESQUERDA, misturar(inclina.frente, 0, cai)));
    v.set(0, QUADRIL, 0).applyQuaternion(agora.giro);
    agora.posicao.copy(posicao).sub(v);
  }

  function medir(): void {
    const k = momento === 'rua' ? 0 : momento === 'queda' || momento === 'pouso' || momento === 'desmaio' ? limitar(1 - posicao.y / ALTO, 0, 1) : 1;
    calor.value = degrau(0.12, 0.6, k);
    if (momento !== 'fim' && !(momento === 'roda' && tempo >= RODA.apaga)) {
      corte.avanco = k * 0.62;
      corte.profundidade = k ** 1.5 * 26568;
      const s = 303 + Math.floor(desdeOComeco / 10);
      painel.linhas([
        [misturar(449.5, 223.9, k).toFixed(1), 'DISTANT'],
        [misturar(65.9, 180.5, k ** 1.2 * 0.9 + (momento === 'roda' ? degrau(0, RODA.estouro, tempo) * 0.1 : 0)).toFixed(1).padStart(5, '0'), 'TEMP'],
        [`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, 'TIME'],
      ]);
    } else if (!acabou) painel.linhas([]);
    const caindo = momento === 'queda' || momento === 'pouso' || momento === 'desmaio';
    sons.vento.ajustar(caindo ? 0.2 + desce / 110 : 0.03, caindo ? 0.6 + desce / 60 : 0.4);
    sons.lava.ajustar(k * 0.4, 0.35);
  }

  /** Luz e névoa: da rua clara ao breu do poço, e dali ao laranja do lago. */
  function iluminar(dt: number, k: number): void {
    const naRua = momento === 'rua';
    const naRoda = momento === 'roda' || momento === 'fim';
    const depoisDoEstouro = depois > 0 ? degrau(0, 0.9, depois) : 0;
    ambiente.intensity = Math.PI * (naRua ? 0.6 : misturar(0.2, 0.07, k));
    brasas.intensity = naRua ? 0 : Math.PI * misturar(0.16, 0.5, degrau(0.1, 0.9, k)) * misturar(1, 0.6, depoisDoEstouro);
    nevoa.color.set(naRua ? NEBLINA : '#000000');
    if (!naRua) nevoa.color.setRGB(misturar(0.05, 0.3, k), misturar(0.03, 0.075, k), misturar(0.024, 0.012, k));
    nevoa.near = naRua ? 55 : naRoda ? 14 : 8;
    nevoa.far = naRua ? 330 : naRoda ? 90 : misturar(95, 130, k);
    if (naRua) {
      sol.intensity = Math.PI * 0.62;
      sol.color.set('#fff4e2');
      sol.seguir(v.set(0, RUA, visto.z + 6));
    } else {
      // Embaixo da terra a mesma luz vira o clarão frio dos cristais, e quente depois do estouro.
      sol.intensity = Math.PI * (naRoda ? misturar(0.5, 0.92, depoisDoEstouro) : misturar(0.75, 0.3, k));
      sol.color.set(depois > 0 ? '#ffdcae' : naRoda ? '#cfd2ff' : '#ffc98a');
      sol.target.position.set(0, 0, 0);
      if (depois > 0) {
        // Luz de cinema: vem de cima e de lado, sempre pela frente de quem filma.
        const a = Math.atan2(camera.three.position.x, camera.three.position.z) - 0.85;
        sol.position.set(Math.sin(a) * 34, 24, Math.cos(a) * 34);
      } else if (naRoda) sol.position.set(-22, 34, 26);
      else {
        // No poço ela vem de cima, da rua que ficou para trás, e acompanha a queda.
        sol.position.set(visto.x + 14, visto.y + 60, visto.z - 9);
        sol.target.position.copy(visto);
      }
      sol.target.updateMatrixWorld();
    }
    lanterna.intensity = aproximar(lanterna.intensity, naRoda ? 2.4 : naRua ? 7 : misturar(9, 5, k), 4, dt);
    lanterna.position.copy(camera.three.position).lerp(visto, naRoda ? 0.25 : 0.55);
    lanterna.position.y += naRoda ? 0.6 : 0.4;
  }

  function filmar(dt: number): void {
    const { x, y, z } = visto;
    if (momento === 'rua') {
      if (agora.tempo < ABERTURA.corte) {
        v.set(x + 0.7, RUA + 1.75, z - 4.6);
        w.set(x + 0.25, RUA + 1.25, z + 2);
        return camera.mirar({ posicao: v, olhar: w, campo: 58, taxa: Infinity }, dt);
      }
      // Já dentro da fenda, colada na parede dourada, com ele passando.
      v.set(3.4, RUA - 9.5, 3.4);
      w.set(x, y + 0.9, z);
      return camera.mirar({ posicao: v, olhar: w, campo: 62, rolagem: 0.12, taxa: Infinity }, dt);
    }
    if (momento === 'queda' || momento === 'desmaio') {
      const k = degrau(QUEDA, MERGULHO, desce);
      v.set(x * 0.86 - vel.x * 0.02, y + 4.5 + k * 0.7, z * 0.86 - 1.15 - vel.z * 0.02);
      w.set(x * 0.95 + 0.42, y - 2.5, z * 0.95 - 0.1);
      if (momento === 'desmaio') v.y += tempo * 6;
      return camera.mirar({ posicao: v, olhar: w, campo: 66 + k * 12, rolagem: vel.x * 0.008, taxa: Infinity }, dt);
    }
    if (momento === 'pouso') {
      const k = tempo / POUSO;
      v.set(x * 0.8 + 0.6, y + misturar(4.6, 6.4, degrau(0, 0.6, k)), z * 0.8 - 1.2 - k * 1.6);
      w.set(x * 0.4 + 0.4, 0, z * 0.4);
      return camera.mirar({ posicao: v, olhar: w, campo: 66, rolagem: -0.35 * degrau(0, 1, k), taxa: 9 }, dt);
    }
    // A câmera dá a volta na roda, por fora da grade. O estouro esconde o corte para o outro lado.
    const naRoda = momento === 'roda';
    const a = naRoda ? -0.16 + tempo * 0.05 : 1.12 + depois * 0.13;
    const d = naRoda ? misturar(7, 6.2, degrau(0, RODA.estouro, tempo)) : 6.5;
    // Durante os créditos os quatro ficam à direita dos nomes; no fim, voltam para o meio.
    const deLado = naRoda ? 0.3 : 0.75 * degrau(2.2, 3.4, depois) * (1 - saiu);
    v.set(Math.sin(a) * d - Math.cos(a) * deLado, naRoda ? 1.4 : 1.3, Math.cos(a) * d + Math.sin(a) * deLado);
    w.set(-Math.cos(a) * deLado, naRoda ? 1.0 : 0.96, Math.sin(a) * deLado);
    camera.mirar({ posicao: v, olhar: w, campo: 25, taxa: (naRoda && tempo < 0.1) || depois < 0.1 ? Infinity : 7 }, dt);
  }

  /** Braços até o cubo, com a palma virada para ele. */
  function estender(p: Personagem, quanto: number): void {
    if (quanto <= 0.01) return;
    const [braco, antebraco, mao] = ['braco_D', 'antebraco_D', 'mao_D'].map(n => p.osso(n));
    if (!braco || !antebraco || !mao) return;
    p.raiz.updateWorldMatrix(true, true);
    p.posicaoDoOsso('mao_D', v);
    w.copy(p.raiz.position).setY(0).normalize().multiplyScalar(0.62).add(CUBO);
    const alvo = v.lerp(w, quanto).clone();
    const polo = new Vector3(0, -1, 0);
    alcancar(braco, antebraco, mao, alvo, polo);
  }

  function desenharOsQuatro(dt: number, alfa: number): void {
    const naRoda = momento === 'roda' || momento === 'fim';
    // Ao trocar de momento o tempo recomeça: aí não há de onde misturar.
    const t = momento === 'fim' ? 99 : misturar(Math.min(antes.tempo, agora.tempo), agora.tempo, alfa);
    for (const id of TODOS) {
      const p = quatro[id];
      if (id === 'ray') {
        p.raiz.visible = !(protegido > 0 && momento === 'queda' && Math.floor(protegido * 12) % 3 === 2);
      } else {
        const chega = id === 'dutch' ? -1 : RODA[id];
        const cai = Math.max(0, chega - t);
        p.raiz.visible = (naRoda && cai < 0.8) || (id === 'dutch' && momento === 'pouso');
        lugarDe(id, p.raiz.position).y = cai * 17;
        p.raiz.rotation.y = LUGARES[id][0] + Math.PI;
        if (cai > 0) p.misturar({ ar: 1 }, 0);
      }
      if (!p.raiz.visible) continue;
      p.atualizar(dt);
    }
    if (!naRoda) return;
    const maos = momento === 'roda' ? degrau(RODA.maos, RODA.maos + 0.7, t) : degrau(1.6, 0.4, depois);
    for (const id of TODOS) {
      const p = quatro[id];
      if (momento === 'roda' && maos > 0) torcer(p, 'coluna', ESQUERDA, 0.12 * maos);
      if (depois > 0.8) {
        // Conversam: cada um olha para um, depois para outro.
        const n = TODOS.indexOf(id);
        const fala = Math.sin(depois * 0.55 + n * 1.9);
        torcer(p, 'cabeca', CIMA, 0.5 * Math.tanh(fala * 2.4));
        torcer(p, 'peito', CIMA, 0.12 * Math.tanh(fala * 2.4));
      }
      estender(p, maos);
      p.raiz.getWorldPosition(corpos[TODOS.indexOf(id)]!);
    }
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      const [pedra, relevo, paredao, relevoDoParedao] = await Promise.all(
        ['terremoto/estrato.webp', 'terremoto/estrato_relevo.webp', 'centro/paredao.webp', 'centro/paredao_relevo.webp'].map(carregarTextura),
      ) as [Awaited<ReturnType<typeof carregarTextura>>, Awaited<ReturnType<typeof carregarTextura>>, Awaited<ReturnType<typeof carregarTextura>>, Awaited<ReturnType<typeof carregarTextura>>];
      const grao = pintarGrao();
      await pausa(0.2);
      // A rua em que DUTCH caiu, com a mesma fenda aberta no meio.
      const doLocal = FENDA - TRECHOS[3]!.de;
      const fenda: Racha = { s: doLocal, meia: MEIA_FENDA, fase: FASE_DA_FENDA, fundo: 34 };
      const chao = new Chao(3, { grao, pedra, relevo, lava: () => criarLava(grao, comum.tempo, 0.035, 1, 0.12) }, [fenda]);
      rua.add(chao, criarPredios(3, criarFachadas(), semente, null), criarMobiliario(3, semente, []));
      rua.position.set(0, RUA, -doLocal);
      ceu = criarCeu({ topo: CEU.topo, horizonte: CEU.horizonte, nuvem: '#eef2ff', sombraDaNuvem: '#a9b6ea', cobertura: 0.35, sol: SOL, repeticao: 2 });
      cena.add(rua, ceu);
      await pausa(0.5);

      const pedraria = { pedra: paredao, relevo: relevoDoParedao };
      poco = new Poco(descida, pedraria, grao, comum.tempo);
      await pausa(0.65);
      caverna = new Caverna(pedraria, grao, comum.tempo, semente);
      await pausa(0.8);
      const elenco = new Elenco();
      if (!semTela) await elenco.carregar();
      const criar = (id: IdPersonagem) => (semTela ? new Personagem(id) : elenco.criar(id));
      quatro = Object.fromEntries(TODOS.map(id => [id, criar(id)])) as Record<IdPersonagem, Personagem>;
      retratos = TODOS.map(id => retratar(quatro[id]));
      cubo = new CuboNoMundo([criar('buck'), criar('milo')]);
      cubo.position.copy(CUBO);
      explosao = new Explosao(comum.tempo, CUBO);
      for (const e of estrelas) {
        e.malha.position.set(e.x, e.y, e.z);
        e.malha.scale.setScalar(1.5);
        debaixo.add(e.malha);
      }
      debaixo.add(poco, caverna, cubo, explosao);
      cena.add(debaixo, ...TODOS.map(id => quatro[id].raiz));
      cena.add(sol, sol.target, ambiente, brasas, lanterna, luzDoCubo);
      luzDoCubo.position.copy(CUBO);
      cena.fog = nevoa;
      ctx.personagem.raiz.visible = false;
      cena.add(ctx.personagem.raiz);
      sons = { vento: som.continuo('vento'), lava: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      comum.forca.value = 0.35;
      painel.instrumento(corte);
      for (const id of TODOS) quatro[id].raiz.visible = id === 'ray';
      if (ctx.quieto) cairNoPoco();
      else {
        debaixo.visible = false;
        posicao.set(0, RUA, BEIRA + 0.3 - ABERTURA.salto * 7.6);
        quatro.ray.misturar({ correr: 1 }, 0);
        painel.cabecas('ray');
        painel.aviso('JUMP IN, RAY!', 1.8);
      }
      posar();
      antes.posicao.copy(agora.posicao);
      antes.giro.copy(agora.giro);
    },

    passo(dt) {
      antes.posicao.copy(agora.posicao);
      antes.giro.copy(agora.giro);
      antes.tempo = agora.tempo;
      tempo += dt;
      desdeOComeco += dt;
      if (momento === 'rua') passoDaRua(dt);
      else if (momento === 'queda') passoDaQueda(dt);
      else if (momento === 'pouso') passoDoPouso(dt);
      else if (momento === 'roda') passoDaRoda(dt);
      else if (momento === 'fim') passoDoFim(dt);
      else {
        posicao.y -= desce * dt;
        girado += dt * 7;
        if (tempo > 1.4) ctx.falhar();
      }
      const mergulha = degrau(QUEDA + 2, MERGULHO, desce);
      const abre = degrau(QUEDA - 2, FREADA, desce);
      inclina.lado = aproximar(inclina.lado, limitar(-vel.x / PARA_O_LADO, -1, 1) * 0.5, 6, dt);
      inclina.frente = aproximar(inclina.frente, -0.8 - mergulha * 0.5 + abre * 0.75 + limitar(vel.z / PARA_O_LADO, -1, 1) * 0.25, 5, dt);
      posar();
      medir();
      for (const e of estrelas) e.malha.rotation.y += dt * 2.6;
    },

    desenhar(alfa, dt) {
      // Depois do fim o motor só desenha: a câmera segue dando a volta.
      if (acabou) {
        depois += dt;
        saiu = Math.min(1, saiu + dt / 1.5);
        desdeOComeco += dt;
      }
      // O motor acaba o jogo com o relógio em zero, então o passo guarda um resto; na tela é 0:00.
      if (momento === 'fim' && (acabou || resta <= 0)) placar.tempo = 0;
      comum.tempo.value = desdeOComeco - (1 - alfa) / 60;
      const { ray } = quatro;
      ray.raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      ray.raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      visto.copy(ray.raiz.position);
      if (momento !== 'rua' && momento !== 'roda' && momento !== 'fim') visto.add(v.set(0, QUADRIL, 0).applyQuaternion(ray.raiz.quaternion));
      ctx.personagem.raiz.position.copy(visto);
      endireitar();
      desenharOsQuatro(dt, alfa);

      const k = momento === 'rua' ? 0 : momento === 'queda' || momento === 'pouso' || momento === 'desmaio' ? limitar(1 - visto.y / ALTO, 0, 1) : 1;
      if (quadros < 2) {
        const primeiro = quadros++ === 0;
        for (const r of retratos) r.trocar(primeiro);
        if (primeiro) {
          cena.add(explosao);
          explosao.aquecer();
        } else debaixo.add(explosao);
      }
      if (debaixo.visible) {
        poco.visible = momento === 'queda' || momento === 'pouso' || momento === 'desmaio';
        if (poco.visible) poco.desenhar(visto.y, desdeOComeco);
        caverna.visible = visto.y < 230;
        if (caverna.visible) caverna.desenhar(desdeOComeco);
        cubo.visible = caverna.visible && depois < 0.25;
        cubo.rotation.set(0.12 * Math.sin(desdeOComeco * 0.9), 0.45 + desdeOComeco * 0.55, 0.1 * Math.sin(desdeOComeco * 0.7));
        cubo.position.y = CUBO.y + Math.sin(desdeOComeco * 1.8) * 0.03;
        const carga = momento === 'roda' ? degrau(RODA.carga, RODA.estouro, agora.tempo) : momento === 'fim' ? 1 : 0;
        cubo.acende = carga ** 2;
        cubo.atualizar(dt);
        luzDoCubo.intensity = (momento === 'roda' || momento === 'fim' ? 3 + carga * 60 : 0) * (depois > 0 ? degrau(1.1, 0, depois) : 1);
        if (depois > 0.06 && !trocou) {
          trocou = true;
          for (const r of retratos) r.trocar(true);
        }
        filmar(dt);
        camera.three.updateMatrixWorld();
        explosao.enquadrar(camera.three, corpos);
        explosao.desenhar(carga, depois, corpos);
      } else filmar(dt);
      iluminar(dt, k);
    },

    encerrar() {
      for (const x of Object.values(sons ?? {})) x.parar();
      cubo?.soltar();
      for (const r of retratos) r.soltar();
      ctx.personagem.raiz.visible = true;
      comum.forca.value = calor.value = 0;
      endireitar();
    },

    piloto() {
      if (momento === 'queda') {
        const { x, y, z } = posicao;
        const estrela = estrelas.find(e => e.malha.visible && y > e.y && y - e.y < 34);
        const alvo = estrela && y - estrela.y < 16 ? estrela : livre(descida.perigos, y, estrela?.x ?? x, estrela?.z ?? z);
        const [dx, dz] = [alvo.x - x, alvo.z - z];
        return { x: limitar(-(dx * 0.7 - vel.x * 0.08), -1, 1), y: limitar(dz * 0.7 - vel.z * 0.08, -1, 1) };
      }
      // Pula a abertura, a roda e os créditos, como quem já viu.
      return { pular: momento !== 'pouso' && Math.floor(desdeOComeco * 4) % 2 === 0 };
    },
  };
}

