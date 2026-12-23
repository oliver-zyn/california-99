import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'floresta', nome: 'REDWOODS', ordem: 4, personagem: 'dutch',
  controles: {
    'a pé': [
      ['mover', 'CORRER'],
      ['pular', 'SALTAR'],
      ['acao', 'ROLAR'],
    ],
    carrinho: [
      ['lados', 'INCLINAR O CORPO'],
      ['pular', 'SALTAR'],
      ['baixo', 'ABAIXAR'],
    ],
    cerco: [
      ['pular', 'AGARRAR A ÁRVORE'],
    ],
    escalada: [
      ['cimaOuBaixo', 'SUBIR E DESCER'],
      ['lados', 'DESVIAR'],
      ['pular', 'SUBIR DE SALTO'],
    ],
  },
} satisfies FichaFase;
