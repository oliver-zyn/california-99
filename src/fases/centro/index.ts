import { Color, CylinderGeometry, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, type Object3D, PointLight, Quaternion, type Texture, Vector3 } from 'three';
import { aproximar, degrau, giroCurto, limitar, misturar, TAU } from '../../motor/contas';
import { criarCeu } from '../../motor/efeitos/ceu';
import { criarEstrela } from '../../motor/estrela';
import { noDesenho } from '../../motor/laco';
import { luzAmbiente, Sol } from '../../motor/luz';
import { Elenco } from '../../motor/modelos';
import { CorteDaTerra } from '../../motor/painel/instrumentos';
import { Personagem } from '../../motor/personagem';
import type { Contexto, Fase, IdPersonagem } from '../../motor/tipos';
import { Garagem } from '../terremoto/carros';
import { Chao, type Racha } from '../terremoto/chao';
import { criarPredios } from '../terremoto/cidade';
import { criarFachadas } from '../terremoto/fachadas';
import { carregarTextura, comum, pintarGrao, semTela, SOL } from '../terremoto/materiais';
import { criarMobiliario, criarSinal } from '../terremoto/mobiliario';
import { FASE_DA_FENDA, FENDA, TRECHOS } from '../terremoto/trajeto';
import { filmarEntrada, filmarGarganta, filmarPouso, filmarQueda, filmarRoda, filmarRua, OLHAR_NA_QUEDA } from './camera';
import { Caverna } from './caverna';
import { Creditos, PAGINAS, SEGUNDOS_POR_PAGINA } from './creditos';
import { CuboNoMundo } from './cubo';
import { esquivar } from './esquiva';
import { Explosao } from './explosao';
import { Poco } from './poco';
import { desfazer, ESTRELA, FLECHA, QUEDAS, vestir } from './poses';
import { type Retrato, retratar } from './retrato';
import { apagarClima, clima } from './rocha';
import { CUBO, LADO_DO_CUBO, Roda, RODA, TODOS } from './roda';
import { alturaDe, ALTO, ateALava, ateBater, BOCA, CRISTAIS, FREADA, GARGANTA, livre, MERGULHO, type Perigo, QUEDA, RAIO_LIVRE, RESPIROS, sortearDescida } from './roteiro';

type Momento = 'rua' | 'queda' | 'pouso' | 'roda' | 'fim' | 'desmaio';

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);
/** Contorno do corpo na queda: a luz dos cristais e a da lava. */
const LILAS = new Color('#a99cff');
const BRASA = new Color('#ff7a2a');
const PARA_O_LADO = 12;
const QUADRIL = 0.97;
/** Onde, no mundo, a rua da abertura fica: bem acima do poço. */
const RUA = ALTO + 60;
const MEIA_FENDA = 8.6;
const BEIRA = -9.2;
/** Segundos da abertura: corrida, salto, a passagem pela beira e o começo da queda. */
const ABERTURA = { beira: 1.78, salto: 1.95, poco: 2.95, fim: 4.1 };
/** A cinemática do meio: onde começa, segundos e metros que ele cai nela, de braços abertos. */
const GARGANTA_DE_LAVA = { de: RESPIROS[1].de, dura: 2.2, cai: 38 };
/** Segundos antes do estouro para onde vai quem pula a roda. */
const ANTES_DO_ESTOURO = 0.75;
const POUSO = 2;
/** Altura do quadril em que o pouso corta para a plataforma, com ele ainda no ar. */
const CORTE_DO_POUSO = 6;
/** Segundos de cada pose na queda, e da passagem para a seguinte. */
const POSE = { dura: 1.9, troca: 0.55 };
const FIM_DE_TARDE = { topo: '#232c66', horizonte: '#7f86b8', neblina: '#4b527c' };

/** Carros largados e sinais dos dois lados da fenda. `s` é onde ela corta a rua. */
function transito(s: number): Group {
  const g = new Group();
  const garagem = new Garagem();
  for (const [modelo, cor, x, z, giro] of [
    ['sedan', '#2b3f78', 4.4, -20, 0.1], ['cupe', '#2f3b56', -4.6, -15, Math.PI], ['sedan', '#4b4f5e', 3.2, 15.5, 0.5], ['fusca', '#5d6b52', -3.6, 19, 2.7],
    ['cupe', '#7488a6', 0.8, 25, 1.9], ['sedan', '#7c1d16', -1.4, 34, 0.1], ['sedan', '#6b7f9e', 3.9, 40, Math.PI], ['cupe', '#a7aebf', -4.4, 46, 0],
  ] as const) {
    const carro = garagem.criar(modelo, cor);
    carro.position.set(x, 0, s + z);
    carro.rotation.y = giro;
    g.add(carro);
  }
  const ferro = new MeshPhongMaterial({ color: '#23262f', shininess: 60, specular: '#6a7088' });
  const mastro = new CylinderGeometry(0.09, 0.14, 6.4, 10).translate(0, 3.2, 0);
  const braco = new CylinderGeometry(0.05, 0.08, 6.4, 8).rotateZ(Math.PI / 2 - 0.05).translate(3.1, 6.1, 0);
  for (const [lado, z] of [[1, -11.5], [-1, 12.5], [1, 13.5], [-1, 33], [1, 36]] as const) {
    const poste = new Group().add(new Mesh(mastro, ferro), new Mesh(braco, ferro));
    for (const [x, y] of [[5.9, 6.0], [3.4, 5.9], [0.35, 3.3]] as const) {
      const sinal = criarSinal();
      // Com o poste virado, a frente do sinal também vira.
      sinal.position.set(x, y, lado * 0.2);
      sinal.rotation.y = lado > 0 ? 0 : Math.PI;
      poste.add(sinal);
    }
    poste.position.set(lado * 7.6, 0.16, s + z);
    // O braço vem para o meio da rua, e as luzes olham para quem corre.
    if (lado > 0) poste.rotation.y = Math.PI;
    g.add(poste);
  }
  return g;
}

/** A queda pela fenda até o centro da Terra, a roda em volta do cubo e o fim do jogo. */
export default function centro(ctx: Contexto): Fase {
  const { cena, camera, entrada, olhar, cinema, controles, painel, placar, som, semente, sorteio } = ctx;
  const descida = sortearDescida(semente);
  const corte = new CorteDaTerra();
  const creditos = new Creditos();
  const estrelas = descida.estrelas.map(e => ({ ...e, malha: criarEstrela() }));
  const batidos = new Set<Perigo>();
  /** Já deram o bônus de passar rente. Ainda podem bater. */
  const raspados = new Set<Perigo>();
  const sol = new Sol({ direcao: SOL, sombra: 44, forca: 0.4, cor: '#ffd9b8' });
  const ambiente = luzAmbiente('#8e98cc', 0.6);
  const brasas = new HemisphereLight('#3a2c4e', '#ff7022', 0);
  /** Contraluz: do fundo do poço, e depois de trás da roda. */
  const lanterna = new PointLight('#ff7a2a', 0, 26, 1.1);
  /** Na garganta só a lava ilumina, e por baixo: sem este contorno o corpo some no preto. */
  const beira = new PointLight('#ff8a3c', 0, 4.6, 1);
  const luzDoCubo = new PointLight('#d9d4ff', 0, 14, 1.2);
  const nevoa = new Fog(FIM_DE_TARDE.neblina, 40, 260);
  const rua = new Group();
  const debaixo = new Group();
  let quatro: Record<IdPersonagem, Personagem>;
  let retratos: Retrato[] = [];
  let ceu: Object3D;
  let poco: Poco;
  let caverna: Caverna;
  let cubo: CuboNoMundo;
  let roda: Roda;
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
  let viuAGarganta = false;
  let pousou = false;
  /** O que o jogador girava ao chegar à boca: a câmera do pouso desfaz aos poucos. */
  const girava = { volta: 0, altura: 0 };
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
  const antes = { posicao: new Vector3(), giro: new Quaternion(), tempo: 0, desce: QUEDA };
  const agora = { posicao: new Vector3(), giro: new Quaternion(), tempo: 0 };
  const visto = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const fora = { x: 0, y: 0 };
  const corpos = TODOS.map(() => new Vector3());
  const noAlto = { lugar: visto, vel, mergulho: 0, perigos: descida.perigos };
  /** Quanto o fundo sobe ao encontro de quem ainda está longe. */
  let sobe = 0;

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
    quatro.ray.misturar({ ar: 1 }, 0.1);
    painel.cabecas(null);
    camera.cortar();
    posar();
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
  }

  /** A abertura acabou: daqui em diante quem manda é o jogador. */
  function assumir(): void {
    if (momento === 'rua') cairNoPoco();
    painel.aviso('DODGE!', 1.6);
    camera.cortar();
  }

  function passoDaRua(dt: number): void {
    const { ray } = quatro;
    if (tempo < ABERTURA.salto) {
      posicao.z = BEIRA + 0.3 - (ABERTURA.salto - tempo) * 7.6;
      if (Math.floor(tempo * 4.7) !== Math.floor((tempo - dt) * 4.7)) som.tocar('passo', { volume: 0.4 });
      if (tempo + dt >= ABERTURA.salto) {
        ray.misturar({ ar: 1 }, 0.12);
        som.tocar('pulo');
        vel.set(-0.3, 4.6, 5.4);
      }
    } else {
      vel.y -= 13 * dt;
      posicao.addScaledVector(vel, dt);
      if (tempo > ABERTURA.poco) cairNoPoco();
    }
  }

  function bater(o: Perigo): void {
    batidos.add(o);
    protegido = 1.25;
    vel.x = fora.x * 13;
    vel.z = fora.y * 13;
    desce *= 0.4;
    rodopio = (sorteio.chance(0.5) ? 1 : -1) * 8;
    som.tocar(o.tipo === 'carro' ? 'lataria' : o.tipo === 'cristal' ? 'estrela' : 'quebra', { volume: 0.9, tom: o.tipo === 'cristal' ? 0.6 : 1 });
    camera.tremer(0.6);
    entrada.vibrar(1, 0.25);
    ctx.congelar(0.06);
    if (!placar.ferir(o.tipo === 'brasa' ? 0.2 : 0.15)) irPara('desmaio');
  }

  function passoDaQueda(dt: number): void {
    protegido -= dt;
    if (!viuAGarganta && posicao.y <= GARGANTA_DE_LAVA.de) {
      viuAGarganta = true;
      camera.cortar();
      cinema.comecar({ duracao: GARGANTA_DE_LAVA.dura, aoAcabar: () => camera.cortar() });
    }
    const filmando = cinema.ativa;
    const { x, y } = entrada.mover;
    const solta = protegido > 0.95 ? 0.2 : 1;
    // Na cinemática ele volta sozinho para o meio do poço.
    vel.x = aproximar(vel.x, filmando ? -posicao.x : -x * PARA_O_LADO, 4.6 * solta, dt);
    vel.z = aproximar(vel.z, filmando ? -posicao.z : y * PARA_O_LADO, 4.6 * solta, dt);
    const alvo = viuAGarganta && filmando ? FREADA : entrada.segurando('especial') ? MERGULHO : entrada.segurando('pular') ? FREADA : QUEDA;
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
    desfazerOGiro(dt);
    if (Math.floor(tempo * 3) !== Math.floor((tempo - dt) * 3)) placar.somar(desce / 2);

    for (const o of descida.perigos) {
      const altura = alturaDe(o, posicao.y);
      const passou = posicao.y < altura;
      if (altura < posicao.y - 6 || (passou && batidos.has(o))) continue;
      const d = ateBater(o, posicao.x, posicao.y, posicao.z, fora);
      if (d < 0) {
        if (protegido <= 0) {
          bater(o);
          if (momento !== 'queda') return;
        }
        // Carro e cristal pegam o corpo já bem dentro: ele escorrega para fora em vez de pular de lugar.
        const sai = Math.min(-d, 18 * dt);
        posicao.x += fora.x * sai;
        posicao.z += fora.y * sai;
      } else if (d < 1.1 && !raspados.has(o) && !batidos.has(o) && protegido <= 0) {
        raspados.add(o);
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
      girava.volta = olhar.volta;
      girava.altura = olhar.altura;
      cinema.comecar({ aoAcabar: pulou => pulou && irParaOEstouro() });
      chegada.copy(posicao);
      som.tocar('ronco');
      painel.aviso('LAND ON THE PLATFORM!', 1.6);
    }
  }

  /** O rodopio da batida se gasta, e ele volta de frente pelo lado mais curto. */
  function desfazerOGiro(dt: number): void {
    rodopio *= Math.exp(-1.9 * dt);
    girado += rodopio * dt;
    if (Math.abs(rodopio) < 1.5) girado += giroCurto(girado, 0) * (1 - Math.exp(-2.5 * dt));
  }

  /** O fim da queda, já na cinemática: o vento o leva até a plataforma. */
  function passoDoPouso(dt: number): void {
    const k = tempo / POUSO;
    desfazerOGiro(dt);
    // O embalo que ele trazia se gasta aos poucos.
    vel.x *= Math.exp(-3.5 * dt);
    vel.z *= Math.exp(-3.5 * dt);
    chegada.x += vel.x * dt;
    chegada.z += vel.z * dt;
    roda.lugar('ray', 0, 0, w);
    const leva = degrau(0, 0.9, k);
    posicao.x = misturar(chegada.x, w.x, leva);
    posicao.z = misturar(chegada.z, w.z, leva);
    posicao.y = misturar(chegada.y, CORTE_DO_POUSO, k ** 0.94);
    if (k < 1) return;
    irPara('roda');
    camera.cortar();
  }

  function pousar(): void {
    pousou = true;
    placar.somar(500);
    painel.bonus('LANDING +500');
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

  /** Quem pula o pouso ou a roda ainda vê o estouro. O que ficaria para trás acontece agora. */
  function irParaOEstouro(): void {
    const chegou = momento === 'roda' ? tempo : 0;
    if (!pousou) pousar();
    if (chegou < RODA.apaga) apagarPainel();
    for (const id of ['buck', 'dutch'] as const) quatro[id].misturar({ parado: 1 }, 0);
    irPara('roda');
    tempo = Math.max(chegou, RODA.estouro - ANTES_DO_ESTOURO);
    camera.cortar();
    cinema.comecar({ pulavel: false });
  }

  function passoDaRoda(dt: number): void {
    const passou = (t: number) => tempo - dt < t && tempo >= t;
    if (passou(RODA.pousa)) pousar();
    for (const id of ['buck', 'dutch'] as const) if (passou(RODA.chegam + (id === 'dutch' ? 0.25 : 0))) quatro[id].misturar({ parado: 1 }, 0.3);
    if (tempo > RODA.entram && tempo < RODA.chegam && Math.floor(tempo * 6) !== Math.floor((tempo - dt) * 6)) som.tocar('passo', { volume: 0.5 });
    if (passou(RODA.carga)) som.tocar('carga', { volume: 0.9 });
    if (passou(RODA.apaga)) apagarPainel();
    if (tempo > RODA.carga) {
      const k = degrau(RODA.carga, RODA.estouro, tempo);
      camera.tremer(dt * (0.8 + k * 1.4));
      entrada.vibrar(k * 0.6, 0.05);
    }
    if (tempo < RODA.estouro) return;
    irPara('fim');
    cinema.terminar();
    // Quem estoura é o cubo do painel: ele some no clarão.
    painel.cubo(false);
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
      agora.giro.setFromAxisAngle(ESQUERDA, -0.35 * degrau(ABERTURA.salto, ABERTURA.poco, tempo));
      return;
    }
    if (momento === 'roda' || momento === 'fim') {
      agora.giro.setFromAxisAngle(CIMA, roda.lugar('ray', tempo, momento === 'fim' ? 1 : 0, agora.posicao));
      return;
    }
    // Uma volta inteira em cada trecho sem perigo; fora deles, só um vaivém.
    const voltas = RESPIROS.reduce((soma, p) => soma + degrau(p.de, p.ate, posicao.y), 0) * TAU;
    agora.giro
      .setFromAxisAngle(CIMA, girado)
      .multiply(q.setFromAxisAngle(FRENTE, inclina.lado))
      .multiply(q.setFromAxisAngle(ESQUERDA, inclina.frente))
      .multiply(q.setFromAxisAngle(CIMA, voltas + Math.sin(desdeOComeco * 0.83) * 0.5));
    v.set(0, QUADRIL, 0).applyQuaternion(agora.giro);
    agora.posicao.copy(posicao).sub(v);
  }

  function medir(): void {
    const k = momento === 'rua' ? 0 : momento === 'queda' || momento === 'pouso' || momento === 'desmaio' ? limitar(1 - posicao.y / ALTO, 0, 1) : 1;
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

  /** Luz e névoa: da rua no fim da tarde ao breu do poço, e dali ao vermelho do lago. */
  function iluminar(): void {
    const naRua = momento === 'rua';
    const naRoda = momento === 'roda' || momento === 'fim';
    const { y } = visto;
    const frio = naRua ? 1 : naRoda ? 0 : degrau(CRISTAIS - 20, CRISTAIS + 70, y);
    const garganta = naRua ? 0 : naRoda ? 1 : degrau(GARGANTA + 30, GARGANTA - 40, y);
    const estourou = depois > 0 ? degrau(0, 0.9, depois) : 0;
    clima.calor.value = 0.5 * (1 - frio) + 0.5 * garganta;
    clima.dia.value = naRoda ? 0 : degrau(CRISTAIS - 10, ALTO - 90, y) * 1.45 + frio * 0.1;
    clima.clarao.value = 1;
    clima.breu.value = naRoda ? 0 : degrau(12, 30, camera.three.position.y - sobe);
    clima.boca.value = naRoda ? 5 : BOCA + sobe;
    nevoa.color.set(naRua ? FIM_DE_TARDE.neblina : '#000000');
    if (!naRua) nevoa.color.setRGB(misturar(0.006, naRoda ? 0.035 : 0.014, garganta), misturar(0.006, naRoda ? 0.01 : 0.004, garganta), misturar(0.01, naRoda ? 0.003 : 0.002, garganta));
    nevoa.near = naRua ? 30 : naRoda ? 9 : 10;
    nevoa.far = naRua ? 230 : naRoda ? 44 : 120;

    ambiente.intensity = Math.PI * (naRua ? 0.52 : naRoda ? misturar(0.05, 0.07, estourou) : misturar(misturar(0.13, 0.2, frio), 0.012, garganta));
    brasas.intensity = Math.PI * (naRua ? 0 : naRoda ? misturar(0.3, 0.26, estourou) : misturar(0.05, 0.5, garganta));
    // No poço não há onde a sombra cair, e a caixa dela pegaria o próprio corpo.
    sol.shadow.intensity = naRua || naRoda ? 1 : 0;
    if (naRua) {
      sol.intensity = Math.PI * 0.3;
      sol.color.set('#ffd2b0');
      sol.seguir(v.set(0, RUA, visto.z + 6));
    } else if (naRoda) {
      // Uma luz só, estreita e de lado: metade de cada corpo fica no preto.
      const a = depois > 0 ? Math.atan2(camera.three.position.x, camera.three.position.z) - 0.98 : -1.72;
      sol.position.set(Math.sin(a) * 34, depois > 0 ? 17 : 15, Math.cos(a) * 34);
      sol.target.position.set(0, 0, 0);
      sol.intensity = Math.PI * misturar(0.72, 0.95, estourou);
      sol.color.set(depois > 0 ? '#ffd9a6' : '#ffc9a0');
    } else {
      // Do alto vem a rua; na gruta, o lilás dos cristais; na garganta não sobra nada além da lava.
      sol.position.set(visto.x + misturar(30, 12, frio), y + misturar(6, 40, frio), visto.z - misturar(20, 14, frio));
      sol.target.position.copy(visto);
      sol.intensity = Math.PI * misturar(misturar(0.85, 1.15, frio), 0.02, garganta);
      sol.color.setRGB(misturar(0.66, 1, frio), misturar(0.6, 0.93, frio), misturar(1, 0.8, frio));
    }
    sol.target.updateMatrixWorld();
    // Do lado da câmera, que olha de cima. A parede fica fora do alcance.
    beira.position.set(visto.x + 1.9, y + 0.7, visto.z + 0.2);
    beira.intensity = naRua || naRoda ? 0 : 12 * garganta * degrau(8, 26, y);
    if (momento === 'queda' && viuAGarganta && cinema.ativa) {
      // Filmado de baixo, onde a lava ainda mal chega: sem isto a cena começa no escuro.
      beira.position.set(visto.x + 1.2, y - 1.5, visto.z - 1.1);
      beira.intensity = 14;
    }
    lanterna.color.lerpColors(LILAS, BRASA, naRoda ? 1 : garganta);
    if (naRoda) {
      // Atrás da roda, rente à lava: acende a beira dos corpos vistos de frente.
      const c = camera.three.position;
      const longe = Math.hypot(c.x, c.z) || 1;
      lanterna.position.set((-c.x / longe) * 3.6, 0.5, (-c.z / longe) * 3.6);
      lanterna.intensity = 9;
    } else {
      // Rente ao corpo, de lado: acende a beira dele e quase não chega à parede. Lilás nos cristais, laranja na lava.
      lanterna.position.set(misturar(visto.x - 2.1, visto.x * 0.6, garganta), y - misturar(0.9, 4.5, garganta), misturar(visto.z + 1.1, visto.z * 0.6 + 1.5, garganta));
      lanterna.intensity = naRua ? 0 : misturar(9, 26, garganta) * degrau(8, 26, y);
    }
  }

  function filmar(dt: number): void {
    if (momento === 'rua') return filmarRua(camera, visto, agora.tempo, BEIRA, RUA, ABERTURA.beira, dt);
    if (momento === 'queda' && cinema.ativa) {
      return viuAGarganta ? filmarGarganta(camera, visto, limitar((GARGANTA_DE_LAVA.de - visto.y) / GARGANTA_DE_LAVA.cai, 0, 1), dt) : filmarEntrada(camera, visto, limitar((ALTO - visto.y) / ((ABERTURA.fim - ABERTURA.poco) * QUEDA), 0, 1), dt);
    }
    if (momento === 'queda' || momento === 'desmaio') {
      noAlto.mergulho = degrau(QUEDA, MERGULHO, desce);
      return filmarQueda(camera, noAlto, desdeOComeco, dt, olhar);
    }
    if (momento === 'pouso') return filmarPouso(camera, visto, vel, desdeOComeco, tempo / POUSO, dt, girava);
    filmarRoda(camera, agora.tempo, depois, saiu, dt);
  }

  /** O corpo na queda: troca de pose sozinho, fecha em flecha no mergulho e abre para frear. */
  function posarNaQueda(alfa: number): void {
    const { ray } = quatro;
    const x = noDesenho(desdeOComeco, alfa);
    const rapidez = misturar(antes.desce, desce, alfa);
    const n = Math.floor(x / POSE.dura);
    const troca = degrau(0, POSE.troca, x - n * POSE.dura);
    vestir(ray, QUEDAS[n % QUEDAS.length]!, QUEDAS[(n + 1) % QUEDAS.length]!, troca);
    vestir(ray, FLECHA, undefined, 0, degrau(QUEDA + 2, MERGULHO, rapidez));
    vestir(ray, ESTRELA, undefined, 0, degrau(QUEDA - 1.5, FREADA + 0.5, rapidez));
    // O vento sacode braços e pernas.
    for (const [i, nome] of ['braco_E', 'braco_D', 'coxa_E', 'coxa_D', 'canela_E', 'canela_D'].entries()) {
      ray.girarOsso(nome, i % 2 ? ESQUERDA : FRENTE, Math.sin(x * (7 + i * 1.3) + i * 2) * 0.07 + Math.sin(x * 3.1 + i) * 0.06);
    }
  }

  function desenharOsQuatro(dt: number, alfa: number): void {
    const naRoda = momento === 'roda' || momento === 'fim';
    // Ao trocar de momento o tempo recomeça: aí não há de onde misturar.
    const t = momento === 'fim' ? RODA.estouro : misturar(Math.min(antes.tempo, agora.tempo), agora.tempo, alfa);
    for (const id of TODOS) {
      const p = quatro[id];
      if (id === 'ray') {
        p.raiz.visible = !(protegido > 0 && momento === 'queda' && !cinema.ativa && Math.floor(protegido * 12) % 3 === 2);
      } else if (naRoda) {
        p.raiz.visible = roda.aparece(id, t, depois);
        p.raiz.rotation.y = roda.lugar(id, t, depois, p.raiz.position);
      } else {
        // MILO já espera lá embaixo, com o cubo.
        p.raiz.visible = id === 'milo' && momento !== 'rua' && visto.y < GARGANTA;
        p.raiz.rotation.y = roda.lugar(id, 0, 0, p.raiz.position);
        p.raiz.position.y += sobe;
      }
      // No piscar da batida a pose segue: é dela que sai a esquiva.
      if (!p.raiz.visible && id !== 'ray') continue;
      p.atualizar(dt);
      if (id === 'ray' && !naRoda) {
        if (momento !== 'rua') posarNaQueda(alfa);
      } else if (naRoda) roda.posar(id, t, depois, desdeOComeco);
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
      ) as [Texture, Texture, Texture, Texture];
      const grao = pintarGrao();
      await pausa(0.2);
      // A rua em que DUTCH caiu, com a mesma fenda aberta no meio.
      const doLocal = FENDA - TRECHOS[3]!.de;
      const fenda: Racha = { s: doLocal, meia: MEIA_FENDA, fase: FASE_DA_FENDA, fundo: 34 };
      const chao = new Chao(3, { grao, pedra, relevo, lava: () => new MeshBasicMaterial({ color: '#050304' }) }, [fenda]);
      // A fenda é um corte preto: o clarão só aparece lá embaixo.
      chao.traverse(o => {
        const m = (o as Mesh).material;
        if (m instanceof MeshLambertMaterial && m.map === pedra) m.color.set('#4c4a4c');
      });
      rua.add(chao, criarPredios(3, criarFachadas(), semente, null), criarMobiliario(3, semente, []), transito(doLocal));
      rua.position.set(0, RUA, -doLocal);
      ceu = criarCeu({ topo: FIM_DE_TARDE.topo, horizonte: FIM_DE_TARDE.horizonte, nuvem: '#8e93bd', sombraDaNuvem: '#4a5288', cobertura: 0.5, sol: SOL, repeticao: 2 });
      cena.add(rua, ceu);
      await pausa(0.5);

      const pedraria = { pedra: paredao, relevo: relevoDoParedao, camadas: pedra, relevoDasCamadas: relevo };
      poco = new Poco(descida, pedraria, grao, comum.tempo, semente);
      await pausa(0.65);
      caverna = new Caverna(pedraria, grao, comum.tempo, semente);
      await pausa(0.8);
      const elenco = new Elenco();
      if (!semTela) await elenco.carregar();
      const criar = (id: IdPersonagem) => (semTela ? new Personagem(id) : elenco.criar(id));
      quatro = Object.fromEntries(TODOS.map(id => [id, criar(id)])) as Record<IdPersonagem, Personagem>;
      retratos = TODOS.map(id => retratar(quatro[id]));
      roda = new Roda(quatro);
      cubo = new CuboNoMundo([criar('buck'), criar('milo')], LADO_DO_CUBO);
      caverna.add(cubo);
      explosao = new Explosao(comum.tempo, CUBO, TODOS.map(id => quatro[id].raiz), caverna.daFrente);
      for (const e of estrelas) {
        e.malha.position.set(e.x, e.y, e.z);
        e.malha.scale.setScalar(1.5);
        debaixo.add(e.malha);
      }
      debaixo.add(poco, caverna, explosao);
      cena.add(debaixo, ...TODOS.map(id => quatro[id].raiz));
      cena.add(sol, sol.target, ambiente, brasas, lanterna, beira, luzDoCubo);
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
      for (const id of ['buck', 'dutch'] as const) {
        quatro[id].misturar({ correr: 1 }, 0);
        quatro[id].acompanhar(3.4);
      }
      olhar.limites = OLHAR_NA_QUEDA;
      if (ctx.quieto) assumir();
      else {
        cinema.comecar({ duracao: ABERTURA.fim, aoAcabar: assumir });
        debaixo.visible = false;
        posicao.set(-0.2, RUA, BEIRA + 0.3 - ABERTURA.salto * 7.6);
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
      antes.desce = desce;
      tempo += dt;
      controles.modo(momento === 'queda' ? 'queda' : null);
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
      // Visto de lado ou de baixo, fica quase deitado.
      const deLado = momento === 'queda' && cinema.ativa ? 0.45 : 0;
      inclina.lado = aproximar(inclina.lado, limitar(-vel.x / PARA_O_LADO, -1, 1) * 0.55, 6, dt);
      // Negativo é de costas para o fundo, com os pés na frente.
      inclina.frente = aproximar(inclina.frente, -0.74 + mergulha * 0.34 - abre * 0.5 + deLado - limitar(vel.z / PARA_O_LADO, -1, 1) * 0.28, 5, dt);
      posar();
      medir();
      for (const e of estrelas) e.malha.rotation.set(-Math.PI / 2 + 0.45 * Math.sin(desdeOComeco * 2.2), 0.45 * Math.cos(desdeOComeco * 2.2), desdeOComeco * 1.2);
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
      sobe = momento === 'queda' || momento === 'pouso' || momento === 'desmaio' ? Math.max(0, visto.y - BOCA - ateALava(visto.y)) : 0;
      desfazer();
      desenharOsQuatro(dt, alfa);
      if (momento === 'queda') {
        esquivar(ray, descida.perigos, visto, w);
        for (const o of [ray.raiz.position, visto, ctx.personagem.raiz.position]) o.add(w);
      }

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
        const naRoda = !poco.visible;
        caverna.position.y = sobe;
        roda.cubo(naRoda ? agora.tempo : 0, desdeOComeco, cubo.position);
        cubo.visible = depois < 0.25 && visto.y < 190;
        const solto = naRoda ? degrau(RODA.solta, RODA.solta + 1, agora.tempo) : 0;
        cubo.rotation.set(0.12 * solto * Math.sin(desdeOComeco * 0.9), 0.35 + solto * 0.9 * Math.sin(desdeOComeco * 0.5), 0.1 * solto * Math.sin(desdeOComeco * 0.7));
        const carga = momento === 'roda' ? degrau(RODA.carga, RODA.estouro, agora.tempo) : momento === 'fim' ? 1 : 0;
        cubo.acende = carga ** 2;
        cubo.atualizar(dt);
        luzDoCubo.intensity = (naRoda ? 1.6 + carga * 60 : 0) * (depois > 0 ? degrau(1.1, 0, depois) : 1);
        if (depois > 0.06 && !trocou) {
          trocou = true;
          for (const r of retratos) r.trocar(true);
        }
        filmar(dt);
        camera.three.updateMatrixWorld();
        const olho = camera.three.position;
        if (poco.visible) poco.desenhar(visto.y, desdeOComeco, olho, desce, BOCA + sobe);
        else caverna.acender();
        caverna.desenhar(desdeOComeco, naRoda ? olho : undefined);
        explosao.enquadrar(camera.three);
        explosao.desenhar(carga, depois, corpos);
      } else filmar(dt);
      iluminar();
    },

    encerrar() {
      for (const x of Object.values(sons ?? {})) x.parar();
      cubo?.soltar();
      explosao?.soltar();
      for (const r of retratos) r.soltar();
      ctx.personagem.raiz.visible = true;
      comum.forca.value = 0;
      apagarClima();
      desfazer();
    },

    piloto() {
      if (cinema.ativa) return {};
      if (momento === 'queda') {
        const { x, y, z } = posicao;
        const estrela = estrelas.find(e => e.malha.visible && y > e.y && y - e.y < 34);
        const alvo = estrela && y - estrela.y < 16 ? estrela : livre(descida.perigos, y, estrela?.x ?? x, estrela?.z ?? z);
        const [dx, dz] = [alvo.x - x, alvo.z - z];
        return { x: limitar(-(dx * 0.7 - vel.x * 0.08), -1, 1), y: limitar(dz * 0.7 - vel.z * 0.08, -1, 1) };
      }
      // Pula os créditos, como quem já viu.
      return { pular: momento === 'fim' && Math.floor(desdeOComeco * 4) % 2 === 0 };
    },
  };
}

