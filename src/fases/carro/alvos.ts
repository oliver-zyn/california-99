import { Vector3 } from 'three';
import { Sorteio } from '../../motor/sorteio';
import { COLINA, CRUZAMENTO, CRUZAMENTOS, type Percurso, RIO, ROSQUINHA, SALTO } from './percurso';
import { FAIXAS } from './transito';

/** Rosquinha gigante: altura do furo, raio do furo e raio da massa, em metros. */
export const ALTURA_DA_ROSQUINHA = 14.1;
export const FURO = 3.3;
export const GOMO = 2.1;

/** Seis estrelas: na contramão da ponte, no salto do viaduto, numa ladeira, no rio, na rosquinha e na colina. */
export function sortearEstrelas(pista: Percurso, semente: number): Vector3[] {
  const s = new Sorteio(semente * 13 + 2);
  const em = (onde: number, u: number, acima: number) => {
    const p = pista.ponto(onde, u, new Vector3());
    p.y += acima;
    return p;
  };
  const cruzamento = CRUZAMENTOS[s.inteiro(1, 3)]! + CRUZAMENTO;
  const noAr = pista.ponto(cruzamento, 0, new Vector3()).y + 1.9;
  const rosquinha = em(ROSQUINHA, 0, 0).setY(ALTURA_DA_ROSQUINHA);
  return [
    em(s.entre(300, 420), FAIXAS[s.inteiro(0, 1)]!, 1),
    em(SALTO + 27, s.entre(-3, 3), 0).setY(pista.chao(SALTO) + 2),
    em(cruzamento + 13, s.entre(-2.5, 2.5), 0).setY(noAr),
    em(s.entre(RIO + 124, RIO + 142), s.chance(0.5) ? 4.5 : -4.5, 1.2),
    rosquinha,
    em(s.entre(COLINA + 210, COLINA + 400), s.chance(0.5) ? 2.7 : -2.7, 1),
  ];
}
