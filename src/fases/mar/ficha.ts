import type { FichaFase } from '../../motor/tipos';

export default {
  id: 'mar', nome: 'DEEP SEA', ordem: 3, personagem: 'ray',
  controles: {
    nado: [
      ['lados', 'VIRAR'],
      ['cimaOuBaixo', 'SUBIR E DESCER'],
      ['pular', 'ARRANCAR'],
      ['especial', 'NADAR FORTE'],
      ['acao', 'MONTAR NO TUBARÃO'],
    ],
    carona: [
      ['lados', 'GUIAR O TUBARÃO'],
    ],
    surfe: [
      ['lados', 'CORRER NA ONDA'],
      ['cimaOuBaixo', 'SUBIR E DESCER'],
      ['pular', 'SALTAR'],
    ],
  },
} satisfies FichaFase;
