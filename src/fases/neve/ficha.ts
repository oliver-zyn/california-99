import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'neve', nome: 'SNOWBOARD', ordem: 2, personagem: 'buck',
  controles: {
    descida: [
      ['lados', 'VIRAR'],
      ['baixo', 'FREAR'],
      ['pular', 'SALTAR AO SOLTAR'],
      ['especial', 'GANHAR VELOCIDADE'],
      ['acao', 'PEGADA NO AR'],
    ],
    queda: [
      ['lados', 'GIRAR'],
      ['cimaOuBaixo', 'MORTAL'],
      ['acao', 'PEGAR A PRANCHA'],
    ],
    'no teto': [
      ['lados', 'EQUILIBRAR'],
      ['pular', 'SALTAR AO SOLTAR'],
    ],
  },
} satisfies FichaFase;
