import { Quaternion, Vector3 } from 'three';
import { afterEach, expect, it } from 'vitest';
import { desfazer } from '../src/fases/centro/poses';
import { agarrarBarbatana, ALTURAS, bordaDaBarbatana, GARUPA } from '../src/fases/mar/carona';
import { CorpoDeVerdade, Solido } from './corpo';

const TUBARAO = 'public/modelos/mar/tubarao.glb';
const [lombo, barbatana] = [new Solido(TUBARAO, 'pele'), new Solido(TUBARAO, 'nadadeiras')];

afterEach(desfazer);

it.each([1, -1])('na carona as duas mãos se fecham na borda da barbatana e o corpo encosta no lombo, com a câmera do lado %i', lado => {
  const corpo = new CorpoDeVerdade('ray');
  const { personagem } = corpo;
  personagem.raiz.position.set(GARUPA.x * lado, GARUPA.y - 0.97, GARUPA.z);
  agarrarBarbatana(personagem, new Vector3(), new Quaternion(), lado, 0.4, 1);
  for (const [mao, s] of [['E', 1], ['D', -1]] as const) {
    const pele = corpo.pontos('pele', new RegExp(`^(mao|falange|ponta|polegar)_${mao}$`)).filter((_, i) => i % 2 === 0);
    const longe = pele.map(p => barbatana.distancia(p));
    expect(Math.min(...longe), `a mão ${mao} fura a barbatana`).toBeGreaterThan(-0.008);
    expect(Math.min(...longe), `a mão ${mao} está solta`).toBeLessThan(0.008);
    // Fechada: o dorso de um lado, a ponta dos dedos do outro, atrás da borda da frente.
    const atras = (p: { x: number; y: number; z: number }) => p.z < bordaDaBarbatana(p.y).z;
    expect(pele.some(p => p.osso === `ponta_${mao}` && p.x * s < -0.01 && atras(p)), `os dedos de ${mao} não dão a volta`).toBe(true);
    expect(pele.some(p => p.osso === `mao_${mao}` && p.x * s > 0.01 && atras(p)), `a palma de ${mao} não chega à borda`).toBe(true);
    const { y } = personagem.posicaoDoOsso(`encaixe_mao_${mao}`);
    expect(Math.abs(y - ALTURAS[mao])).toBeLessThan(0.03);
  }
  const tronco = corpo.pontos('calca', /quadril|coluna|coxa/).filter((_, i) => i % 2 === 0);
  const ateOLombo = Math.min(...tronco.map(p => lombo.distancia(p)));
  expect(ateOLombo, 'o corpo flutua').toBeLessThan(0.01);
  expect(ateOLombo, 'o corpo afunda').toBeGreaterThan(-0.04);
  const naLamina = corpo.pontos('pele', /cabeca|pescoco|peito|braco/).filter((_, i) => i % 2 === 0).map(p => barbatana.distancia(p));
  expect(Math.min(...naLamina), 'o corpo atravessa a barbatana').toBeGreaterThan(-0.01);
}, 30_000);
