export interface MotivoParadaCategoria {
  categoria: string;
  motivos: string[];
}

export const MOTIVOS_PARADA_CATALOGO: MotivoParadaCategoria[] = [
  {
    categoria: 'Operacional / Logística',
    motivos: [
      'Aguardando troca/retirada de caçamba',
      'Aguardando empilhadeira / trator',
      'Falta de material para triagem',
      'Aguardando prensagem / prensa cheia',
      'Chuva / Intempérie',
    ],
  },
  {
    categoria: 'Manutenção / Equipamento',
    motivos: [
      'Manutenção corretiva em máquina/prensa',
      'Motivo Técnico',
      'Parceria / Apoio Técnico',
      'Falta de energia / sistema',
      'Limpeza e organização (5S)',
    ],
  },
  {
    categoria: 'Pessoal / Turno',
    motivos: [
      'Almoço / Refeição',
      'Intervalo / Café',
      'Banheiro / Hidratação',
      'Reunião / DDS / Alinhamento',
      'Fim de expediente',
    ],
  },
];
