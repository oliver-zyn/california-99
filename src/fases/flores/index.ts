import { AdditiveBlending, Color, Fog, type Group, PointLight, Quaternion, Sprite, SpriteMaterial, Vector2, Vector3 } from 'three';
import { TAU, aproximar, degrau, giroCurto, limitar, misturar } from '../../motor/contas';
import { type Ceu, criarCeu } from '../../motor/efeitos/ceu';
import { pintarTextura } from '../../motor/efeitos/texturas';
import { criarEstrela } from '../../motor/estrela';
import { luzAmbiente, Sol } from '../../motor/luz';
import type { Contato } from '../../motor/painel/instrumentos';
import type { Contexto, Fase } from '../../motor/tipos';
import { Perseguidora, type Vista } from '../neve/camera';
import { Campo, dentroDaMata } from './campo';
import { ALCANCE_DO_BANDO, criarAviao, criarDirigivel, DIRIGIVEL, livre, Nuvens, Passaros, type Perigo, RAIO_DO_POCO, Riscos, sortearCeu, TOPO } from './ceu';
import { RadarDoCampo } from './instrumento';
import { BORDA, caminho, criarMata, FIM, sortearMata } from './mata';
import { Petalas } from './petalas';

type Momento = 'abertura' | 'queda' | 'pouso' | 'corrida' | 'fim' | 'desmaio';

const LONGITUDE = -118.4;
const LATITUDE = 34.72;
const SOL = new Vector3(0.5, 0.72, -0.48).normalize();
const CEU = '#7f90ea';
const BREU = '#06120b';
const ABERTURA = 2.7;
/** Metros por segundo: de barriga, de braços abertos e de cabeça. */
const QUEDA = 42;
const FREADA = 31;
const MERGULHO = 62;
const PARA_O_LADO = 17;
/** Altura em que o campo começa a florir. */
const FLORADA = 120;
/** Quadril acima da origem do personagem, de barriga para baixo. */
const QUADRIL = 0.97;
const DEITADO = 1.5;
const LEVANTA = 2.2;
const CORRER = 6.2;
const DISPARAR = 9.3;
const LIMITES = { x: 88, z0: -55, z1: FIM + 9 };

const CIMA = new Vector3(0, 1, 0);
const FRENTE = new Vector3(0, 0, 1);
const ESQUERDA = new Vector3(1, 0, 0);

/** Queda livre do céu até um campo que floresce, e a corrida pela mata escura até a estrela. */
export default function flores(ctx: Contexto): Fase {
  const { cena, camera, entrada, painel, placar, som, personagem, semente, sorteio } = ctx;
  const ceuSorteado = sortearCeu(semente);
  const mata = sortearMata(semente);
  const radar = new RadarDoCampo();
  const tela = new Perseguidora();
  const sol = new Sol({ direcao: SOL, sombra: 46, forca: 0.95, cor: '#fff1dd' });
  const ambiente = luzAmbiente('#8f98d8', 0.4);
  const lanterna = new PointLight('#e4e6ff', 0, 11, 1.1);
  const petalas = new Petalas(220);
  const riscos = new Riscos();
  const nevoa = new Fog(CEU, 700, 4200);
  const foco = { value: new Vector3(0, 1, 0) };
  const estrelasDoCeu: ReturnType<typeof criarEstrela>[] = [];
  const estrelasDoChao: ReturnType<typeof criarEstrela>[] = [];
  const veiculos: (Group | null)[] = [];
  const passados = new Set<Perigo>();
  let campo: Campo;
  let ceu: Ceu;
  let nuvens: Nuvens;
  let passaros: Passaros;
  /** De onde ele cai. */
  let partida: Group;
  let ultima: ReturnType<typeof criarEstrela>;
  let brilho: Sprite;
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
  const posicao = new Vector3(0, TOPO, 0);
  const vel = new Vector3();
  const pouso = { de: new Vector3(), x: 0, z: 0, dura: 2.6, alto: FLORADA };
  const inclina = { lado: 0, frente: 0 };
  const antes = { posicao: new Vector3(), giro: new Quaternion() };
  const agora = { posicao: new Vector3(), giro: new Quaternion() };
  const visto = new Vector3();
  const q = new Quaternion();
  const v = new Vector3();
  const w = new Vector3();
  const p2 = new Vector2();
  const corDoCeu = new Color(CEU);
  const corDoBreu = new Color(BREU);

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
  som.receita('terremoto', (o, s, t, tom) => {
    o.chiado(o.envelope(s, t, 1, 2.6, 0.7), t, 2.6, 'lowpass', 130 * tom, 60, 1.5);
    o.nota(o.envelope(s, t, 0.7, 2.6, 0.6), t, 46 * tom, 30, 2.5, 'triangle');
  });

  /** Onde o avião ou o bando está quando o jogador passa pela altitude `y`. Todos se cruzam no sorteado. */
  function lugarDoPerigo(o: Perigo, y: number, alvo: Vector3): Vector3 {
    const passo = o.tipo === 'aviao' ? 0.95 : o.tipo === 'passaros' ? 0.3 : 0.06;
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
    return Math.abs(dy) > 2.4 ? Math.abs(dy) : Math.hypot(dx, dz) - ALCANCE_DO_BANDO;
  }

  function bater(o: Perigo, fora: Vector2): void {
    const leve = o.tipo === 'passaros';
    passados.add(o);
    protegido = 1.3;
    vel.x = fora.x * (leve ? 9 : 21);
    vel.z = fora.y * (leve ? 9 : 21);
    desce *= leve ? 0.7 : 0.35;
    rodopio = (sorteio.chance(0.5) ? 1 : -1) * (leve ? 6 : 10);
    som.tocar(leve ? 'bando' : o.tipo === 'dirigivel' ? 'batida' : 'lataria');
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
      const distancia = encostar(o, posicao.x, posicao.y + QUADRIL, posicao.z, p2);
      if (distancia < 0) {
        if (protegido <= 0) {
          bater(o, p2);
          if (momento !== 'queda') return;
        }
        if (o.tipo !== 'passaros') {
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
      v.copy(posicao).y += QUADRIL;
      if (v.distanceToSquared(e.position) < 3.6 ** 2) pegar(e);
    }
    if (posicao.y < FLORADA) pousar();
  }

  function pegar(e: ReturnType<typeof criarEstrela>): void {
    e.visible = false;
    placar.estrela();
    som.tocar('estrela');
    painel.bonus('STAR +250');
  }

  function pousar(): void {
    momento = 'pouso';
    tempo = 0;
    rodopio = 0;
    pouso.de.copy(posicao);
    pouso.alto = posicao.y;
    pouso.x = posicao.x * 0.4;
    pouso.z = limitar(posicao.z * 0.4 - 6, -18, 8);
    pouso.dura = (posicao.y * 1.25) / limitar(desce, 34, 48);
    som.tocar('florada');
    personagem.misturar({ caido: 1 }, 1.1);
  }

  /** O campo abre em volta do ponto da queda e ele cai de costas nas flores. */
  function passoDoPouso(dt: number): void {
    const { dura, de } = pouso;
    const t = tempo / dura;
    campo.uniformes.florada.value.set(pouso.x, pouso.z, t < 1 ? misturar(0, 150, t ** 0.8) : 150 + (tempo - dura) * 190);
    if (t < 1) {
      const lado = degrau(0, 1, t);
      posicao.set(misturar(de.x, pouso.x, lado), pouso.alto * (1 - t) ** 1.25, misturar(de.z, pouso.z, lado));
      girado = aproximar(girado, 0, 3, dt);
      return;
    }
    if (tempo - dt < dura) {
      posicao.set(pouso.x, 0, pouso.z);
      girado = 0;
      vel.set(0, 0, 0);
      som.tocar('pouso');
      som.tocar('folhas');
      camera.tremer(0.5);
      entrada.vibrar(0.8, 0.25);
      placar.somar(500);
      painel.bonus('LANDING +500');
      // O tombo cansa, mas nunca acaba com o jogo.
      placar.ferir(Math.min(0.2, Math.max(0, placar.vida - 0.15)));
      for (let i = 0; i < 90; i++) {
        const a = sorteio.entre(0, TAU);
        v.set(posicao.x + Math.sin(a) * 0.5, 0.5, posicao.z + Math.cos(a) * 0.9);
        w.set(Math.sin(a) * 2.4, sorteio.entre(1.5, 5), Math.cos(a) * 2.4);
        petalas.emitir(v, w, 2.6);
      }
    }
    const caiu = tempo - dura;
    const pular = caiu > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao'));
    if (pular && caiu < DEITADO) tempo = dura + DEITADO;
    if (tempo >= dura + DEITADO && tempo - dt < dura + DEITADO) personagem.tocar('levantar', { transicao: 0.25 });
    if (pular && caiu < DEITADO) personagem.tocar('levantar', { transicao: 0.25 });
    if (caiu < DEITADO + LEVANTA && !(caiu > DEITADO + 1.3 && Math.hypot(entrada.mover.x, entrada.mover.y) > 0.3)) return;
    momento = 'corrida';
    tempo = 0;
    rumo = rumoVisto = 0;
    painel.aviso('FIND THE STAR!', 2.2);
    tela.cortar(0, vista());
    camera.cortar();
  }

  function passoDaCorrida(dt: number): void {
    protegido -= dt;
    trope += dt;
    const { x, y } = entrada.mover;
    const quanto = Math.min(1, Math.hypot(x, y));
    const [s, c] = [Math.sin(rumoVisto), Math.cos(rumoVisto)];
    const rapido = (entrada.segurando('especial') ? DISPARAR : CORRER) * misturar(0.25, 1, degrau(0.35, 1, trope));
    v.set(s * y - c * x, 0, c * y + s * x);
    if (quanto > 0.12) v.setLength(quanto * rapido);
    else v.set(0, 0, 0);
    const pressa = noAr ? 1.5 : 9;
    vel.x = aproximar(vel.x, v.x, pressa, dt);
    vel.z = aproximar(vel.z, v.z, pressa, dt);
    const rapidez = Math.hypot(vel.x, vel.z);
    if (rapidez > 0.4) rumo += giroCurto(rumo, Math.atan2(vel.x, vel.z)) * (1 - Math.exp(-12 * dt));
    // A câmera acompanha as curvas, menos quando ele corre de volta para ela.
    const desvio = giroCurto(rumoVisto, rumo);
    if (rapidez > 1 && Math.abs(desvio) < 2.3) rumoVisto += desvio * (1 - Math.exp(-1.5 * dt)) * degrau(1, 5, rapidez);

    if (!noAr && entrada.apertou('pular') && trope > 0.6) {
      noAr = true;
      vertical = 5.4;
      som.tocar('pulo', { volume: 0.7 });
    }
    if (noAr) {
      vertical -= 15 * dt;
      posicao.y += vertical * dt;
      if (posicao.y <= 0) {
        posicao.y = 0;
        noAr = false;
        som.tocar('pouso', { volume: 0.35 });
        espalhar(8);
      }
    }
    posicao.x += vel.x * dt;
    posicao.z += vel.z * dt;
    for (const a of mata.arvores) {
      const [dx, dz] = [posicao.x - a.x, posicao.z - a.z];
      const r = a.raio + 0.34;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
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
      if (!placar.ferir(0.08)) return desmaiar();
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
        espalhar(rapidez > 7 ? 5 : 2);
        placar.somar(rapidez > 7 ? 8 : 5);
      }
    }
    for (const e of estrelasDoChao) if (e.visible && Math.hypot(posicao.x - e.position.x, posicao.z - e.position.z) < 1.5 && posicao.y < 2) pegar(e);
    const falta = Math.hypot(posicao.x - mata.ultima.x, posicao.z - mata.ultima.z);
    // O chão já treme antes de ele chegar: a fase seguinte é o terremoto.
    if (falta < 42) camera.tremer(dt * 1.5 * (0.2 + 0.32 * degrau(42, 6, falta)));
    if (falta < 1.75) acabarNaEstrela();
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
  }

  function animar(dt: number): void {
    const { x, y } = entrada.mover;
    if (momento === 'queda' || momento === 'abertura') {
      personagem.misturar({ queda_livre: 1 }, 0.3);
      const mergulha = degrau(QUEDA + 3, MERGULHO, desce);
      inclina.lado = aproximar(inclina.lado, limitar(-vel.x / PARA_O_LADO, -1, 1) * 0.6, 6, dt);
      inclina.frente = aproximar(inclina.frente, (momento === 'queda' ? y * 0.22 : 0) + mergulha * 0.85 - degrau(QUEDA - 3, FREADA, desce) * 0.3, 5, dt);
      void x;
    } else {
      inclina.lado = aproximar(inclina.lado, 0, 3, dt);
      inclina.frente = aproximar(inclina.frente, 0, 3, dt);
    }
    if (momento !== 'corrida') return;
    const rapidez = Math.hypot(vel.x, vel.z);
    if (noAr) personagem.misturar({ ar: 1 }, 0.12);
    else if (trope > 0.75) {
      const anda = degrau(0.3, 1.6, rapidez);
      const corre = degrau(CORRER + 0.4, DISPARAR - 0.4, rapidez);
      personagem.misturar({ parado: 1.001 - anda, correr: anda * (1 - corre) + 0.001, correr_rapido: anda * corre + 0.001 }, 0.15);
      personagem.acompanhar(Math.max(rapidez, 2));
    }
  }

  function posar(): void {
    agora.posicao.copy(posicao);
    if (momento === 'corrida' || momento === 'fim' || (momento === 'desmaio' && posicao.y < 3)) {
      agora.giro.setFromAxisAngle(CIMA, rumo);
      return;
    }
    // No ar o corpo gira em volta do quadril.
    agora.giro
      .setFromAxisAngle(CIMA, girado)
      .multiply(q.setFromAxisAngle(FRENTE, inclina.lado))
      .multiply(q.setFromAxisAngle(ESQUERDA, inclina.frente));
    v.set(0, QUADRIL, 0).applyQuaternion(agora.giro);
    agora.posicao.sub(v);
    agora.posicao.y += QUADRIL;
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
        if (falta < -4 || falta > 190) continue;
        lugarDoPerigo(o, posicao.y, w);
        marcar(w.x, w.z, o.tipo === 'dirigivel' ? DIRIGIVEL.raio : 5, 'obstaculo');
      }
      for (const e of estrelasDoCeu) if (e.visible && posicao.y - e.position.y < 240) marcar(e.position.x, e.position.z, 2, 'pessoa');
    } else {
      radar.alcance = 26;
      for (const a of mata.arvores) if (Math.hypot(a.x - posicao.x, a.z - posicao.z) < 27) marcar(a.x, a.z, a.raio * 1.6, 'obstaculo');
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
      [casa(150.1 + posicao.y * 0.0125), 'Y-COORD'],
      [casa(60.1 + (posicao.z - pouso.z) * 0.05), 'Z-COORD'],
    ]);
  }

  function vista(): Vista {
    const rapidez = Math.hypot(vel.x, vel.z);
    const k = degrau(CORRER, DISPARAR, rapidez);
    return {
      volta: 0.12,
      distancia: misturar(misturar(3.3, 2.7, sombra), 3.7, k * 0.6),
      altura: misturar(1.5, 1.35, sombra),
      mira: 1.02,
      desvio: 0.55,
      campo: 58 + k * 8,
    };
  }

  function filmar(dt: number): void {
    const [x, y, z] = [visto.x, visto.y + QUADRIL, visto.z];
    if (momento === 'abertura') {
      // De baixo, contra o céu: o dirigível fica para trás e ele passa pela câmera.
      const k = degrau(0.3, ABERTURA, tempo);
      const longe = misturar(23, 2.7, k);
      v.set(x + 0.5 + k * 0.9, y - longe, z - 1.2 - k * 1.2);
      w.set(x + 0.4, y, z + 0.4);
      return camera.mirar({ posicao: v, olhar: w, campo: 58, rolagem: 0.5 - k * 0.9, taxa: Infinity }, dt);
    }
    if (momento === 'queda' || (momento === 'desmaio' && y > 5)) {
      // Quase a pino: o que vem de baixo aparece no meio da tela.
      const k = degrau(QUEDA, MERGULHO, desce);
      v.set(x - vel.x * 0.03, y + 4.9 + k * 0.8, z - 1.35 - vel.z * 0.03);
      w.set(x + 0.55 - vel.x * 0.02, y - 1, z - 0.32 - vel.z * 0.02);
      if (momento === 'desmaio') v.y += tempo * 5;
      // Raspando no dirigível, a câmera escorrega por fora do casco em vez de entrar nele.
      const [cx, cz] = [v.x, v.z];
      const olhado = w.clone();
      for (const o of ceuSorteado.perigos) {
        if (o.tipo !== 'dirigivel' || Math.abs(o.y - v.y) > DIRIGIVEL.raio + 3) continue;
        const dentro = encostar(o, cx, v.y, cz, p2) - 1.1;
        if (dentro < 0) v.set(cx - p2.x * dentro, v.y, cz - p2.y * dentro);
      }
      w.copy(olhado);
      return camera.mirar({ posicao: v, olhar: w, campo: 62 + k * 12, rolagem: vel.x * 0.006, taxa: Infinity }, dt);
    }
    if (momento === 'pouso') {
      const { dura } = pouso;
      const caiu = tempo - dura;
      if (caiu < DEITADO) {
        // De cima, girando devagar: sobe para mostrar o campo que se abre e desce até o rosto.
        const t = limitar(tempo / dura, 0, 1);
        const alto = misturar(4.9, 11, degrau(0, 0.5, t)) - 8.3 * degrau(0.55, 1, t) - 0.55 * limitar(caiu / DEITADO, 0, 1);
        const a = Math.PI + 1.9 * degrau(0, 1, tempo / (dura + DEITADO));
        v.set(x + Math.sin(a) * alto * 0.2, Math.max(y - QUADRIL * degrau(0.7, 1, t) + alto, 1.2), z + Math.cos(a) * alto * 0.2);
        // Mira um pouco à esquerda dele, para o corpo não ficar atrás do painel.
        const fora = alto * 0.13 * degrau(0, 0.3, t);
        w.set(x - Math.cos(a) * fora, Math.max(y - QUADRIL * degrau(0.7, 1, t), 0.2), z + Math.sin(a) * fora);
        return camera.mirar({ posicao: v, olhar: w, campo: 60, taxa: tempo < 0.2 ? 5 : 9, taxaOlhar: 20 }, dt);
      }
      if (tempo - dt < dura + DEITADO + 0.05) camera.cortar();
      // Rente às flores, com ele se levantando atrás delas.
      const k = caiu - DEITADO;
      v.set(x + 1.75 - k * 0.12, 0.92 + k * 0.1, z - 1.75);
      w.set(x + 0.25, 0.62 + k * 0.14, z);
      return camera.mirar({ posicao: v, olhar: w, campo: 58, taxa: 6 }, dt);
    }
    if (momento === 'fim') {
      const u = mata.ultima;
      const a = Math.atan2(u.x - x, u.z - z);
      v.set(x - Math.sin(a) * 2 - Math.cos(a) * 0.65, 1.7, z - Math.cos(a) * 2 + Math.sin(a) * 0.65);
      w.set(u.x + Math.cos(a) * 0.3, u.altura, u.z - Math.sin(a) * 0.3);
      return camera.mirar({ posicao: v, olhar: w, campo: 54 - tempo * 4, taxa: 5 }, dt);
    }
    tela.mirar(camera, visto, rumoVisto, vista(), { taxa: 2.6 }, dt);
  }

  /** Céu, névoa e luz conforme ele entra na mata. */
  function iluminar(dt: number): void {
    const noChao = momento !== 'queda' && momento !== 'abertura';
    sombra = aproximar(sombra, noChao ? dentroDaMata(camera.three.position.x, camera.three.position.z, 6) : 0, 1.6, dt);
    const baixo = degrau(260, 30, posicao.y);
    nevoa.color.copy(corDoCeu).lerp(corDoBreu, sombra);
    nevoa.near = misturar(misturar(90, 60, baixo), 9, sombra);
    nevoa.far = misturar(misturar(2500, 900, baixo), 80, sombra);
    sol.intensity = Math.PI * misturar(0.95, 0.5, sombra);
    ambiente.intensity = Math.PI * misturar(0.4, 0.36, sombra);
    ceu.material.uniforms['cobertura']!.value = 0.3 * baixo;
    lanterna.intensity = momento === 'abertura' ? 6 : 5 * sombra;
    lanterna.position.copy(camera.three.position).lerp(v.copy(visto).setY(visto.y + 1.4), 0.35);
    lanterna.position.y += 0.7;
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
      cena.add(criarMata(mata, foco));
      await pausa(0.65);
      ceu = criarCeu({ topo: '#5f73de', horizonte: CEU, sombraDaNuvem: '#8496ee', nuvem: '#a9b6f6', cobertura: 0.3, sol: SOL, corDoSol: '#dfe2ff', repeticao: 2 });
      ceu.material.uniforms['forcaDoSol']!.value = 0.25;
      nuvens = new Nuvens(ceuSorteado.nuvens);
      passaros = new Passaros(ceuSorteado.perigos.filter(o => o.tipo === 'passaros').length);
      cena.add(ceu, nuvens, passaros);
      const modelos = { dirigivel: criarDirigivel(), aviao: criarAviao() };
      modelos.aviao.scale.setScalar(1.5);
      for (const o of ceuSorteado.perigos) {
        const veiculo = o.tipo === 'passaros' ? null : modelos[o.tipo].clone();
        if (veiculo) {
          veiculo.rotation.y = o.rumo;
          cena.add(veiculo);
        }
        veiculos.push(veiculo);
      }
      partida = modelos.dirigivel.clone();
      partida.visible = false;
      cena.add(partida);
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
      ultima.scale.setScalar(1.15);
      const halo = pintarTextura(128, 128, (u, y) => {
        const r = Math.hypot(u - 0.5, y - 0.5) * 2;
        return [1, 0.05 + 0.25 * limitar(1 - r * 2.5, 0, 1), 0.02, limitar(1 - r, 0, 1) ** 2.2];
      });
      brilho = new Sprite(new SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
      brilho.position.copy(ultima.position);
      cena.add(...estrelasDoCeu, ...estrelasDoChao, ultima, brilho);
      cena.add(sol, sol.target, ambiente, lanterna, petalas, riscos);
      cena.fog = nevoa;
      cena.add(personagem.raiz);
      sons = { vento: som.continuo('vento'), terra: som.continuo('motor') };
      progresso(1);
    },

    iniciar() {
      livre(TOPO, semente, p2);
      posicao.set(p2.x, TOPO, p2.y);
      momento = ctx.quieto ? 'queda' : 'abertura';
      partida.position.set(p2.x + 9, TOPO + 24, p2.y + 9);
      partida.rotation.set(0, -0.75, 0);
      partida.visible = !ctx.quieto;
      posar();
      Object.assign(antes, { posicao: agora.posicao.clone(), giro: agora.giro.clone() });
      visto.copy(agora.posicao);
      painel.localizar(LONGITUDE, LATITUDE, radar);
      if (!ctx.quieto) painel.cabecas(personagem.id);
      personagem.misturar({ queda_livre: 1 }, 0);
    },

    passo(dt) {
      antes.posicao.copy(agora.posicao);
      antes.giro.copy(agora.giro);
      tempo += dt;
      desdeOComeco += dt;
      if (momento === 'abertura') {
        posicao.y -= QUEDA * dt;
        if (tempo > ABERTURA || (tempo > 0.4 && (entrada.apertou('pular') || entrada.apertou('acao')))) {
          momento = 'queda';
          tempo = 0;
          partida.visible = false;
          painel.aviso('DODGE!', 1.6);
          painel.cabecas(null);
          camera.cortar();
        }
      } else if (momento === 'queda') passoDaQueda(dt);
      else if (momento === 'pouso') passoDoPouso(dt);
      else if (momento === 'corrida') passoDaCorrida(dt);
      else if (momento === 'fim') {
        vel.multiplyScalar(Math.exp(-7 * dt));
        posicao.addScaledVector(vel, dt);
        rumo += giroCurto(rumo, Math.atan2(mata.ultima.x - posicao.x, mata.ultima.z - posicao.z)) * (1 - Math.exp(-8 * dt));
        camera.tremer(dt * 1.9);
        if (tempo > 2.4) {
          placar.devolverTempo(20);
          ctx.concluir();
        }
      } else {
        if (posicao.y > 3) {
          posicao.y -= desce * dt;
          girado += dt * 7;
        } else if (tempo - dt <= 0) personagem.tocar('cair_no_chao', { transicao: 0.12 });
        if (tempo > 1.3 && acabou) ctx.falhar();
      }
      animar(dt);
      posar();
      rastrear();
      linhas();
      for (const e of [...estrelasDoCeu, ...estrelasDoChao]) e.rotation.y += dt * 2.6;
      if (momento === 'fim') ultima.rotation.y += giroCurto(ultima.rotation.y, rumo) * (1 - Math.exp(-6 * dt));
      else ultima.rotation.y += dt * 2.6;
      const noCeu = momento === 'queda' || momento === 'abertura' || (momento === 'pouso' && tempo < pouso.dura);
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
      if (!chao) {
        v.set(0, QUADRIL, 0).applyQuaternion(raiz.quaternion);
        visto.add(v);
        visto.y -= QUADRIL;
      }
      raiz.visible = !(protegido > 0 && (momento === 'queda' || momento === 'corrida') && Math.floor(protegido * 12) % 3 === 2);
      personagem.atualizar(dt);
      if (momento === 'fim') {
        const k = degrau(0.05, 0.5, tempo);
        personagem.girarOsso('braco_D', ESQUERDA, -1 * k);
      }

      const y = visto.y;
      ceuSorteado.perigos.forEach((o, i) => {
        const veiculo = veiculos[i];
        if (!veiculo) return;
        veiculo.visible = Math.abs(y - o.y) < 900 && y > 40;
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

      if (y < 6) {
        const forte = momento === 'pouso' || momento === 'desmaio' ? 1 : 0.9;
        if (momento === 'corrida' || momento === 'fim') {
          campo.tocar(0, visto.x, visto.z, 0.75, forte * degrau(0.9, 0.2, y));
          for (let i = 1; i < 5; i++) campo.tocar(i, 0, 0, 0.001, 0);
        } else {
          (['cabeca', 'quadril', 'pe_E', 'pe_D'] as const).forEach((osso, i) => {
            personagem.posicaoDoOsso(osso, w);
            campo.tocar(i, w.x, w.z, i === 1 ? 0.7 : 0.5, degrau(1.6, 0.3, w.y));
          });
        }
      }
      petalas.atualizar(dt);
      filmar(dt);
      iluminar(dt);
      foco.value.copy(visto).y += 1;
      riscos.visible = y > 12;
      riscos.material.uniforms['forca']!.value = 0.12 + 0.3 * degrau(FREADA, MERGULHO, desce);
      riscos.material.uniforms['comprido']!.value = desce / 28;
      const falta = Math.hypot(visto.x - mata.ultima.x, visto.z - mata.ultima.z);
      const pulsa = 1 + 0.12 * Math.sin(desdeOComeco * 7);
      brilho.scale.setScalar((3.4 + (momento === 'fim' ? 16 * degrau(1.1, 2.3, tempo) : 0)) * pulsa);
      brilho.material.opacity = degrau(140, 40, falta) * 0.9;
      v.set(visto.x, Math.max(0, visto.y), visto.z);
      if (chao) v.addScaledVector(w.set(Math.sin(rumoVisto), 0, Math.cos(rumoVisto)), 12);
      sol.seguir(v);
      campo.atualizar(camera.three, dt);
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
      const estrela = estrelasDoChao.find(e => e.visible && e.position.z > posicao.z - 1 && e.position.z - posicao.z < 26);
      const naFrente = Math.min(posicao.z + 5, FIM);
      let [x, z] = estrela ? [estrela.position.x, estrela.position.z] : [caminho(naFrente, semente), naFrente];
      const espinho = mata.espinheiros.find(e => e.z > posicao.z - 1 && e.z - posicao.z < 7 && Math.abs(e.x - posicao.x) < e.raio + 1.2);
      let pular = false;
      if (espinho && !estrela) x = espinho.x + Math.sign(caminho(espinho.z, semente) - espinho.x) * (espinho.raio + 1);
      if (espinho && espinho.z - posicao.z < 2.1 && Math.abs(espinho.x - posicao.x) < espinho.raio + 0.5) pular = true;
      if (z >= FIM - 0.01) z = FIM + 1;
      const [dx, dz] = [x - posicao.x, z - posicao.z];
      const d = Math.hypot(dx, dz) || 1;
      const [s, c] = [Math.sin(rumoVisto), Math.cos(rumoVisto)];
      return { x: (-dx * c + dz * s) / d, y: (dx * s + dz * c) / d, pular, especial: posicao.z > BORDA && posicao.z < FIM - 30 && Math.floor(posicao.z / 30) % 2 === 0 };
    },
  };
}
