import { PrismaClient } from '@prisma/client';
import { calcularSweepLineHH } from '../src/domain/sweepLineEngine.js';

const prisma = new PrismaClient();

const RUAS_DATA = [
  { codigo: '1.1', nome: 'Rua 1.1 - Recebimento Norte', setor: 'Triagem' },
  { codigo: '1.2', nome: 'Rua 1.2 - Recebimento Sul', setor: 'Triagem' },
  { codigo: '2.1', nome: 'Rua 2.1 - Plásticos Rígidos', setor: 'Prensagem' },
  { codigo: '2.2', nome: 'Rua 2.2 - Papelão & Ondulados', setor: 'Prensagem' },
  { codigo: '2.10', nome: 'Rua 2.10 - Metais Ferrosos', setor: 'Prensagem' },
  { codigo: '3.1', nome: 'Rua 3.1 - Classificação Fina', setor: 'Esteira' },
  { codigo: '3.2', nome: 'Rua 3.2 - Moagem Polímeros', setor: 'Esteira' },
  { codigo: '4.1', nome: 'Rua 4.1 - Enfardamento A', setor: 'Expedição' },
  { codigo: '4.2', nome: 'Rua 4.2 - Enfardamento B', setor: 'Expedição' },
  { codigo: '5.1', nome: 'Rua 5.1 - Pátio Externo Leste', setor: 'Logística' },
  { codigo: '5.2', nome: 'Rua 5.2 - Doca Carregamento', setor: 'Logística' },
];

const MAQUINAS_DATA = [
  { codigo: 'MQ-01', nome: 'Prensa Enfardadeira Hidráulica 01', tipo: 'Prensa' },
  { codigo: 'MQ-02', nome: 'Prensa Enfardadeira Hidráulica 02', tipo: 'Prensa' },
  { codigo: 'MQ-03', nome: 'Esteira de Triagem Principal', tipo: 'Esteira' },
  { codigo: 'MQ-04', nome: 'Esteira de Triagem Secundária', tipo: 'Esteira' },
  { codigo: 'MQ-05', nome: 'Empilhadeira Hyster 2.5T', tipo: 'Empilhadeira' },
  { codigo: 'MQ-06', nome: 'Empilhadeira Toyota 3.0T', tipo: 'Empilhadeira' },
  { codigo: 'MQ-07', nome: 'Moinho Granulador 50HP', tipo: 'Moinho' },
  { codigo: 'MQ-08', nome: 'Balança Rodoviária & Paleteira', tipo: 'Balança' },
];

const ATIVIDADES_DATA = [
  { codigo: 'AT-01', nome: 'Triagem Manual em Esteira', unidadeMedida: 'KG', metaPorHH: 180 },
  { codigo: 'AT-02', nome: 'Prensagem e Enfardamento', unidadeMedida: 'KG', metaPorHH: 320 },
  { codigo: 'AT-03', nome: 'Movimentação de Fardos', unidadeMedida: 'UNID', metaPorHH: 24 },
  { codigo: 'AT-04', nome: 'Moagem de Polímeros', unidadeMedida: 'KG', metaPorHH: 210 },
  { codigo: 'AT-05', nome: 'Carregamento de Carreta', unidadeMedida: 'UNID', metaPorHH: 30 },
  { codigo: 'AT-06', nome: 'Pesagem e Etiquetagem', unidadeMedida: 'UNID', metaPorHH: 45 },
];

const COLABORADORES_NOMES = [
  'Washington Silva', 'Carlos Eduardo Souza', 'Marcos Antônio Oliveira', 'Rafael Pereira Lima',
  'Lucas Ferreira Santos', 'Gabriel Almeida Costa', 'Bruno Henrique Rocha', 'Thiago Martins Ribeiro',
  'Felipe Augusto Gomes', 'Rodrigo Carvalho Dias', 'André Luiz Barbosa', 'Daniel Mendes Araújo',
  'Matheus Rodrigues Pinto', 'Vinícius Nascimento', 'Leandro Moreira', 'Eduardo Teixeira',
  'Gustavo Cardoso', 'Paulo Ricardo Monteiro', 'Fábio Júnior Freitas', 'Diego Santana',
  'Juliana Cristina Alves', 'Fernanda Beatriz Moura', 'Camila Regina Duarte', 'Patricia Helena Castro',
  'Amanda Caroline Nunes', 'Mariana Lopes Vieira', 'Renato César Borges', 'Igor Tadeu Azevedo',
  'Sérgio Murilo Campos', 'Cláudio Roberto Farias', 'Márcio Vinicius Correia', 'Alexandro Pires',
  'Wellington Moraes', 'José Carlos Batista',
];

async function main() {
  console.log('🌱 Iniciando seed Crivellaro Ambiental...');

  // Limpa dados anteriores em ordem de dependência
  await prisma.auditLog.deleteMany();
  await prisma.pausaApontamento.deleteMany();
  await prisma.apontamento.deleteMany();
  await prisma.atividade.deleteMany();
  await prisma.colaborador.deleteMany();
  await prisma.maquina.deleteMany();
  await prisma.rua.deleteMany();

  const ruas = await Promise.all(
    RUAS_DATA.map((r) => prisma.rua.create({ data: r }))
  );

  const maquinas = await Promise.all(
    MAQUINAS_DATA.map((m) => prisma.maquina.create({ data: m }))
  );

  const atividades = await Promise.all(
    ATIVIDADES_DATA.map((a) => prisma.atividade.create({ data: a }))
  );

  const turnos = ['MANHA', 'TARDE', 'NOITE'];
  const cargos = ['Operador de Triagem', 'Operador de Prensa', 'Operador de Empilhadeira', 'Auxiliar Operacional'];

  const colaboradores = await Promise.all(
    COLABORADORES_NOMES.map((nome, idx) =>
      prisma.colaborador.create({
        data: {
          matricula: `CRV-${String(1001 + idx)}`,
          nome,
          cargo: cargos[idx % cargos.length],
          turno: turnos[idx % turnos.length],
        },
      })
    )
  );

  // Gera exatamente 249 apontamentos auditados nos últimos 14 dias
  const baseDate = new Date();
  baseDate.setHours(8, 0, 0, 0);

  const rawApontamentos: Array<{
    id: string;
    colaboradorId: string;
    ruaId: string;
    maquinaId: string | null;
    atividadeId: string;
    inicio: Date;
    fim: Date;
    almocoDeduzidoMin: number;
    quantidade: number;
    status: string;
  }> = [];

  for (let i = 0; i < 249; i++) {
    const colab = colaboradores[i % colaboradores.length];
    const rua = ruas[(i * 3) % ruas.length];
    const maq = i % 5 === 0 ? null : maquinas[i % maquinas.length];
    const atv = atividades[i % atividades.length];

    const dayOffset = Math.floor(i / 18); // ~18 apontamentos/dia
    const inicio = new Date(baseDate.getTime() - dayOffset * 86_400_000);
    // Cria sobreposição proposital a cada 7 registros para exercitar Sweep-Line
    const horaInicio = i % 7 === 0 ? 8 : 8 + (i % 6);
    inicio.setHours(horaInicio, (i % 4) * 15, 0, 0);

    const duracaoHoras = 2 + (i % 5); // 2h a 6h
    const fim = new Date(inicio.getTime() + duracaoHoras * 3_600_000);
    const almocoDeduzidoMin = duracaoHoras >= 5 ? 60 : 0;

    // Fator de produtividade variado para gerar Top 10 Mais/Menos Produtivos
    const fator = 0.65 + ((i * 17) % 70) / 100; // 0.65x a 1.35x da meta
    const horasLiquidas = Math.max(0.5, duracaoHoras - almocoDeduzidoMin / 60);
    const quantidade = Math.round(atv.metaPorHH * horasLiquidas * fator * 10) / 10;

    rawApontamentos.push({
      id: `seed-ap-${String(i + 1).padStart(3, '0')}`,
      colaboradorId: colab.id,
      ruaId: rua.id,
      maquinaId: maq ? maq.id : null,
      atividadeId: atv.id,
      inicio,
      fim,
      almocoDeduzidoMin,
      quantidade,
      status: 'CONCLUIDO',
    });
  }

  // Calcula Sweep-Line em lote
  const sweepResults = calcularSweepLineHH(
    rawApontamentos.map((a) => ({
      id: a.id,
      colaboradorId: a.colaboradorId,
      inicio: a.inicio,
      fim: a.fim,
      almocoDeduzidoMin: a.almocoDeduzidoMin,
    }))
  );

  for (const ap of rawApontamentos) {
    const metrics = sweepResults[ap.id];
    await prisma.apontamento.create({
      data: {
        ...ap,
        hhBruto: metrics.hhBruto,
        hhRateado: metrics.hhRateado,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      entidade: 'SISTEMA',
      entidadeId: 'SEED',
      acao: 'SEED_INICIAL',
      payload: JSON.stringify({
        ruas: ruas.length,
        colaboradores: colaboradores.length,
        maquinas: maquinas.length,
        atividades: atividades.length,
        apontamentos: rawApontamentos.length,
      }),
      autor: 'SEED_SCRIPT',
    },
  });

  console.log(
    `✅ Seed concluído: ${ruas.length} ruas, ${colaboradores.length} colaboradores, ${maquinas.length} máquinas, ${atividades.length} atividades, ${rawApontamentos.length} apontamentos.`
  );
}

main()
  .catch((e) => {
    console.error('❌ Erro no seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
