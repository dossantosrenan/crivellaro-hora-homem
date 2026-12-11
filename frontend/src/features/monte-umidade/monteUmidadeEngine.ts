/**
 * Cálculos das abas Monte e Umidade.
 *
 * Uma EXECUÇÃO = equipe + horário (início, fim, almoço) + vários processos (caçambas).
 * - Tempo líquido = fim − início − almoço
 * - Hora-homem (HH) = tempo líquido × número de pessoas da equipe
 * - kg/HH = peso de todos os processos ÷ HH
 * - Resumo por dia: quantas execuções, processos e caçambas, peso, horas e HH.
 */
import { minutosSemNoite } from '../../lib/jornada.ts';
export type TipoMonteUmidade = 'MONTE' | 'UMIDADE';
export type Condicao = 'MOLHADO' | 'SECO' | 'UMIDO';

export const CONDICOES: { id: Condicao; rotulo: string }[] = [
  { id: 'SECO', rotulo: 'Seco' },
  { id: 'UMIDO', rotulo: 'Úmido' },
  { id: 'MOLHADO', rotulo: 'Molhado' },
];
export const rotuloCondicao = (c?: string | null) => CONDICOES.find(x => x.id === c)?.rotulo ?? 'Seco';

export interface ProcessoMU {
  id?: string;
  cliente: string;
  numeroProcesso: string;
  cacamba: string;
  material: string;
  pesoKg: number;
  rua: string;
  condicao: Condicao;
  /** Horário do processo (caçamba). O banco guarda sempre; se for igual ao da execução, é o dela. */
  inicio?: string | null;
  /** null = processo ainda em andamento (a hora final só se sabe quando a prensa termina). */
  fim?: string | null;
}

const msOuNull = (v?: string | null) => (v ? new Date(v).getTime() : null);

/** Horário próprio do processo, ou null quando é o mesmo da execução. */
export function horarioProprio(p: Pick<ProcessoMU, 'inicio' | 'fim'>, e: { inicio: string; fim: string | null }): { inicio: string; fim: string | null } | null {
  if (!p.inicio) return null;
  if (msOuNull(p.inicio) === msOuNull(e.inicio) && msOuNull(p.fim) === msOuNull(e.fim)) return null;
  return { inicio: p.inicio, fim: p.fim ?? null };
}

/** Horário que vale para o processo (o próprio ou o da execução). */
export function horarioDoProcesso(p: Pick<ProcessoMU, 'inicio' | 'fim'>, e: { inicio: string; fim: string | null }): { inicio: string; fim: string | null } {
  return horarioProprio(p, e) ?? { inicio: e.inicio, fim: e.fim };
}

export interface ParadaMU { motivo: string; inicio: string; fim: string | null; }

/** Os 3 motivos da Parada em lote — os mesmos da rua. */
export const MOTIVOS_PARADA_LOTE = [
  { motivo: 'Almoço', rotulo: 'Parada para almoço' },
  { motivo: 'Fim de expediente', rotulo: 'Fim de expediente' },
  { motivo: 'Parada Técnica', rotulo: 'Parada técnica' },
] as const;

/** Parada aberta agora (equipe parada), se houver. */
export const paradaAberta = (e: Pick<ExecucaoMU, 'paradas'>) => (e.paradas ?? []).find(p => !p.fim) ?? null;

/** Minutos parados (paradas fechadas e a aberta até `ate`). */
export function minutosParados(e: Pick<ExecucaoMU, 'paradas'>, ate: number = Date.now()): number {
  return (e.paradas ?? []).reduce((t, p) => {
    const ini = new Date(p.inicio).getTime();
    const fim = p.fim ? new Date(p.fim).getTime() : ate;
    return Number.isFinite(ini) && fim > ini ? t + (fim - ini) / 60_000 : t;
  }, 0);
}

export interface ExecucaoMU {
  id: string;
  tipo: TipoMonteUmidade;
  inicio: string;
  fim: string | null;
  almocoMin: number;
  operadores: string[];
  galpao: string | null;
  observacao: string | null;
  /** Paradas da equipe (Parada em lote / Pausar Operação). fim null = parada agora. */
  paradas?: ParadaMU[];
  criadoPor: string;
  atualizadoPor: string | null;
  createdAt: string;
  updatedAt: string;
  processos: ProcessoMU[];
}

/** Minutos líquidos (fim − início − almoço − paradas). null enquanto não tem fim. */
export function minutosLiquidos(e: Pick<ExecucaoMU, 'inicio' | 'fim' | 'almocoMin'> & { paradas?: ParadaMU[] }): number | null {
  if (!e.fim) return null;
  const ini = new Date(e.inicio).getTime();
  const fim = new Date(e.fim).getTime();
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) return 0;
  // Trechos trabalhados = [início, fim] menos as paradas. Cada trecho que passou a
  // noite sem parada conta só até o fim da jornada do dia em que começou (trava).
  const paradas = (e.paradas ?? [])
    .map(p => [new Date(p.inicio).getTime(), p.fim ? new Date(p.fim).getTime() : fim] as [number, number])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((x, y) => x[0] - y[0]);
  const trechos: [number, number][] = [];
  let cursor = ini;
  for (const [a, b] of paradas) {
    if (b <= cursor) continue;
    if (a >= fim) break;
    if (a > cursor) trechos.push([cursor, Math.min(a, fim)]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < fim) trechos.push([cursor, fim]);
  return Math.max(0, minutosSemNoite(trechos) - (e.almocoMin || 0));
}

export const qtdPessoas = (e: Pick<ExecucaoMU, 'operadores'>) => (e.operadores ?? []).filter(n => n && n.trim()).length;

/** Hora-homem = horas líquidas × pessoas da equipe. */
export function horaHomem(e: ExecucaoMU): number | null {
  const min = minutosLiquidos(e);
  return min === null ? null : (min / 60) * qtdPessoas(e);
}

export const pesoExecucao = (e: Pick<ExecucaoMU, 'processos'>) => e.processos.reduce((s, p) => s + (p.pesoKg || 0), 0);

const chaveCacamba = (c: string) => c.replace(/\s+/g, '').replace(/^0+(?=\d)/, '').toUpperCase();

/** Caçambas diferentes (023 e 23 contam como a mesma). */
export function qtdCacambas(processos: Pick<ProcessoMU, 'cacamba'>[]): number {
  return new Set(processos.map(p => chaveCacamba(p.cacamba || '')).filter(Boolean)).size;
}

export function kgPorHH(e: ExecucaoMU): number | null {
  const hh = horaHomem(e);
  return hh && hh > 0 ? pesoExecucao(e) / hh : null;
}

/** "AAAA-MM-DD" do horário local. */
export function diaLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const mesLocal = (iso: string) => diaLocal(iso).slice(0, 7);

export interface Totais {
  execucoes: number;
  emAberto: number;
  processos: number;
  cacambas: number;
  pesoKg: number;
  minutos: number;
  hh: number;
  kgPorHH: number | null;
}

/** Totais de um conjunto de execuções (caçambas contadas sem repetir dentro de cada dia). */
export function totais(execucoes: ExecucaoMU[]): Totais {
  let processos = 0, pesoKg = 0, minutos = 0, hh = 0, pesoComHH = 0, emAberto = 0;
  const cacambasPorDia = new Map<string, ProcessoMU[]>();
  for (const e of execucoes) {
    processos += e.processos.length;
    const peso = pesoExecucao(e);
    pesoKg += peso;
    const dia = diaLocal(e.inicio);
    cacambasPorDia.set(dia, [...(cacambasPorDia.get(dia) ?? []), ...e.processos]);
    const min = minutosLiquidos(e);
    if (min === null) { emAberto += 1; continue; }
    minutos += min;
    const h = (min / 60) * qtdPessoas(e);
    if (h > 0) { hh += h; pesoComHH += peso; }
  }
  const cacambas = [...cacambasPorDia.values()].reduce((s, l) => s + qtdCacambas(l), 0);
  return { execucoes: execucoes.length, emAberto, processos, cacambas, pesoKg, minutos, hh, kgPorHH: hh > 0 ? pesoComHH / hh : null };
}

export interface LinhaDia extends Totais { dia: string; }

export function resumoPorDia(execucoes: ExecucaoMU[]): LinhaDia[] {
  const porDia = new Map<string, ExecucaoMU[]>();
  for (const e of execucoes) {
    const dia = diaLocal(e.inicio);
    porDia.set(dia, [...(porDia.get(dia) ?? []), e]);
  }
  return [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, l]) => ({ dia, ...totais(l) }));
}

export interface LinhaResumo { chave: string; qtd: number; pesoKg: number; pct: number; }

export function resumirPor(execucoes: ExecucaoMU[], campo: 'cliente' | 'material' | 'condicao'): LinhaResumo[] {
  const processos = execucoes.flatMap(e => e.processos);
  const total = processos.reduce((s, p) => s + p.pesoKg, 0);
  const mapa = new Map<string, { qtd: number; pesoKg: number }>();
  for (const p of processos) {
    const chave = campo === 'condicao' ? rotuloCondicao(p.condicao) : (p[campo] || '—').trim().toUpperCase();
    const atual = mapa.get(chave) ?? { qtd: 0, pesoKg: 0 };
    atual.qtd += 1;
    atual.pesoKg += p.pesoKg;
    mapa.set(chave, atual);
  }
  return [...mapa.entries()]
    .map(([chave, v]) => ({ chave, ...v, pct: total > 0 ? v.pesoKg / total : 0 }))
    .sort((a, b) => b.pesoKg - a.pesoKg);
}
