import {
  type AnimationClip,
  AnimationMixer,
  CapsuleGeometry,
  Group,
  type Material,
  Mesh,
  MeshPhongMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { TAU } from '../../motor/contas';
import type { Modelo } from '../../motor/modelos';
import { Sorteio } from '../../motor/sorteio';
import { molhar, molharVivo } from './agua';
import { BAIA, FLORESTA, type Fundo } from './fundo';
import { duplicar } from './modelos';

interface Morador {
  raiz: Group;
  ossos: Map<string, Object3D>;
  mixer: AnimationMixer | null;
  centro: Vector3;
  raio: number;
  ritmo: number;
  fase: number;
  tipo: 'sereia' | 'mergulhador';
}

/** Sereias que passeiam pela baía e mergulhadores de capacete que andam no fundo. */
export class Moradores extends Group {
  readonly #todos: Morador[] = [];

  constructor(
    private readonly fundo: Fundo,
    sereia: Modelo | null,
    mergulhador: Modelo | null,
    animacoes: readonly AnimationClip[],
  ) {
    super();
    const s = new Sorteio(fundo.semente * 5 + 31);
    const feitos = new Map<Material, Material>();
    const reserva = molhar(new MeshPhongMaterial({ color: '#5f8f7a' }));
    const criar = (tipo: Morador['tipo'], modelo: Modelo | null, clipe: string | null, z: number, desvio: number, alto: number) => {
      const objeto = modelo ? duplicar(modelo, m => molharVivo(m, 0.8, 2), feitos) : new Mesh(new CapsuleGeometry(0.25, 1.2, 4, 10).translate(0, 0.9, 0), reserva);
      const raiz = new Group();
      raiz.add(objeto);
      const ossos = new Map<string, Object3D>();
      objeto.traverse(o => {
        if (o.name) ossos.set(o.name, o);
        o.frustumCulled = o.castShadow = false;
      });
      let mixer: AnimationMixer | null = null;
      const achado = animacoes.find(a => a.name === clipe);
      if (modelo && achado) {
        // A sereia não tem pernas: ficam só as trilhas dos ossos que existem.
        const meu = achado.clone();
        meu.tracks = meu.tracks.filter(t => ossos.has(t.name.split('.')[0]!));
        mixer = new AnimationMixer(objeto);
        const acao = mixer.clipAction(meu);
        acao.time = s.valor() * meu.duration;
        acao.timeScale = tipo === 'sereia' ? 0.6 : 0.5;
        acao.play();
      }
      const x = fundo.caminho(z) + desvio;
      this.#todos.push({
        raiz, ossos, mixer, tipo,
        centro: new Vector3(x, fundo.altura(x, z) + alto, z),
        raio: tipo === 'sereia' ? s.entre(2, 4) : 2.4,
        ritmo: (tipo === 'sereia' ? s.entre(0.24, 0.36) : 0.11) * (s.chance(0.5) ? 1 : -1),
        fase: s.valor() * TAU,
      });
      this.add(raiz);
    };
    const vao = FLORESTA - BAIA;
    for (let i = 0; i < 12; i++) {
      const lado = i % 2 ? 1 : -1;
      criar('sereia', sereia, 'nadar_parado', BAIA + 14 + (i / 12) * (vao - 14), lado * s.entre(2.5, 5.5), s.entre(5, 10.5));
    }
    for (const [z, desvio] of [[16, 5.5], [BAIA + 24, -5], [BAIA + 60, 5.5], [FLORESTA + 14, -5]] as const) {
      criar('mergulhador', mergulhador, 'andar', z, desvio, 0);
    }
  }

  atualizar(tempo: number, dt: number, jogador: Vector3): void {
    for (const m of this.#todos) {
      m.raiz.visible = Math.abs(m.centro.z - jogador.z) < 70;
      if (!m.raiz.visible) continue;
      m.mixer?.update(dt);
      const a = m.fase + tempo * m.ritmo;
      const sinal = Math.sign(m.ritmo);
      const [x, z] = [m.centro.x + Math.sin(a) * m.raio, m.centro.z + Math.cos(a) * m.raio];
      m.raiz.rotation.set(0, Math.atan2(Math.cos(a) * sinal, -Math.sin(a) * sinal), 0, 'YXZ');
      if (m.tipo === 'mergulhador') {
        m.raiz.position.set(x, this.fundo.altura(x, z), z);
        continue;
      }
      const chao = this.fundo.altura(x, z) + 1.6;
      m.raiz.position.set(x, Math.max(chao, m.centro.y + Math.sin(tempo * 0.5 + m.fase) * 1.1), z);
      m.raiz.rotation.x = 1.05 + Math.sin(tempo * 0.5 + m.fase + 1.4) * -0.25;
      m.raiz.rotation.z = -0.25 * sinal;
      // A cauda empurra para cima e para baixo, como a de um golfinho.
      for (let i = 1; i <= 5; i++) {
        const osso = m.ossos.get(`cauda_${i}`);
        if (osso) osso.rotation.x = Math.sin(tempo * 3.1 + m.fase * 3 - i * 0.75) * (0.07 + i * 0.045);
      }
    }
  }
}
