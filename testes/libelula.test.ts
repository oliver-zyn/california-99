import { type DataTexture, Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Gestos } from '../src/fases/libelula/elenco';
import { Libelula } from '../src/fases/libelula/libelula';
import { rota, sortearPercurso } from '../src/fases/libelula/percurso';
import { FIM, Trajeto } from '../src/fases/libelula/trajeto';
import { CORPO, TOMBADO } from '../src/fases/libelula/voo';
import { Personagem } from '../src/motor/personagem';

const SEMENTES = Array.from({ length: 40 }, (_, i) => i + 1);

describe('percurso da libélula', () => {
  it('sempre há por onde passar entre os prédios e as estruturas', () => {
    const [p, base, fora] = [new Vector3(), new Vector3(), new Vector3()];
    const giro = new Quaternion();
    const apertos: string[] = [];
    for (const semente of SEMENTES) {
      const t = new Trajeto(semente);
      const { passagens, solidos } = sortearPercurso(t, semente);
      for (let s = 0; s < FIM; s += 1.5) {
        const { u, v, tombo } = rota(passagens, s);
        t.ponto(s, u, v, base);
        giro.setFromEuler(new Euler(0, t.rumo(s), tombo * TOMBADO, 'YXZ'));
        for (const c of CORPO) {
          p.copy(c.p).applyQuaternion(giro).add(base);
          const folga = solidos.menor(p, s, fora) - c.raio;
          if (folga < 0.25) apertos.push(`semente ${semente} s ${s} folga ${folga.toFixed(2)} u ${u.toFixed(1)} v ${v.toFixed(1)}`);
        }
      }
    }
    expect(apertos).toEqual([]);
  });
});

describe('bicho e montaria', () => {
  it('desenha as asas transparentes da mais longe para a mais perto', () => {
    const bicho = new Libelula(null as unknown as DataTexture);
    const camera = new PerspectiveCamera();
    const c = new Vector3();
    for (const volta of [0, 0.8, 1.6, 2.4, 3.1, 4.3, 5.5]) {
      camera.position.set(Math.sin(volta) * 5, 1.4, -Math.cos(volta) * 5);
      bicho.atualizar(0.016, { vu: 0, vv: 0, acelerando: 0, forca: 1, luz: 1 });
      bicho.ordenarAsas(camera);
      const longe = [...bicho.asas].sort((a, b) => a.renderOrder - b.renderOrder).map(m => {
        m.geometry.computeBoundingSphere();
        return m.localToWorld(c.copy(m.geometry.boundingSphere!.center)).distanceTo(camera.position);
      });
      for (let i = 1; i < longe.length; i++) expect(longe[i]!).toBeLessThan(longe[i - 1]! + 0.5);
    }
  });

  it('o giro somado à pose não se acumula de um quadro para o outro', () => {
    const quem = new Personagem('ray');
    const gestos = new Gestos();
    const eixo = new Vector3(0, 0, 1);
    const quadro = () => {
      gestos.desfazer();
      quem.atualizar(1 / 60);
      gestos.girar(quem, 'coluna', eixo, 0.2);
      gestos.girar(quem, 'coluna', eixo, 0.1);
      return quem.osso('coluna')!.quaternion.clone();
    };
    quem.tocar('montar_garupa', { transicao: 0 });
    const primeiro = quadro();
    let ultimo = primeiro;
    for (let i = 0; i < 90; i++) ultimo = quadro();
    expect(ultimo.angleTo(primeiro)).toBeLessThan(0.05);
  });
});
