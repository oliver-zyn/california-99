import { AdditiveBlending, Color, Fog, MeshPhongMaterial, type Object3D, PointLight, Quaternion, Sprite, SpriteMaterial, Vector2, Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { noDesenho } from '../../motor/laco';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { OLHAR_A_PE } from '../../motor/olhar';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import type { Contato } from '../../motor/painel/instrumentos';
import type { Contexto, Fase } from '../../motor/tipos';
import { Campo, TOQUES } from './campo';
import { type Livre, sairDoTronco } from '../floresta/camera';
import { criarCavalo } from './cavalo';
import { ALCANCE_DO_BANDO, ALCANCE_DO_CAVALO, criarAviao, criarDirigivel, DIRIGIVEL, livre, NEVOA, Nuvens, Passaros, type Perigo, RAIO_DO_POCO, Riscos, sortearCeu, TOPO } from './ceu';
import { ABERTURA, CORRER, DEITADO, DISPARAR, Filmagem, FREADA, MERGULHO, type Momento, NA_ESTRELA, NO_AR, OLHAR_NA_QUEDA, POUSO, QUEDA } from './filmagem';
import { Gestos } from './gestos';
import { RadarDoCampo } from './instrumento';
import { type Arvore, caminho, criarFundo, FIM, Floresta, LIMITES, sortearMata } from './mata';
import { Petalas } from './petalas';

const LONGITUDE = -118.4;
const LATITUDE = 34.72;
const SOL = new Vector3(0.5, 0.72, -0.48).normalize();
const CEU = '#7495f9';
const TOPO_DO_CEU = '#6a8bf6';
const CEU_DO_CAMPO = '#6a7ecb';
const BREU = '#030a05';
const PARA_O_LADO = 17;
/** Altura em que ele deixa de comandar e começa a cinemática do pouso. */
const FLORADA = 46;
/** A quantos metros do meio da clareira ele começa a cena do pouso, no máximo. */
const NA_CLAREIRA = 3;
/** Centro do corpo, medido da origem do personagem: de barriga para baixo no ar e de costas, caído. */
const DE_BRUCOS = new Vector3(0, 0.97, 0);
const DE_COSTAS = new Vector3(0, 0.16, -0.21);
const ANDAR = 1.05;
/** Tamanho da última estrela: uns 30 cm, como a cabeça dele. */
const ESTRELA = 0.29;
/** Quantos segundos o chão avisa antes de o broto furar. */
const AVISO_DO_BROTO = 0.9;

/** Partes do corpo que deitam as plantas, de raio justo: as folhas do lado passam por cima dele. */
const DEITA = [['cabeca', 0.34], ['peito', 0.42], ['quadril', 0.38], ['mao_E', 0.2], ['mao_D', 0.2], ['pe_E', 0.24], ['pe_D', 0.24]] as const;
/** Quanto o corpo deitado afunda nas plantas. */
const AFUNDA = 0.06;

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Queda livre do céu até um campo que floresce, e a corrida pela mata escura até a estrela. */
export default function flores(ctx: Contexto): Fase {
  const { cena, camera, cinema, olhar, entrada, controles, painel, placar, som, personagem, semente, sorteio } = ctx;
  const ceuSorteado = sortearCeu(semente);
  const mata = sortearMata(semente);
  const radar = new RadarDoCampo();
  const filmagem = new Filmagem(olhar);
  const gestos = new Gestos();
  const sol = new Sol({ direcao: SOL, sombra: 46, forca: 1, cor: '#fff1dd' });
  const ambiente = luzAmbiente('#8f98d8', 0.4);
  const lanterna = new PointLight('#ffe9d6', 0, 14, 1.2);
  /** Luz da última estrela. */
  const rubro = new PointLight('#ff1408', 0, 2.6, 1.2);
  const petalas = new Petalas(220);
  const riscos = new Riscos();
  const nevoa = new Fog(CEU, 700, 4200);
  const foco = { value: new Vector3(0, 1, 0) };
  const estrelasDoCeu: ReturnType<typeof criarEstrela>[] = [];
  const estrelasDoChao: ReturnType<typeof criarEstrela>[] = [];
  const veiculos: (Object3D | null)[] = [];
  const asas = { value: 0 };
  const passados = new Set<Perigo>();
  const brotos = mata.arvores.flatMap((a, k) => (a.broto ? [{ a, k, furou: false }] : []));
  let floresta: Floresta;
  let campo: Campo;
  let ceu: Ceu;
  let nuvens: Nuvens;
  let passaros: Passaros;
  /** De onde ele cai. */
  let partida: Object3D;
  /** O avião que passa rente na abertura. */
  let vizinho: Object3D;
  let ultima: ReturnType<typeof criarEstrela>;
  let brilho: Sprite;
  /** Clarão verde onde o próximo broto vai furar. */
  let alerta: Sprite;
  let sons: Record<'vento' | 'terra', ReturnType<typeof som.continuo>>;

  let momento: Momento = 'abertura';
  let tempo = 0;
  let desdeOComeco = 0;
  let protegido = 0;
  let acabou = false;
  let desce = QUEDA;
  /** Giro solto depois de uma batida, em radianos por segundo. */
  let rodopio = 0;
  let girado = 0;
  let trope = 9;
  let vertical = 0;
  let noAr = false;
  let rumo = 0;
  /** Para onde a câmera da corrida olha. */
  let rumoVisto = 0;
  let passada = 0;
  let sombra = 0;
  let avisado = false;
  /** Segundos desde que a mata começou a brotar. */
  let brotou = -1;
  const posicao = new Vector3(0, TOPO, 0);
  const vel = new Vector3();
  /** Como estavam no passo anterior, para a câmera. */
  const velAntes = new Vector3();
  let desceAntes = QUEDA;
  const velVista = new Vector3();
  const pouso = { de: new Vector3(), bateu: false };
  /** Centro do corpo: muda quando ele se vira de costas para o chão. */
  const pivo = DE_BRUCOS.clone();
  const inclina = { lado: 0, frente: 0 };
  const antes = { posicao: new Vector3(), giro: new Quaternion() };
  const agora = { posicao: new Vector3(), giro: new Quaternion() };
  const visto = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const p2 = new Vector2();
  const corDoCeu = new Color(CEU);
  const corDoTopo = new Color(TOPO_DO_CEU);
  const preto = new Color('#02030a');
  const corDoCampo = new Color(CEU_DO_CAMPO);
  const corDoBreu = new Color(BREU);
  const fundo = criarFundo(corDoBreu);

  som.receita('folhas', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 0.32, 0.16, 0.03), t, 0.16, 'bandpass', 2600 * tom, 1500 * tom, 0.8);
  });
  som.receita('bando', (o, s, t, tom) => {
    for (let i = 0; i < 4; i++) {
      const quando = t + i * 0.07;
      o.nota(o.envelope(s, quando, 0.12, 0.12), quando, (1500 + i * 210) * tom, 2300 * tom, 0.1, 'sawtooth');
      o.chiado(o.envelope(s, quando, 0.3, 0.1), quando, 0.1, 'bandpass', 900, 500, 1);
    }
  });
  som.receita('florada', (o, s, t, tom) => {
    [0, 4, 7, 11, 14, 19].forEach((semitom, i) => {
      const f = 392 * tom * 2 ** (semitom / 12);
      o.nota(o.envelope(s, t + i * 0.13, 0.1, 1.5, 0.05), t + i * 0.13, f, f, 1.4, 'triangle');
    });
    o.chiado(o.envelope(s, t, 0.4, 2.2, 0.9), t, 2.2, 'bandpass', 700, 3200, 0.7);
  });
  som.receita('brotar', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 0.7, 1.5, 0.25), t, 1.5, 'lowpass', 160 * tom, 620 * tom, 1.2);
    o.chiado(o.envelope(s, t + 0.2, 0.3, 1.2, 0.3), t + 0.2, 1.2, 'bandpass', 900 * tom, 2600 * tom, 1.4);
    o.nota(o.envelope(s, t, 0.35, 1.3, 0.3), t, 55 * tom, 98 * tom, 1.3, 'triangle');
  });
  som.receita('terremoto', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 1, 2.6, 0.7), t, 2.6, 'lowpass', 130 * tom, 60, 1.5);
    o.nota(o.envelope(s, t, 0.7, 2.6, 0.6), t, 46 * tom, 30, 2.5, 'triangle');
  });

  /** Onde o avião ou o bando está quando o jogador passa pela altitude `y`. Todos se cruzam no sorteado. */
  function lugarDoPerigo(o: Perigo, y: number, alvo: Vector3): Vector3 {
    const passo = o.tipo === 'aviao' ? 0.95 : o.tipo === 'dirigivel' ? 0.06 : 0.3;
    const falta = (o.y - y) * passo;
    return alvo.set(o.x + Math.sin(o.rumo) * falta, o.y, o.z + Math.cos(o.rumo) * falta);
  }

  /** Distância de um ponto até bater: negativa por dentro. Devolve em `fora` a direção de saída, no plano. */
  function encostar(o: Perigo, x: number, y: number, z: number, fora: Vector2): number {
    lugarDoPerigo(o, posicao.y, w);
    const [dx, dy, dz] = [x - w.x, y - w.y, z - w.z];
    const [s, c] = [Math.sin(o.rumo), Math.cos(o.rumo)];
    const comprido = dx * s + dz * c;
    const lado = dx * c - dz * s;
    if (o.tipo === 'dirigivel') {
      const corte = 1 - (dy / (DIRIGIVEL.raio + 0.7)) ** 2 - (comprido / (DIRIGIVEL.meio + 0.7)) ** 2;
      const sinal = lado < 0 ? -1 : 1;
      fora.set(c * sinal, -s * sinal);
      if (corte <= 0) return Math.max(1, Math.abs(dy) - DIRIGIVEL.raio);
      return Math.abs(lado) - Math.sqrt(corte) * (DIRIGIVEL.raio + 0.7);
    }
    fora.set(dx, dz).normalize();
    if (o.tipo === 'aviao') {
      if (Math.abs(dy) > 2.6) return Math.abs(dy);
      const asa = Math.max(Math.abs(lado) - 8.4, Math.abs(comprido - 1) - 1.9);
      const corpo = Math.max(Math.abs(lado) - 1.5, Math.abs(comprido) - 7);
      return Math.min(asa, corpo);
    }
    return Math.abs(dy) > 2.4 ? Math.abs(dy) : Math.hypot(dx, dz) - (o.tipo === 'cavalo' ? ALCANCE_DO_CAVALO : ALCANCE_DO_BANDO);
  }

  function bater(o: Perigo, fora: Vector2): void {
    const leve = o.tipo === 'passaros' || o.tipo === 'cavalo';
    passados.add(o);
    protegido = 1.3;
    vel.x = fora.x * (leve ? 9 : 21);
    vel.z = fora.y * (leve ? 9 : 21);
    desce *= leve ? 0.7 : 0.35;
    rodopio = (sorteio.chance(0.5) ? 1 : -1) * (leve ? 6 : 10);
    som.tocar(o.tipo === 'passaros' ? 'bando' : o.tipo === 'cavalo' ? 'batida' : o.tipo === 'dirigivel' ? 'batida' : 'lataria');
    camera.tremer(leve ? 0.35 : 0.65);
    entrada.vibrar(leve ? 0.5 : 1, 0.25);
    ctx.congelar(leve ? 0.03 : 0.06);
    if (!placar.ferir(leve ? 0.09 : 0.18)) desmaiar();
  }

  function desmaiar(): void {
    acabou = true;
    momento = 'desmaio';
    tempo = 0;
  }

  function passoDaQueda(dt: number): void {
    protegido -= dt;
    const { x, y } = entrada.mover;
    const solta = protegido > 0.9 ? 0.25 : 1;
    vel.x = aproximar(vel.x, -x * PARA_O_LADO, 3.4 * solta, dt);
    vel.z = aproximar(vel.z, y * PARA_O_LADO, 3.4 * solta, dt);
    const alvo = entrada.segurando('especial') ? MERGULHO : entrada.segurando('pular') ? FREADA : QUEDA;
    desce = aproximar(desce, alvo, 1.6, dt);
    const r = Math.hypot(posicao.x, posicao.z);
    if (r > RAIO_DO_POCO) {
      const volta = (r - RAIO_DO_POCO) * 5 * dt;
      vel.x -= (posicao.x / r) * volta * 3;
      vel.z -= (posicao.z / r) * volta * 3;
    }
    posicao.x += vel.x * dt;
    posicao.z += vel.z * dt;
    posicao.y -= desce * dt;
    rodopio *= Math.exp(-1.9 * dt);
    girado += rodopio * dt;
    // Sem o embalo da batida, o corpo volta a ficar de frente.
    if (Math.abs(rodopio) < 1.5) girado += giroCurto(girado, 0) * (1 - Math.exp(-2.5 * dt));
    if (Math.floor(desdeOComeco * 3) !== Math.floor((desdeOComeco - dt) * 3)) placar.somar(desce / 3);

    for (const o of ceuSorteado.perigos) {
      const falta = posicao.y - o.y;
      if (falta > 12 || falta < -14) continue;
      const distancia = encostar(o, posicao.x, posicao.y + pivo.y, posicao.z, p2);
      if (distancia < 0) {
        if (protegido <= 0) {
          bater(o, p2);
          if (momento !== 'queda') return;
        }
        if (o.tipo === 'dirigivel' || o.tipo === 'aviao') {
          posicao.x -= p2.x * distancia;
          posicao.z -= p2.y * distancia;
        }
      } else if (falta < 0 && !passados.has(o)) {
        passados.add(o);
        lugarDoPerigo(o, o.y, w);
        const raspou = Math.hypot(posicao.x - w.x, posicao.z - w.z) < (o.tipo === 'dirigivel' ? DIRIGIVEL.raio + 8 : o.tipo === 'aviao' ? 12 : 8);
        som.tocar('zunido', { volume: raspou ? 1 : 0.4, tom: o.tipo === 'dirigivel' ? 0.6 : 1.1 });
        if (!raspou) continue;
        placar.somar(200);
        painel.bonus('CLOSE +200');
        camera.empurrar(3);
      }
    }
    for (const e of estrelasDoCeu) {
      if (!e.visible) continue;
      v.copy(posicao).add(pivo);
      if (v.distanceToSquared(e.position) < 3.6 ** 2) pegar(e);
    }
    if (posicao.y < FLORADA) pousar();
  }

  /** Vira de peito para cima, com o corte da câmera por cima da virada. */
  function virarDeCostas(): void {
    pivo.copy(DE_COSTAS);
    personagem.misturar({ caido: 1 }, 0);
    posar();
    antes.posicao.copy(agora.posicao);
    antes.giro.copy(agora.giro);
  }

  function pegar(e: ReturnType<typeof criarEstrela>): void {
    e.visible = false;
    placar.estrela();
    som.tocar('estrela');
    painel.bonus('STAR +250');
  }

  /** Cai de costas nas flores, estende o braço para o céu e se levanta com a mata brotando em volta. */
  function pousar(): void {
    momento = 'pouso';
    tempo = 0;
    rodopio = girado = 0;
    // O corte da cena esconde a ida para o meio da clareira: daqui de cima o campo é igual por toda parte.
    const cabe = Math.min(1, NA_CLAREIRA / (Math.hypot(posicao.x, posicao.z) || 1));
    posicao.x *= cabe;
    posicao.z *= cabe;
    pouso.de.copy(posicao);
    virarDeCostas();
    som.tocar('florada');
    cinema.comecar({ duracao: POUSO, aoAcabar: correrPelaMata });
  }

  function passoDoPouso(dt: number): void {
    const t = tempo / NO_AR;
    if (t < 1) {
      const lado = degrau(0, 1, t);
      posicao.set(misturar(pouso.de.x, 0, lado), pouso.de.y * (1 - t) ** 1.15, misturar(pouso.de.z, 0, lado));
      return;
    }
    if (!pouso.bateu) baterNasFlores();
    // Cedo: quando a câmera se levanta com ele, a névoa já fechou e o campo ao longe não pesa.
    if (tempo >= NO_AR + 0.1) nascerMata();
    const levanta = NO_AR + DEITADO;
    if (tempo >= levanta && tempo - dt < levanta) personagem.tocar('levantar', { transicao: 0.2, velocidade: 1.45 });
  }

  function baterNasFlores(): void {
    pouso.bateu = true;
    posicao.set(0, 0, 0);
    vel.set(0, 0, 0);
    som.tocar('pouso');
    som.tocar('folhas');
    camera.tremer(0.5);
    entrada.vibrar(0.8, 0.25);
    placar.somar(500);
    painel.bonus('LANDING +500');
    for (let i = 0; i < 60; i++) {
      const a = sorteio.entre(0, TAU);
      v.set(Math.sin(a) * 0.5, 0.5, Math.cos(a) * 0.9);
      w.set(Math.sin(a) * 2.4, sorteio.entre(1.5, 5), Math.cos(a) * 2.4);
      petalas.emitir(v, w, 2.6);
    }
  }

  function nascerMata(): void {
    if (brotou >= 0) return;
    brotou = 0;
    floresta.nascer(0, 0);
    som.tocar('brotar');
    entrada.vibrar(0.4, 1.2);
  }

  /** De pé, às costas dele: também para quem pulou a cena ainda no ar. */
  function correrPelaMata(pulou: boolean): void {
    if (!pouso.bateu) baterNasFlores();
    nascerMata();
    momento = 'corrida';
    tempo = 0;
    rumo = rumoVisto = 0;
    olhar.limites = OLHAR_A_PE;
    if (pulou) {
      // A mata já está de pé.
      if (brotou < 2) floresta.andar(2 - brotou);
      brotou = Math.max(brotou, 2);
      sombra = 1;
      personagem.misturar({ parado: 1 }, 0);
      posar();
    }
    painel.aviso('FIND THE STAR!', 2.2);
  }

  function cair(dt: number): void {
    if (!noAr) return;
    vertical -= 15 * dt;
    posicao.y += vertical * dt;
    if (posicao.y > 0) return;
    posicao.y = 0;
    noAr = false;
    som.tocar('pouso', { volume: 0.35 });
    espalhar(8);
  }

  function passoDaCorrida(dt: number): void {
    protegido -= dt;
    trope += dt;
    const { x, y } = entrada.mover;
    const quanto = Math.min(1, Math.hypot(x, y));
    const [s, c] = [Math.sin(rumoVisto), Math.cos(rumoVisto)];
    const rapido = (entrada.segurando('especial') ? DISPARAR : CORRER) * misturar(0.25, 1, degrau(0.35, 1, trope)) * misturar(0.3, 1, degrau(0, 1.1, tempo));
    v.set(s * y - c * x, 0, c * y + s * x);
    if (quanto > 0.12) v.setLength(quanto * rapido);
    else v.set(0, 0, 0);
    const pressa = noAr ? 1.5 : 9;
    vel.x = aproximar(vel.x, v.x, pressa, dt);
    vel.z = aproximar(vel.z, v.z, pressa, dt);
    const rapidez = Math.hypot(vel.x, vel.z);
    if (rapidez > 0.4) rumo += giroCurto(rumo, Math.atan2(vel.x, vel.z)) * (1 - Math.exp(-12 * dt));
    // A câmera acompanha as curvas, menos quando ele corre de volta para ela. O giro do jogador não entra aqui.
    const desvio = giroCurto(rumoVisto, rumo);
    if (rapidez > 1 && Math.abs(desvio) < 2.3) rumoVisto += desvio * (1 - Math.exp(-1.5 * dt)) * degrau(1, 5, rapidez);

    if (!noAr && entrada.apertou('pular') && trope > 0.6) {
      noAr = true;
      vertical = 5.4;
      som.tocar('pulo', { volume: 0.7 });
    }
    cair(dt);
    posicao.x += vel.x * dt;
    posicao.z += vel.z * dt;
    vigiarBrotos();
    for (const [k, a] of mata.arvores.entries()) {
      const [dx, dz] = [posicao.x - a.x, posicao.z - a.z];
      const r = a.raio + 0.34;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r || floresta.idade(k) < 0) continue;
      const d = Math.sqrt(d2) || 1;
      posicao.x = a.x + (dx / d) * r;
      posicao.z = a.z + (dz / d) * r;
      const contra = (vel.x * dx + vel.z * dz) / d;
      if (contra >= 0) continue;
      vel.x -= (dx / d) * contra;
      vel.z -= (dz / d) * contra;
      if (contra > -4.5) continue;
      camera.tremer(0.25);
      som.tocar('pouso', { volume: 0.5, tom: 0.7 });
    }
    for (const e of mata.espinheiros) {
      if (posicao.y > 0.55 || protegido > 0 || Math.hypot(posicao.x - e.x, posicao.z - e.z) > e.raio + 0.1) continue;
      if (!derrubar(0.08)) return;
    }
    const fora = posicao.x < -LIMITES.x || posicao.x > LIMITES.x || posicao.z < LIMITES.z0 || posicao.z > LIMITES.z1;
    if (fora) {
      posicao.x = limitar(posicao.x, -LIMITES.x, LIMITES.x);
      posicao.z = limitar(posicao.z, LIMITES.z0, LIMITES.z1);
      if (!avisado) painel.aviso('WRONG WAY!', 1.4);
    }
    avisado = fora;
    placar.curar(dt * 0.006);

    if (!noAr && rapidez > 1.5) {
      const antesDoPasso = Math.floor(passada);
      passada += (rapidez * dt) / 1.55;
      if (Math.floor(passada) !== antesDoPasso) {
        som.tocar('folhas', { volume: 0.35 + rapidez * 0.05 });
        espalhar(rapidez > 7 ? 4 : 1);
        placar.somar(rapidez > 7 ? 8 : 5);
      }
    }
    for (const e of estrelasDoChao) if (e.visible && Math.hypot(posicao.x - e.position.x, posicao.z - e.position.z) < 1.5 && posicao.y < 2) pegar(e);
    const falta = Math.hypot(posicao.x - mata.ultima.x, posicao.z - mata.ultima.z);
    // O chão já treme antes de ele chegar: a fase seguinte é o terremoto.
    if (falta < 42) camera.tremer(dt * 1.5 * (0.2 + 0.32 * degrau(42, 6, falta)));
    if (falta < 1.75) acabarNaEstrela();
  }

  /** Tropeça e perde vida. Devolve `false` se ela acabou. */
  function derrubar(dano: number): boolean {
    protegido = 1.6;
    trope = 0;
    noAr = false;
    posicao.y = 0;
    vel.multiplyScalar(0.4);
    som.tocar('folhas', { volume: 1.6, tom: 0.7 });
    som.tocar('batida', { volume: 0.35 });
    camera.tremer(0.35);
    entrada.vibrar(0.7, 0.2);
    espalhar(26);
    personagem.tocar('tropecar', { transicao: 0.08 });
    if (placar.ferir(dano)) return true;
    desmaiar();
    return false;
  }

  /** O chão estufa e solta pétalas; quase um segundo depois o talo fura. Quem está em cima cai. */
  function vigiarBrotos(): void {
    // Acorda a tempo de furar quando o jogador chega: quem segue reto é pego, na velocidade em que vier.
    const acorda = Math.max(2.4, Math.hypot(vel.x, vel.z) * AVISO_DO_BROTO + 0.6);
    for (const b of brotos) {
      const { a, k } = b;
      const perto = Math.hypot(posicao.x - a.x, posicao.z - a.z);
      const idade = floresta.idade(k);
      if (idade < -10) {
        if (perto > acorda) continue;
        floresta.brotar(k, AVISO_DO_BROTO);
        som.tocar('brotar', { volume: 0.7, tom: 1.5 });
        continue;
      }
      if (idade < 0.35) soltarPetalas(a, idade < 0 ? 2 : 4);
      if (b.furou || idade < 0) continue;
      b.furou = true;
      camera.tremer(0.3);
      entrada.vibrar(0.5, 0.15);
      if (perto < a.raio + 0.75 && protegido <= 0) {
        if (!derrubar(0.1)) return;
      } else if (perto < 3.2) {
        placar.somar(200);
        painel.bonus('CLOSE +200');
      }
    }
  }

  function soltarPetalas({ x, z }: Arvore, quantas: number): void {
    for (let i = 0; i < quantas; i++) {
      const a = sorteio.entre(0, TAU);
      v.set(x + Math.sin(a) * 0.6, 0.35, z + Math.cos(a) * 0.6);
      w.set(Math.sin(a) * 1.6, sorteio.entre(2, 5.5), Math.cos(a) * 1.6);
      petalas.emitir(v, w, 1.3);
    }
  }

  function espalhar(quantas: number): void {
    for (let i = 0; i < quantas; i++) {
      v.set(posicao.x + sorteio.entre(-0.4, 0.4), sorteio.entre(0.25, 0.6), posicao.z + sorteio.entre(-0.4, 0.4));
      w.set(vel.x * 0.5, sorteio.entre(0.8, 2.6), vel.z * 0.5);
      petalas.emitir(v, w, 1.4);
    }
  }

  function acabarNaEstrela(): void {
    momento = 'fim';
    tempo = 0;
    placar.estrela();
    placar.somar(1000);
    painel.bonus('LAST STAR +1250');
    som.tocar('estrela');
    som.tocar('terremoto');
    camera.tremer(0.6);
    entrada.vibrar(1, 0.8);
    ctx.congelar(0.06);
    personagem.misturar({ parado: 1 }, 0.25);
    cinema.comecar({
      duracao: NA_ESTRELA,
      aoAcabar() {
        placar.devolverTempo(20);
        ctx.concluir();
      },
    });
  }

  function animar(dt: number): void {
    const { y } = entrada.mover;
    if (momento === 'queda' || momento === 'abertura') {
      if (pivo.y === DE_BRUCOS.y) personagem.misturar({ queda_livre: 1 }, 0.3);
      const mergulha = degrau(QUEDA + 3, MERGULHO, desce);
      inclina.lado = aproximar(inclina.lado, limitar(-vel.x / PARA_O_LADO, -1, 1) * 0.6, 6, dt);
      inclina.frente = aproximar(inclina.frente, (momento === 'queda' ? y * 0.22 : 0) + mergulha * 0.85 - degrau(QUEDA - 3, FREADA, desce) * 0.3, 5, dt);
    } else {
      inclina.lado = aproximar(inclina.lado, 0, 3, dt);
      inclina.frente = aproximar(inclina.frente, 0, 3, dt);
    }
    if (momento !== 'corrida') return;
    const rapidez = Math.hypot(vel.x, vel.z);
    if (noAr) personagem.misturar({ ar: 1 }, 0.12);
    else if (trope > 0.75) {
      const mexe = degrau(0.1, 0.7, rapidez);
      const trota = degrau(1.6, 3.2, rapidez);
      const corre = degrau(CORRER + 0.4, DISPARAR - 0.4, rapidez);
      personagem.misturar({ parado: 1.001 - mexe, andar: mexe * (1 - trota) + 0.001, correr: mexe * trota * (1 - corre) + 0.001, correr_rapido: mexe * trota * corre + 0.001 }, 0.15);
      personagem.acompanhar(Math.max(rapidez, ANDAR * 0.8));
    }
  }

  function posar(): void {
    agora.posicao.copy(posicao);
    if (momento === 'corrida' || momento === 'fim' || (momento === 'desmaio' && posicao.y < 3)) {
      agora.giro.setFromAxisAngle(CIMA, rumo);
      return;
    }
    // No ar o corpo gira em volta do próprio centro; a inclinação é a da tela, para onde quer que ele esteja virado.
    agora.giro
      .setFromAxisAngle(FRENTE, inclina.lado)
      .multiply(q.setFromAxisAngle(ESQUERDA, inclina.frente))
      .multiply(q.setFromAxisAngle(CIMA, girado + pose()));
    agora.posicao.add(pivo).sub(v.copy(pivo).applyQuaternion(agora.giro));
    if (momento === 'pouso') agora.posicao.y -= AFUNDA * degrau(1.5, 0, posicao.y) * (1 - degrau(DEITADO, DEITADO + 0.5, tempo - NO_AR));
  }

  /** Para onde a cabeça aponta: solto no céu, e girando até ficar de cabeça para a câmera no pouso. */
  function pose(): number {
    if (momento === 'pouso') return -1.1 * degrau(0, FLORADA, posicao.y);
    return 0.5 * Math.sin(desdeOComeco * 0.6) * (1 - degrau(QUEDA + 4, MERGULHO, desce));
  }

  /** Na abertura, um avião cruza por trás dele, da direita para a esquerda da tela. */
  function passarVizinho(): void {
    const t = tempo - 2.3;
    vizinho.visible = Math.abs(t) < 0.9;
    vizinho.position.set(posicao.x - 6 + t * 26, posicao.y + 5.5 - t * 9, posicao.z - 15);
    vizinho.rotation.set(0.35, Math.PI / 2, 0.5);
  }

  /** Braços abertos enquanto está de costas; um deles sobe para o céu, e no fim vai até a estrela. */
  function gesticular(): void {
    if (momento === 'fim') return gestos.girar(personagem, 'braco_D', ESQUERDA, -degrau(0.05, 0.5, tempo));
    if (pivo.y !== DE_COSTAS.y || momento === 'corrida' || (momento === 'desmaio' && brotou >= 0)) return;
    const caiu = momento === 'pouso' ? tempo - NO_AR : -1;
    const abre = 1 - degrau(DEITADO - 0.1, DEITADO + 0.35, caiu);
    if (abre <= 0) return;
    const ergue = degrau(0.1, 0.6, caiu) * abre;
    gestos.girar(personagem, 'braco_E', CIMA, 1.25 * abre);
    gestos.girar(personagem, 'braco_D', CIMA, -1.25 * abre);
    gestos.girar(personagem, 'braco_D', FRENTE, -1.45 * ergue);
  }

  const contatos: Contato[] = [];
  function rastrear(): void {
    contatos.length = 0;
    const olha = momento === 'corrida' || momento === 'fim' ? rumoVisto : 0;
    const [s, c] = [Math.sin(olha), Math.cos(olha)];
    const marcar = (x: number, z: number, raio: number, tipo: 'pessoa' | 'obstaculo') => {
      const [dx, dz] = [x - posicao.x, z - posicao.z];
      contatos.push({ x: -dx * c + dz * s, z: dx * s + dz * c, raio, tipo });
    };
    if (momento === 'queda') {
      radar.alcance = 44;
      for (const o of ceuSorteado.perigos) {
        const falta = posicao.y - o.y;
        if (falta < -4 || falta > 170) continue;
        lugarDoPerigo(o, posicao.y, w);
        marcar(w.x, w.z, o.tipo === 'dirigivel' ? DIRIGIVEL.raio : 5, 'obstaculo');
      }
      for (const e of estrelasDoCeu) if (e.visible && posicao.y - e.position.y < 240) marcar(e.position.x, e.position.z, 2, 'pessoa');
    } else {
      radar.alcance = 26;
      for (const [k, a] of mata.arvores.entries()) if (floresta.idade(k) > -1 && Math.hypot(a.x - posicao.x, a.z - posicao.z) < 27) marcar(a.x, a.z, a.raio * 1.6, 'obstaculo');
      for (const e of estrelasDoChao) if (e.visible) naBorda(e.position.x, e.position.z);
      naBorda(mata.ultima.x, mata.ultima.z);
    }
    /** Estrela fora do alcance fica presa na borda, na direção certa. */
    function naBorda(x: number, z: number): void {
      const [dx, dz] = [x - posicao.x, z - posicao.z];
      const k = Math.min(1, (radar.alcance * 0.9) / (Math.hypot(dx, dz) || 1));
      marcar(posicao.x + dx * k, posicao.z + dz * k, 2, 'pessoa');
    }
    radar.contatos = contatos;
    radar.rumo = (-olha * 180) / Math.PI;
    radar.x = posicao.x;
    radar.z = posicao.z;
  }

  function linhas(): void {
    const casa = (n: number) => n.toFixed(1).padStart(5, '0');
    painel.linhas([
      [casa(241.5 - posicao.x * 0.12), 'X-COORD'],
      [casa(150.1 + posicao.y * 0.022), 'Y-COORD'],
      [casa(60.1 + posicao.z * 0.05), 'Z-COORD'],
    ]);
  }

  /** Tira a câmera de dentro do dirigível, para fora do casco mais próximo. */
  function livrar(c: Vector3): void {
    for (const o of ceuSorteado.perigos) {
      if (o.tipo !== 'dirigivel' || Math.abs(o.y - c.y) > DIRIGIVEL.raio + 3) continue;
      const dentro = encostar(o, c.x, c.y, c.z, p2) - 0.95;
      if (dentro < 0) c.set(c.x - p2.x * dentro, c.y, c.z - p2.y * dentro);
    }
  }

  /** O corpo para a uns 30 cm da casca: há lugar entre os dois. */
  function livrarDosTroncos(c: Vector3): void {
    for (const [k, a] of mata.arvores.entries()) if (floresta.idade(k) >= 0) sairDoTronco(c, a.x, a.z, a.raio + 0.12);
  }

  /** Tronco entre a câmera e ele: até onde dá para recuar. */
  const semTronco: Livre = (de, ate) => {
    const perto = mata.arvores.filter((a, k) => Math.hypot(a.x - de.x, a.z - de.z) < 5 && floresta.idade(k) >= 0);
    for (let i = 2; i <= 10; i++) {
      const [x, z] = [misturar(de.x, ate.x, i / 10), misturar(de.z, ate.z, i / 10)];
      if (perto.some(a => Math.hypot(a.x - x, a.z - z) < a.raio + 0.3)) return (i - 1) / 10;
    }
    return 1;
  };

  /** Céu, névoa e luz: azul liso no alto, o campo quando a névoa se abre, e quase preto na mata. */
  function iluminar(dt: number): void {
    const noAr = momento === 'queda' || momento === 'abertura';
    sombra = brotou < 0 ? 0 : aproximar(sombra, degrau(0.2, 1.3, brotou), 8, dt);
    const { y } = visto;
    const abriu = noAr && y > NEVOA ? 0 : degrau(NEVOA + 1, NEVOA - 30, y);
    const baixo = degrau(150, 5, y);
    const u = ceu.material.uniforms;
    (u['horizonte']!.value as Color).copy(corDoCeu).lerp(corDoCampo, baixo);
    (u['topo']!.value as Color).copy(corDoTopo).lerp(corDoCampo, baixo * 0.6);
    // No fim só a estrela brilha: as frestas de céu se apagam em vez de virar rosa.
    const apaga = momento === 'fim' ? degrau(0.1, 1.5, tempo) * 0.92 : 0;
    for (const nome of ['horizonte', 'topo']) (u[nome]!.value as Color).lerp(preto, apaga);
    nevoa.color.copy(corDoCeu).lerp(corDoCampo, baixo).lerp(corDoBreu, sombra);
    nevoa.near = misturar(misturar(70, 130, abriu), 9, sombra);
    // Em proporção, não em metros: senão ela só chega perto no fim, com o campo todo ainda à vista.
    nevoa.far = misturar(310, 1300, abriu) ** (1 - sombra) * 74 ** sombra;
    sol.intensity = Math.PI * misturar(1, 0.42, sombra);
    ambiente.intensity = Math.PI * misturar(0.36, 0.2, sombra);
    campo.uniformes.breu.value = sombra;
    campo.uniformes.florada.value = brotou < 0 ? degrau(250, 12, y) : 1;
    // Ao lado da câmera, não em cima: um lado do corpo fica no escuro.
    lanterna.intensity = momento === 'abertura' ? 4.5 : misturar(noAr ? 1.6 : 1.2, 3.2, sombra);
    lanterna.position.copy(camera.three.position).lerp(v.copy(visto).setY(visto.y + 1.3), 0.3);
    lanterna.position.add(v.set(1.1, 0.7, 0).applyQuaternion(camera.three.quaternion));
  }

  return {
    async carregar(progresso) {
      const pausa = async (parte: number) => {
        progresso(parte);
        await new Promise<void>(r => setTimeout(r, 0));
      };
      campo = new Campo();
      cena.add(campo);
      await pausa(0.45);
      floresta = new Floresta(mata, foco);
      cena.add(floresta);
      await pausa(0.65);
      ceu = criarCeu({ topo: TOPO_DO_CEU, horizonte: CEU, sombraDaNuvem: '#8496ee', nuvem: '#a9b6f6', cobertura: 0, sol: SOL, corDoSol: '#dfe2ff', repeticao: 2 });
      ceu.material.uniforms['forcaDoSol']!.value = 0;
      nuvens = new Nuvens(ceuSorteado.nuvens);
      passaros = new Passaros(ceuSorteado.perigos.filter(o => o.tipo === 'passaros').length);
      cena.add(ceu, nuvens, passaros);
      const modelos = { dirigivel: criarDirigivel(), aviao: criarAviao(), cavalo: criarCavalo(asas) };
      modelos.aviao.scale.setScalar(1.5);
      modelos.cavalo.scale.setScalar(1.35);
      for (const o of ceuSorteado.perigos) {
        const veiculo = o.tipo === 'passaros' ? null : modelos[o.tipo].clone();
        if (veiculo) {
          veiculo.rotation.y = o.rumo;
          cena.add(veiculo);
        }
        veiculos.push(veiculo);
      }
      partida = modelos.dirigivel.clone();
      vizinho = modelos.aviao.clone();
      partida.visible = vizinho.visible = false;
      cena.add(partida, vizinho);
      await pausa(0.85);
      for (const lugar of ceuSorteado.estrelas) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.y, lugar.z);
        e.scale.setScalar(2.4);
        estrelasDoCeu.push(e);
      }
      for (const lugar of mata.estrelas) {
        const e = criarEstrela();
        e.position.set(lugar.x, lugar.altura, lugar.z);
        estrelasDoChao.push(e);
      }
      ultima = criarEstrela();
      ultima.position.set(mata.ultima.x, mata.ultima.altura, mata.ultima.z);
      ultima.scale.setScalar(ESTRELA);
      // Vermelho chapado, sem o brilho do plástico das outras.
      ultima.material = new MeshPhongMaterial({ color: '#d81008', emissive: '#7a0600', specular: '#000000' });
      rubro.position.copy(ultima.position);
      const halo = (vermelho: number, verde: number) => {
        const map = pintarTextura(128, 128, (u, y) => {
          const r = Math.hypot(u - 0.5, y - 0.5) * 2;
          return [vermelho, verde + 0.25 * limitar(1 - r * 2.5, 0, 1), 0.02, limitar(1 - r, 0, 1) ** 2.2];
        });
        return new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
      };
      brilho = halo(1, 0.05);
      alerta = halo(0.35, 0.75);
      alerta.material.opacity = 0;
      brilho.position.copy(ultima.position);
      cena.add(fundo, ...estrelasDoCeu, ...estrelasDoChao, ultima, brilho, alerta);
      cena.add(sol, sol.target, ambiente, lanterna, rubro, petalas, riscos);
      cena.fog = nevoa;
      cena.add(personagem.raiz);
      sons = { vento: som.continuo('vento'), terra: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      livre(TOPO, semente, p2);
      const alto = TOPO + (ctx.quieto ? 0 : QUEDA * ABERTURA);
      posicao.set(p2.x, alto, p2.y);
      momento = ctx.quieto ? 'queda' : 'abertura';
      partida.position.set(p2.x + 9, alto + 24, p2.y + 9);
      partida.rotation.set(0, -0.75, 0);
      partida.visible = !ctx.quieto;
      posar();
      Object.assign(antes, { posicao: agora.posicao.clone(), giro: agora.giro.clone() });
      visto.copy(agora.posicao);
      painel.localizar(LONGITUDE, LATITUDE, radar);
      olhar.limites = OLHAR_NA_QUEDA;
      personagem.misturar({ queda_livre: 1 }, 0);
      if (ctx.quieto) return;
      painel.cabecas(personagem.id);
      cinema.comecar({
        duracao: ABERTURA,
        aoAcabar() {
          momento = 'queda';
          tempo = 0;
          partida.visible = vizinho.visible = false;
          painel.aviso('DODGE!', 1.6);
          painel.cabecas(null);
        },
      });
    },

    passo(dt) {
      antes.posicao.copy(agora.posicao);
      antes.giro.copy(agora.giro);
      velAntes.copy(vel);
      desceAntes = desce;
      tempo += dt;
      controles.modo(momento === 'queda' ? 'queda' : momento === 'corrida' ? 'a pé' : null);
      desdeOComeco += dt;
      if (momento === 'abertura') {
        posicao.y -= QUEDA * dt;
        passarVizinho();
      } else if (momento === 'queda') passoDaQueda(dt);
      else if (momento === 'pouso') passoDoPouso(dt);
      else if (momento === 'corrida') passoDaCorrida(dt);
      else if (momento === 'fim') {
        vel.multiplyScalar(Math.exp(-7 * dt));
        posicao.addScaledVector(vel, dt);
        cair(dt);
        rumo += giroCurto(rumo, Math.atan2(mata.ultima.x - posicao.x, mata.ultima.z - posicao.z)) * (1 - Math.exp(-8 * dt));
        camera.tremer(dt * 1.7);
      } else {
        if (posicao.y > 3) {
          posicao.y -= desce * dt;
          girado += dt * 7;
        } else if (tempo - dt <= 0) personagem.tocar('cair_no_chao', { transicao: 0.12 });
        if (tempo > 1.3 && acabou) ctx.falhar();
      }
      if (brotou >= 0) brotou += dt;
      floresta.andar(dt);
      animar(dt);
      posar();
      rastrear();
      linhas();
      // No céu a câmera está em cima: a estrela se deita de frente para ela.
      for (const e of estrelasDoCeu) e.rotation.set(-1.15 + 0.45 * Math.sin(desdeOComeco * 2.6), 0.5 * Math.cos(desdeOComeco * 2.6), 0);
      for (const e of estrelasDoChao) e.rotation.y += dt * 2.6;
      if (momento === 'fim') ultima.rotation.y += giroCurto(ultima.rotation.y, rumo) * (1 - Math.exp(-6 * dt));
      else ultima.rotation.y += dt * 2.6;
      const noCeu = momento === 'queda' || momento === 'abertura' || (momento === 'pouso' && !pouso.bateu);
      sons.vento.ajustar(noCeu ? 0.25 + desce / 160 : 0.06 + 0.05 * sombra, noCeu ? 0.7 + desce / 90 : 0.55);
      const falta = Math.hypot(posicao.x - mata.ultima.x, posicao.z - mata.ultima.z);
      sons.terra.ajustar(posicao.y < 5 ? 0.5 * degrau(48, 4, falta) : 0, 0.45);
    },

    desenhar(alfa, dt) {
      const { raiz } = personagem;
      raiz.position.lerpVectors(antes.posicao, agora.posicao, alfa);
      raiz.quaternion.slerpQuaternions(antes.giro, agora.giro, alfa);
      // O quadril é o centro no ar: o corpo gira em volta dele e a câmera não balança.
      visto.copy(raiz.position);
      const chao = momento === 'corrida' || momento === 'fim';
      if (!chao) visto.add(v.copy(pivo).applyQuaternion(raiz.quaternion));
      raiz.visible = !(protegido > 0 && (momento === 'queda' || momento === 'corrida') && Math.floor(protegido * 12) % 3 === 2);
      gestos.desfazer();
      personagem.atualizar(dt);
      gesticular();
      if (momento === 'fim') {
        // Ele alcança a estrela, e ela vem pousar na mão.
        personagem.posicaoDoOsso('encaixe_mao_D', w).y += ESTRELA * 0.72;
        ultima.position.set(mata.ultima.x, mata.ultima.altura, mata.ultima.z).lerp(w, degrau(0.1, 0.6, noDesenho(tempo, alfa)));
        rubro.position.copy(ultima.position);
        brilho.position.copy(ultima.position);
      }

      const y = visto.y;
      ceuSorteado.perigos.forEach((o, i) => {
        const veiculo = veiculos[i];
        if (!veiculo) return;
        veiculo.visible = o.y - y < 40 && y - o.y < 420 && y > 40;
        if (!veiculo.visible) return;
        lugarDoPerigo(o, y, veiculo.position);
        // Depois de passar pela asa ele fica embaixo dela: por um instante o avião taparia a tela.
        const acima = o.y - y;
        if (o.tipo === 'aviao' && acima > 0.4 && acima < 8 && Math.hypot(veiculo.position.x - visto.x, veiculo.position.z - visto.z) < 11) veiculo.visible = false;
      });
      let bando = 0;
      for (const o of ceuSorteado.perigos) {
        if (o.tipo !== 'passaros') continue;
        lugarDoPerigo(o, y, w);
        passaros.por(bando++, w.x, w.y, w.z, o.rumo);
      }
      passaros.visible = y > 40;
      passaros.atualizar(dt);
      asas.value += dt;

      if (y < 6) {
        const forte = momento === 'pouso' || momento === 'desmaio' ? 1 : 0.9;
        if (chao) {
          campo.tocar(0, visto.x, visto.z, 0.6, forte * degrau(0.9, 0.2, y));
          for (let i = 1; i < TOQUES; i++) campo.tocar(i, 0, 0, 0.001, 0);
          // O chão estufa em volta de cada broto por perto.
          let toque = 1;
          for (const { a, k } of brotos) {
            const idade = floresta.idade(k);
            if (toque === TOQUES || idade < -AVISO_DO_BROTO - 0.1 || Math.hypot(a.x - visto.x, a.z - visto.z) > 20) continue;
            campo.tocar(toque++, a.x, a.z, 1.7, degrau(-AVISO_DO_BROTO, 0.2, idade));
          }
        } else {
          DEITA.forEach(([osso, raio], i) => {
            personagem.posicaoDoOsso(osso, w);
            campo.tocar(i, w.x, w.z, raio, degrau(1.4, 0.25, w.y));
          });
        }
      }
      let clareia = 0;
      for (const { a, k } of brotos) {
        const idade = floresta.idade(k);
        if (idade < -AVISO_DO_BROTO || idade > 0.5) continue;
        clareia = degrau(-AVISO_DO_BROTO, -AVISO_DO_BROTO + 0.2, idade) * (1 - degrau(0, 0.5, idade));
        const largo = misturar(1.9, 3.1, degrau(-AVISO_DO_BROTO, 0.1, idade)) * (1 + 0.1 * Math.sin(idade * 30));
        alerta.scale.setScalar(largo);
        // Quase todo acima do chão, para não ser cortado por ele.
        alerta.position.set(a.x, largo * 0.42, a.z);
      }
      alerta.material.opacity = clareia * 0.8;
      velVista.lerpVectors(velAntes, vel, alfa);
      filmagem.filmar(camera, { momento, tempo: noDesenho(tempo, alfa), corpo: visto, vel: velVista, desce: misturar(desceAntes, desce, alfa), rumo: rumoVisto, ultima: mata.ultima, livrar, livre: semTronco, sairDoTronco: livrarDosTroncos }, dt);
      iluminar(dt);
      petalas.atualizar(dt, sombra, camera.three.position);
      foco.value.copy(visto).y += chao ? 1.05 : 0.1;
      riscos.visible = y > 12;
      riscos.material.uniforms['forca']!.value = 0.05 + 0.3 * degrau(FREADA, MERGULHO, desce);
      riscos.material.uniforms['comprido']!.value = desce / 28;
      const falta = Math.hypot(visto.x - mata.ultima.x, visto.z - mata.ultima.z);
      const pulsa = 1 + 0.12 * Math.sin(desdeOComeco * 7);
      // O clarão nasce da estrela e cresce; em volta continua preto.
      const clarao = momento === 'fim' ? degrau(0.2, 2.4, tempo) ** 2 : 0;
      const surge = brotou < 0 ? 0 : degrau(34, 16, falta);
      // De longe o halo é o farol que chama; de perto encolhe até ser só a borda dela.
      brilho.scale.setScalar(misturar(0.95, 3.4, degrau(3, 26, falta)) * (1 + 0.35 * clarao) * pulsa);
      brilho.material.opacity = surge * 0.85;
      ultima.visible = surge > 0;
      rubro.intensity = surge * (1.4 + 3.6 * clarao) * pulsa;
      v.set(visto.x, Math.max(0, visto.y), visto.z);
      if (chao) v.addScaledVector(w.set(Math.sin(rumoVisto), 0, Math.cos(rumoVisto)), 12);
      sol.seguir(v);
      campo.atualizar(camera.three, dt, nevoa.far);
      floresta.podar(camera.three, sol);
      // Cresce do chão junto com a mata.
      fundo.visible = sombra > 0.02;
      fundo.position.set(visto.x, 0, visto.z);
      fundo.scale.y = Math.max(0.01, sombra);
    },

    encerrar() {
      for (const s of Object.values(sons ?? {})) s.parar();
    },

    piloto() {
      if (momento === 'queda') {
        const estrela = estrelasDoCeu.find(e => e.visible && posicao.y > e.position.y && posicao.y - e.position.y < 90);
        if (estrela) p2.set(estrela.position.x, estrela.position.z);
        else livre(posicao.y - 26, semente, p2);
        const [dx, dz] = [p2.x - posicao.x, p2.y - posicao.z];
        return { x: limitar(-(dx * 0.4 - vel.x * 0.06), -1, 1), y: limitar(dz * 0.4 - vel.z * 0.06, -1, 1) };
      }
      if (momento !== 'corrida') return {};
      const estrela = estrelasDoChao.find(e => e.visible && e.position.z > posicao.z - 1 && e.position.z - posicao.z < 11);
      const naFrente = Math.min(posicao.z + 4, FIM);
      let [x, z] = estrela ? [estrela.position.x, estrela.position.z] : [caminho(naFrente, semente), naFrente];
      const aFrente = (o: { x: number; z: number }, longe: number) => o.z > posicao.z - 0.8 && o.z - posicao.z < longe;
      const espinho = mata.espinheiros.find(e => aFrente(e, 6) && Math.abs(e.x - posicao.x) < e.raio + 1);
      const broto = brotos.find(({ a }) => aFrente(a, 9));
      let pular = false;
      if (broto && !estrela) x = broto.a.x + (Math.sign(caminho(broto.a.z, semente) - broto.a.x) || 1) * 1.7;
      else if (espinho && !estrela) x = espinho.x + (Math.sign(caminho(espinho.z, semente) - espinho.x) || 1) * (espinho.raio + 1);
      if (espinho && espinho.z - posicao.z < 2.1 && Math.abs(espinho.x - posicao.x) < espinho.raio + 0.5) pular = true;
      if (z >= FIM - 0.01) z = FIM + 1;
      const [dx, dz] = [x - posicao.x, z - posicao.z];
      const d = Math.hypot(dx, dz) || 1;
      const [s, c] = [Math.sin(rumoVisto), Math.cos(rumoVisto)];
      return { x: (-dx * c + dz * s) / d, y: (dx * s + dz * c) / d, pular, especial: posicao.z > 76 && posicao.z < FIM - 25 };
    },
  };
}
