import { type Scene, Vector3 } from 'three';
import { TAU, aproximar, giroCurto, limitar } from '../../motor/contas';
import { Sorteio } from '../../motor/sorteio';
import { type Corredor, RAIO } from './corredor';
import { AGENTES, type Figura, type Gentes, type IdModelo, PEDESTRES } from './gente';
import { DEPOIS_DO_TRECHO, FAIXA, type Gente, LADO_DIREITO, LADO_ESQUERDO, type PapelNaRua, TRECHOS, VAO_DA_FILA } from './mapa';
import type { Mundo } from './mundo';

type Estado = 'normal' | 'empurrado' | 'caido' | 'levantando' | 'segurando' | 'desistiu';

const RAIOS: Partial<Record<PapelNaRua, number>> = { rainha: 0.62, rosquinha: 0.85, astronauta: 0.45 };
/** Quem está fora desta janela, em metros a partir do jogador, dorme. */
const ATRAS = 14;
const FRENTE = 78;
/** Altura em que os pés passam por cima da cabeça de alguém. */
export const POR_CIMA = 1.32;
const AGARRA = 0.95;
/** Não saem do lugar quando alguém encosta. */
const PLANTADOS: ReadonlySet<PapelNaRua> = new Set(['parado', 'fileira']);
/** Onde a câmera anda na frente do jogador, o pedestre vai pela beirada. */
const BEIRADA = 1.5;
const filmado = (z: number) => TRECHOS.some(({ de, ate }) => z > de - 4 && z < ate + DEPOIS_DO_TRECHO);

const DE_PRETO = { cima: ['#0c0b10'], cabelo: ['#d9a84a', '#a84a1c', '#c8781f', '#e0b86a'] };

export class Pessoa {
  readonly posicao = new Vector3();
  readonly antes = new Vector3();
  readonly velocidade = new Vector3();
  rumo: number;
  rumoAntes: number;
  estado: Estado = 'normal';
  tempo = 0;
  acordada = false;
  /** Fora da rua de vez. */
  saiu = false;
  saltada = false;
  readonly raio: number;
  /** Faixa em que anda. */
  faixa: number;
  /** Cada um tem seu ritmo. */
  readonly fase: number;
  #tocando = '';

  constructor(
    readonly dados: Gente,
    readonly figura: Figura,
    s: Sorteio,
  ) {
    this.posicao.set(dados.x, 0, dados.z);
    this.antes.copy(this.posicao);
    this.faixa = dados.x;
    this.rumo = dados.papel === 'fila' ? Math.PI / 2 : dados.sentido > 0 ? 0 : Math.PI;
    // Quem olha a vitrine fica de frente para a loja; os fotógrafos, para o tapete.
    if (dados.papel === 'parado') this.rumo = -Math.PI / 2 + s.entre(-0.6, 0.6);
    if (dados.papel === 'fileira') this.rumo = Math.PI / 2 + s.entre(-0.3, 0.3);
    this.rumoAntes = this.rumo;
    this.fase = s.valor() * TAU;
    this.raio = RAIOS[dados.papel] ?? 0.32;
  }

  get papel(): PapelNaRua {
    return this.dados.papel;
  }

  get deAgente(): boolean {
    return this.papel === 'agente' || this.papel === 'perseguidor';
  }

  /** No chão ou fora de combate: não segura nem atrapalha. */
  get fora(): boolean {
    return this.estado === 'caido' || this.estado === 'levantando';
  }

  mudar(estado: Estado): void {
    this.estado = estado;
    this.tempo = 0;
  }

  tocar(nome: string, transicao = 0.25, velocidade = 1): void {
    if (this.#tocando === nome) return;
    this.#tocando = nome;
    this.figura.corpo?.tocar(nome, { transicao, velocidade });
  }

  andar(rapidez: number): void {
    const clipe = rapidez < 2.6 ? 'andar' : rapidez < 7.5 ? 'correr' : 'correr_rapido';
    this.tocar(clipe, 0.25);
    this.figura.corpo?.acompanhar(rapidez / (this.figura.corpo.raiz.scale.y || 1));
  }
}

export interface Avisos {
  /** Alguém comum levou o esbarrão. */
  esbarrou(p: Pessoa, forca: number): void;
  agarrou(p: Pessoa): void;
  soltou(p: Pessoa): void;
  derrubou(p: Pessoa): void;
  /** Passou por cima de um agente. */
  saltou(p: Pessoa): void;
  /** Pisou em alguém: a rosquinha é uma cama elástica. */
  quicou(p: Pessoa): void;
}

/** Todo mundo que está na calçada, menos o jogador. */
export class Multidao {
  readonly pessoas: Pessoa[] = [];
  readonly ativas: Pessoa[] = [];
  readonly #sorteio: Sorteio;
  #apertos = 0;
  #segurando: Pessoa | null = null;
  #tempoPreso = 0;
  readonly #ponta = new Vector3();

  constructor(
    private readonly mundo: Mundo,
    private readonly avisos: Avisos,
    semente: number,
  ) {
    this.#sorteio = new Sorteio(semente * 13 + 5);
  }

  povoar(cena: Scene, gentes: Gentes, lista: readonly Gente[]): void {
    const s = this.#sorteio;
    // Ninguém repete um modelo dos últimos da fila: quem está perto nunca é igual.
    const recentes: IdModelo[] = [];
    const fila = [...lista].sort((a, b) => a.z - b.z);
    const escolher = (opcoes: readonly IdModelo[], memoria: number, z: number): IdModelo => {
      const perto = new Set(recentes.filter(m => opcoes.includes(m)).slice(-memoria));
      for (const o of fila) if (o.modelo && Math.abs(o.z - z) < 6) perto.add(o.modelo);
      const livres = opcoes.filter(o => !perto.has(o));
      const modelo = s.escolher(livres.length ? livres : opcoes);
      recentes.push(modelo);
      return modelo;
    };
    for (const dados of fila) {
      const { papel } = dados;
      const modelo: IdModelo = dados.modelo ??
        (papel === 'rainha' || papel === 'rosquinha' || papel === 'astronauta'
          ? papel
          : papel === 'agente' || papel === 'perseguidor'
            ? escolher(AGENTES, 2, dados.z)
            : papel === 'corredor'
              ? 'skatista'
              : escolher(PEDESTRES, 5, dados.z));
      const p = new Pessoa(dados, gentes.criar(modelo, s, papel === 'fileira' ? DE_PRETO : undefined), s);
      p.figura.raiz.visible = false;
      cena.add(p.figura.raiz);
      this.pessoas.push(p);
    }
  }

  passo(dt: number, tempo: number, jogador: Corredor, apertou: boolean): void {
    const { posicao: j } = jogador;
    this.ativas.length = 0;
    for (const p of this.pessoas) {
      const dz = p.posicao.z - j.z;
      const dentro = !p.saiu && dz > -ATRAS && dz < FRENTE;
      if (dentro) this.ativas.push(p);
      p.acordada = dentro;
      p.antes.copy(p.posicao);
      p.rumoAntes = p.rumo;
    }
    for (const p of this.ativas) this.#mover(p, dt, tempo, jogador);
    this.#separar();
    for (const p of this.ativas) this.#encostar(p, jogador);
    this.#segurar(dt, jogador, apertou);
  }

  #mover(p: Pessoa, dt: number, tempo: number, jogador: Corredor): void {
    p.tempo += dt;
    const { posicao: q, velocidade: v } = p;
    if (p.estado === 'empurrado' || p.fora) {
      v.multiplyScalar(Math.exp(-3.5 * dt));
      q.addScaledVector(v, dt);
      if (p.estado === 'empurrado') {
        p.tocar('tropecar', 0.08, 1.3);
        if (p.tempo > 0.8) p.mudar('normal');
      } else if (p.estado === 'caido') {
        p.tocar('caido', 0.18);
        if (p.tempo > 2.2) p.mudar('levantando');
      } else {
        p.tocar('levantar', 0.15);
        if (p.tempo > 1.5) p.mudar('normal');
      }
      this.#caber(p);
      return;
    }
    if (p.estado === 'segurando') return;
    const { posicao: j } = jogador;
    const ate = j.z - q.z;
    const longe = Math.hypot(j.x - q.x, ate);

    switch (p.papel) {
      case 'agente':
      case 'perseguidor':
        this.#moverAgente(p, dt, jogador, longe);
        break;
      case 'rainha': {
        // Varre a calçada de braços abertos, de um lado ao outro, e se vira para quem chega.
        this.#rumar(p, (Math.sin(tempo * 0.75 + p.fase) * 0.95 - q.x) * 2.2, 0, 1.3, dt);
        const olha = longe < 9 ? Math.atan2(j.x - q.x, ate) : Math.PI + Math.sin(tempo * 0.9 + p.fase) * 0.8;
        p.rumo += giroCurto(p.rumo, olha) * (1 - Math.exp(-4 * dt));
        p.tocar('dancar', 0.3, 1.25);
        break;
      }
      case 'rosquinha': {
        this.#rumar(p, (Math.sin(tempo * 0.55 + p.fase) * 0.8 - q.x) * 1.5, 0, 1.2, dt);
        p.rumo = aproximar(p.rumo, Math.PI + Math.sin(tempo * 2) * 0.4, 6, dt);
        p.tocar('cantar');
        break;
      }
      case 'astronauta':
        this.#rumar(p, (Math.sin(tempo * 0.4 + p.fase) * 1.0 - q.x) * 1.2, 0, 0.9, dt);
        p.rumo += giroCurto(p.rumo, Math.atan2(v.x, 0.35)) * 3 * dt;
        p.tocar('andar');
        p.figura.corpo?.acompanhar(0.6);
        break;
      case 'fila':
        // Sobe no ônibus e outro sai da loja: a fila não acaba.
        q.x += p.dados.rapidez * dt;
        if (q.x > LADO_ESQUERDO + 0.95) {
          q.x -= VAO_DA_FILA * 5;
          p.antes.copy(q);
        }
        p.andar(p.dados.rapidez);
        break;
      case 'fotografo':
        p.tocar('olhar_em_volta');
        break;
      case 'fileira':
        p.tocar(p.fase > 1.6 ? 'cintura' : 'parado');
        break;
      case 'parado':
        p.tocar(p.fase > 3 ? 'olhar_em_volta' : 'parado');
        break;
      default:
        this.#passear(p, dt, tempo, jogador, longe);
    }
    this.#caber(p);
  }

  #rumar(p: Pessoa, vx: number, vz: number, limite: number, dt: number): void {
    const n = Math.hypot(vx, vz);
    const k = n > limite ? limite / n : 1;
    p.velocidade.x = aproximar(p.velocidade.x, vx * k, 6, dt);
    p.velocidade.z = aproximar(p.velocidade.z, vz * k, 6, dt);
    p.posicao.addScaledVector(p.velocidade, dt);
  }

  #passear(p: Pessoa, dt: number, tempo: number, jogador: Corredor, longe: number): void {
    const { posicao: q, dados } = p;
    // Cinco vezes por segundo, em instantes diferentes, escolhe por onde passar.
    if (Math.floor(tempo * 5 + p.fase) !== Math.floor((tempo - dt) * 5 + p.fase)) {
      const livre = (x: number) => {
        for (const d of [0.7, 1.5, 2.4]) if (!this.mundo.livre(x, q.z + dados.sentido * d, 0.4)) return false;
        for (const o of this.ativas) {
          const frente = (o.posicao.z - q.z) * dados.sentido;
          if (o !== p && frente > 0 && frente < 2.6 && Math.abs(o.posicao.x - x) < 0.72) return false;
        }
        return true;
      };
      if (!livre(p.faixa)) {
        for (let d = 0.4; d < 4.5; d += 0.4) {
          const lado = Math.sin(p.fase * 7) > 0 ? 1 : -1;
          const a = limitar(p.faixa + d * lado, -FAIXA, FAIXA);
          const b = limitar(p.faixa - d * lado, -FAIXA, FAIXA);
          if (livre(a) || livre(b)) {
            p.faixa = livre(a) ? a : b;
            break;
          }
        }
      }
      // Uma parte das pessoas vê o jogador chegar e abre caminho.
      const vem = (jogador.posicao.z - q.z) * dados.sentido;
      if (longe < 4 && vem > 0 && Math.cos(p.fase) > 0.3) {
        p.faixa = limitar(q.x + (q.x > jogador.posicao.x ? 0.9 : -0.9), -FAIXA, FAIXA);
      }
      if (filmado(q.z + dados.sentido * 3) && Math.abs(p.faixa) < BEIRADA) p.faixa = q.x > 0 ? BEIRADA : -BEIRADA;
    }
    this.#rumar(p, limitar((p.faixa - q.x) * 1.6, -1.1, 1.1), dados.sentido * dados.rapidez, dados.rapidez + 0.6, dt);
    const { x, z } = p.velocidade;
    if (Math.hypot(x, z) > 0.2) p.rumo += giroCurto(p.rumo, Math.atan2(x, z)) * (1 - Math.exp(-6 * dt));
    p.andar(Math.hypot(x, z));
  }

  #moverAgente(p: Pessoa, dt: number, jogador: Corredor, longe: number): void {
    const { posicao: q } = p;
    const { posicao: j } = jogador;
    const passou = j.z - q.z > 1.2;
    let [vx, vz] = [0, 0];
    if (p.estado === 'desistiu' || jogador.estado === 'caido') {
      p.tocar('parado');
    } else if (p.papel === 'perseguidor' && passou && longe < 30) {
      // Corre atrás, um pouco mais devagar que o jogador: só alcança quem tropeça.
      const perto = longe > 9 ? 7 : p.dados.rapidez;
      [vx, vz] = [((j.x - q.x) / longe) * perto, ((j.z - q.z) / longe) * perto];
      if (p.tempo > 16) p.mudar('desistiu');
    } else if (longe < 17 && !passou) {
      // Fecha o caminho de lado e só sai do lugar quando o jogador chega.
      const quer = p.faixa + limitar(j.x - p.faixa, -0.6, 0.6);
      vx = limitar((quer - q.x) * 4, -p.dados.rapidez, p.dados.rapidez);
      if (longe < 7 && Math.abs(j.x - q.x) < 2.4) vz = -1.4;
    } else if (passou && longe < 7 && p.papel === 'agente') {
      [vx, vz] = [((j.x - q.x) / longe) * 4.6, ((j.z - q.z) / longe) * 4.6];
    }
    if (p.papel === 'perseguidor' && !passou) p.tempo = 0;
    this.#rumar(p, vx, vz, 9, dt);
    const rapidez = Math.hypot(p.velocidade.x, p.velocidade.z);
    if (longe < 24) p.rumo += giroCurto(p.rumo, Math.atan2(j.x - q.x, j.z - q.z)) * (1 - Math.exp(-7 * dt));
    if (p.estado !== 'desistiu') {
      if (longe < 22 && !passou && rapidez < 2.6) p.tocar('guarda', 0.3, 1.5);
      else if (rapidez > 0.5) p.andar(rapidez);
      else p.tocar('parado');
    }
  }

  /** Não entra em parede nem sai da calçada. */
  #caber(p: Pessoa): void {
    if (p.papel === 'fila' || p.papel === 'fileira') return;
    this.mundo.resolver(p.posicao, p.raio * 0.8);
    p.posicao.x = limitar(p.posicao.x, LADO_DIREITO + 0.1, LADO_ESQUERDO);
    p.posicao.y = 0;
  }

  #separar(): void {
    const { ativas } = this;
    for (let i = 0; i < ativas.length; i++) {
      const a = ativas[i]!;
      if (a.papel === 'fila' || PLANTADOS.has(a.papel)) continue;
      for (let k = i + 1; k < ativas.length; k++) {
        const b = ativas[k]!;
        if (b.papel === 'fila') continue;
        const dx = b.posicao.x - a.posicao.x;
        const dz = b.posicao.z - a.posicao.z;
        const junto = (a.raio + b.raio) * 0.95;
        const d = Math.hypot(dx, dz);
        if (d >= junto || d < 1e-5) continue;
        const k2 = ((junto - d) / d) * (PLANTADOS.has(b.papel) ? 1 : 0.5);
        a.posicao.x -= dx * k2;
        a.posicao.z -= dz * k2;
        if (PLANTADOS.has(b.papel)) continue;
        b.posicao.x += dx * k2;
        b.posicao.z += dz * k2;
      }
    }
    // O empurrão entre eles não joga ninguém para dentro da loja nem para a rua.
    for (const p of ativas) if (!PLANTADOS.has(p.papel)) this.#caber(p);
  }

  #encostar(p: Pessoa, jogador: Corredor): void {
    if (p.fora || p.estado === 'segurando') return;
    const { posicao: j, velocidade: v } = jogador;
    const dx = j.x - p.posicao.x;
    const dz = j.z - p.posicao.z;
    const d = Math.hypot(dx, dz);
    const alto = p.papel === 'rosquinha' ? 1.75 : POR_CIMA;
    if (j.y >= alto) {
      if (d > p.raio + 0.5) return;
      if (p.papel === 'rosquinha') {
        if (v.y < 0 && j.y < 2.3) this.avisos.quicou(p);
      } else if (p.deAgente && !p.saltada) {
        p.saltada = true;
        this.avisos.saltou(p);
      }
      return;
    }
    if (jogador.estado === 'caido' || jogador.estado === 'levantando') return;
    const junto = p.raio + RAIO;
    if (p.deAgente && p.estado === 'normal' && jogador.estado !== 'preso' && d < Math.max(AGARRA, junto)) {
      if (jogador.empurrando > 0) return this.#derrubar(p, jogador, d ? dx / d : 0, d ? dz / d : 1);
      if (jogador.protegido <= 0) {
        this.#segurando = p;
        this.#apertos = 0;
        this.#tempoPreso = 0;
        p.mudar('segurando');
        jogador.prender();
        this.avisos.agarrou(p);
        return;
      }
    }
    if (d >= junto || d < 1e-5) return;
    const [nx, nz] = [dx / d, dz / d];
    const entrou = junto - d;
    const contra = -((v.x - p.velocidade.x) * nx + (v.z - p.velocidade.z) * nz);
    j.x += nx * entrou * 0.8;
    j.z += nz * entrou * 0.8;
    if (contra > 0) {
      v.x += nx * contra * 0.9;
      v.z += nz * contra * 0.9;
    }
    if (p.papel !== 'fila') {
      p.posicao.x -= nx * entrou * 0.3;
      p.posicao.z -= nz * entrou * 0.3;
    }
    if (jogador.empurrando > 0 && p.papel !== 'rosquinha') return this.#derrubar(p, jogador, nx, nz);
    if (contra > 3.4 && jogador.protegido <= 0) {
      if (p.papel !== 'fila' && p.papel !== 'rosquinha') {
        p.mudar('empurrado');
        p.velocidade.set(-nx * contra * 0.5, 0, -nz * contra * 0.5);
      }
      this.avisos.esbarrou(p, contra);
    }
  }

  #derrubar(p: Pessoa, jogador: Corredor, nx: number, nz: number): void {
    p.velocidade.set(-nx * 3.4 + jogador.velocidade.x * 0.25, 0, -nz * 3.4 + jogador.velocidade.z * 0.25);
    p.mudar(p.deAgente ? 'caido' : 'empurrado');
    if (p.deAgente) this.avisos.derrubou(p);
  }

  #segurar(dt: number, jogador: Corredor, apertou: boolean): void {
    const p = this.#segurando;
    if (!p) return;
    this.#tempoPreso += dt;
    if (apertou) this.#apertos++;
    // Fica cara a cara, puxando.
    const { posicao: j } = jogador;
    const giro = Math.atan2(j.x - p.posicao.x, j.z - p.posicao.z);
    p.rumo += giroCurto(p.rumo, giro) * (1 - Math.exp(-10 * dt));
    jogador.rumo += giroCurto(jogador.rumo, giro + Math.PI) * (1 - Math.exp(-10 * dt));
    this.#ponta.set(j.x - Math.sin(giro) * 0.86, 0, j.z - Math.cos(giro) * 0.86);
    p.posicao.lerp(this.#ponta, 1 - Math.exp(-12 * dt)).setY(0);
    p.velocidade.set(0, 0, 0);
    p.tocar('empurrar', 0.15);
    if (jogador.estado === 'preso' && this.#apertos < 4 && this.#tempoPreso < 2.6) return;
    this.#segurando = null;
    p.mudar('caido');
    p.velocidade.set(-Math.sin(giro) * 2.6, 0, -Math.cos(giro) * 2.6);
    jogador.soltar();
    this.avisos.soltou(p);
  }

  /** Os agentes param onde estão: a corrida acabou. */
  desistir(): void {
    this.largar();
    for (const p of this.pessoas) if (p.deAgente && !p.fora) p.mudar('desistiu');
  }

  /** Tira do lado do meio-fio quem está adiante de `z`, onde a câmera da chegada vai passar. No corte, ninguém vê sair. */
  abrirCaminho(z: number): void {
    for (const p of this.pessoas) if (p.posicao.x > 0 && p.posicao.z > z) p.saiu = true;
  }

  /** Larga quem estiver segurando, quando o jogador volta para trás. */
  largar(): void {
    this.#segurando?.mudar('caido');
    this.#segurando = null;
  }

  desenhar(alfa: number, dt: number): void {
    for (const p of this.pessoas) {
      const { raiz, corpo } = p.figura;
      raiz.visible = p.acordada;
      if (!p.acordada) continue;
      raiz.position.lerpVectors(p.antes, p.posicao, alfa);
      raiz.rotation.y = p.rumoAntes + giroCurto(p.rumoAntes, p.rumo) * alfa;
      corpo?.atualizar(dt);
    }
  }
}
