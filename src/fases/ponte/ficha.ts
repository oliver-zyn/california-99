import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'ponte', nome: 'BRIDGE', ordem: 6, personagem: 'buck',
  controles: {
    'no cabo': [
      ['lados', 'EQUILIBRAR'],
      ['pular', 'SALTAR AO SOLTAR'],
      ['baixo', 'FREAR'],
      ['especial', 'GANHAR VELOCIDADE'],
    ],
    'no ar': [
      ['lados', 'GIRAR'],
      ['cimaOuBaixo', 'MORTAL'],
      ['acao', 'PEGAR A PRANCHA'],
    ],
  },
} satisfies FichaFase;
