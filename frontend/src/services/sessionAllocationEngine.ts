import { fimEfetivo } from '../lib/jornada.ts';
export const CLIENTES_OFICIAIS: string[] = [
  'AMAZON GRU5',
  'AMAZON GRU8',
  'CARTON BOX',
  'CRI GEO BIOGAS S.A.',
  'CRIVELLARO MATRIZ',
  'JDE COM CAFES',
  'KARCHER',
  'MAGNUM ICC BRASIL SUPPLY LTDA',
  'MANUTENCAO',
  'MYRALIS AGUAI',
  'MYRALIS VALINHOS',
  'PERFETTI CAJAMAR',
  'PERFETTI DISTRITO',
  'PERFETTI MORUNGABA',
  'PROCOSA PRODUTOS DE',
  'QUIMICA AMPARO LTDA',
  'SOFTYS MATRIZ',
  'TRADING CARE INDUSTR',
  'UNILEVER BR. AGUAI',
  'UNILEVER INDAIATUBA',
  'UNILEVER LOUVEIRA',
  'UNILEVER VALINHOS PC',
  'UNILEVER VINHEDO',
  'VJ SER EMBALAGENS IN',
  'ZOETIS CD VIRACOPOS',
  'ZOETIS INDUSTRIA DE',
  'ZOETIS PAULINIA BIOT',
];

export const MATERIAIS_DESTAQUE = ['MISTA', 'PLÁSTICO', 'PAPELÃO'] as const;

// Lista única de ruas (2.09 a 2.12 com posições /01 e /02) — ver features/ruas/ruas.ts
export { RUAS_PRODUCAO } from '../features/ruas/ruas';

export const MOTIVOS_PARADA = [
  'Realocado para urgência',
  'Almoço',
  'Falta de material',
  'Manutenção',
  'Parada Técnica',
  'Pausa operacional',
  'Fim de expediente',
] as const;

export type ProcessoStatus = 'EM_ANDAMENTO' | 'PAUSADO' | 'FINALIZADO';
export type AlocacaoStatus = 'ATIVO' | 'PAUSADO' | 'TRANSFERIDO' | 'FINALIZADO';

export interface ProcessoCacamba {
  id: string;
  numero_processo: string;
  cliente_id: string;
  cacamba: string;
  material: string;
  peso_kg: number;
  rua: string;
  molhado: boolean;
  status: ProcessoStatus;
  criado_em: string;
  finalizado_em: string | null;
  tempo_execucao_ms?: number;
  execucao_iniciada_em?: string | null;
  pausado_em?: string | null;
  /** Galpão do processo (G1–G4). Processos antigos não têm. */
  galpao?: string | null;
  /** Quando o Master reabriu o processo (vem do banco; cópia "finalizada" mais antiga é descartada). */
  reaberto_em?: string | null;
  /** Versão do banco que este aparelho conhece (protege contra dois aparelhos gravando o mesmo item). */
  versao?: string | null;
}

export interface AlocacaoOperador {
  id: string;
  processo_id: string;
  rua: string;
  operador_nome: string;
  data_hora_inicio: string;
  data_hora_fim: string | null;
  desconto_almoco_min: number;
  status: AlocacaoStatus;
  motivo_parada?: string;
  /** Versão do banco que este aparelho conhece. */
  versao?: string | null;
}

export interface CollaboratorClosingSummary {
  operador_nome: string;
  sessoes: number;
  primeiro_inicio: string;
  ultimo_fim: string | null;
  motivos_parada: string[];
  minutos_liquidos: number;
  horas_formatadas: string;
  percentual_tempo: number;
  kg_atribuido: number;
}

export interface ProcessClosingReport {
  processo: ProcessoCacamba;
  duracao_total_min: number;
  duracao_formatada: string;
  total_hh_min: number;
  total_hh_formatado: string;
  total_colaboradores: number;
  colaboradores: CollaboratorClosingSummary[];
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function calcSessionNetMinutes(aloc: AlocacaoOperador, nowIso?: string): number {
  const start = new Date(aloc.data_hora_inicio).getTime();
  const end = fimEfetivo(start, new Date(aloc.data_hora_fim ?? nowIso ?? new Date().toISOString()).getTime());
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  const grossMin = (end - start) / 60000;
  return Math.max(0, grossMin - (aloc.desconto_almoco_min || 0));
}

export function calcProcessActiveMinutes(processo: ProcessoCacamba, nowIso?: string): number {
  const accumulatedMs = Math.max(0, processo.tempo_execucao_ms ?? 0);
  if (processo.status !== 'EM_ANDAMENTO') return Math.round(accumulatedMs / 60000);

  const start = new Date(processo.execucao_iniciada_em ?? processo.criado_em).getTime();
  const end = new Date(nowIso ?? new Date().toISOString()).getTime();
  const currentSegmentMs = Number.isFinite(start) && Number.isFinite(end) && end > start
    ? end - start
    : 0;
  return Math.round((accumulatedMs + currentSegmentMs) / 60000);
}

export function getCollaboratorRole(name: string): string {
  if (/\bempilhadeirista\b/i.test(name)) return 'Empilhadeirista';
  if (/\btratorista\b/i.test(name)) return 'Tratorista';
  return 'Operador';
}

export function generateProcessClosingReport(
  processo: ProcessoCacamba,
  alocacoes: AlocacaoOperador[]
): ProcessClosingReport {
  const procAlocs = alocacoes.filter(a => a.processo_id === processo.id);
  const nowIso = processo.finalizado_em ?? new Date().toISOString();

  const startMs = new Date(processo.criado_em).getTime();
  const endMs = new Date(nowIso).getTime();
  const duracao_total_min = Math.max(0, Math.round((endMs - startMs) / 60000));

  const byColab = new Map<string, AlocacaoOperador[]>();
  for (const a of procAlocs) {
    const key = a.operador_nome.trim();
    if (!byColab.has(key)) byColab.set(key, []);
    byColab.get(key)!.push(a);
  }

  let total_hh_min = 0;
  const rawSummaries: Omit<CollaboratorClosingSummary, 'percentual_tempo' | 'kg_atribuido'>[] = [];

  for (const [operador_nome, list] of byColab.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime()
    );
    const minutos_liquidos = sorted.reduce(
      (acc, item) => acc + calcSessionNetMinutes(item, nowIso),
      0
    );
    total_hh_min += minutos_liquidos;
    const motivos = Array.from(
      new Set(sorted.map(s => s.motivo_parada).filter((m): m is string => Boolean(m)))
    );

    rawSummaries.push({
      operador_nome,
      sessoes: sorted.length,
      primeiro_inicio: sorted[0].data_hora_inicio,
      ultimo_fim: sorted[sorted.length - 1].data_hora_fim,
      motivos_parada: motivos,
      minutos_liquidos,
      horas_formatadas: formatMinutesToHHMM(minutos_liquidos),
    });
  }

  const colaboradores: CollaboratorClosingSummary[] = rawSummaries
    .map(item => {
      const share = total_hh_min > 0 ? item.minutos_liquidos / total_hh_min : 0;
      return {
        ...item,
        percentual_tempo: Number((share * 100).toFixed(1)),
        kg_atribuido: Number(((processo.peso_kg || 0) * share).toFixed(1)),
      };
    })
    .sort((a, b) => b.minutos_liquidos - a.minutos_liquidos);

  return {
    processo,
    duracao_total_min,
    duracao_formatada: formatMinutesToHHMM(duracao_total_min),
    total_hh_min,
    total_hh_formatado: formatMinutesToHHMM(total_hh_min),
    total_colaboradores: colaboradores.length,
    colaboradores,
  };
}
