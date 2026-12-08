/**
 * equipeProcesso.ts — quem trabalhou num processo, com início, fim e horas.
 * Agrupa as entradas/saídas por pessoa, calcula o subtotal de cada uma e o total.
 * Puro e testável.
 */
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';

export interface SessaoEquipe {
  id: string;
  colaborador: string;
  inicio: string;
  fim: string | null;
  almocoMin: number;
  status?: string;
  motivo?: string | null;
}

export interface PessoaEquipe {
  chave: string;
  nome: string;
  funcao: string;
  sessoes: (SessaoEquipe & { minutos: number })[];
  minutos: number;
  primeiraEntrada: string;
  ultimaSaida: string | null; // null = ainda trabalhando
}

const MIN = 60_000;
const t = (iso: string) => new Date(iso).getTime();

/** Minutos líquidos de uma entrada/saída (almoço descontado). Aberta conta até `agoraMs`. */
export function minutosDaSessao(s: SessaoEquipe, agoraMs: number): number {
  const ini = t(s.inicio);
  const fim = s.fim ? t(s.fim) : agoraMs;
  if (!Number.isFinite(ini) || !(fim > ini)) return 0;
  return Math.max(0, Math.round((fim - ini) / MIN - (s.almocoMin || 0)));
}

export function resumirEquipe(sessoes: SessaoEquipe[], agoraMs: number = Date.now()) {
  const grupos = new Map<string, PessoaEquipe>();
  for (const s of [...sessoes].sort((a, b) => t(a.inicio) - t(b.inicio))) {
    const chave = s.colaborador.trim().toLowerCase();
    const minutos = minutosDaSessao(s, agoraMs);
    const g = grupos.get(chave) ?? {
      chave,
      nome: s.colaborador.replace(/\s*\([^)]*\)\s*$/, '').trim(),
      funcao: funcaoDoNome(s.colaborador),
      sessoes: [],
      minutos: 0,
      primeiraEntrada: s.inicio,
      ultimaSaida: s.fim,
    };
    g.sessoes.push({ ...s, minutos });
    g.minutos += minutos;
    if (!s.fim) g.ultimaSaida = null;
    else if (g.ultimaSaida !== null && (!g.ultimaSaida || t(s.fim) > t(g.ultimaSaida))) g.ultimaSaida = s.fim;
    grupos.set(chave, g);
  }
  const pessoas = [...grupos.values()].sort((a, b) => t(a.primeiraEntrada) - t(b.primeiraEntrada));
  return {
    pessoas,
    totalMinutos: pessoas.reduce((s, p) => s + p.minutos, 0),
    totalEntradas: sessoes.length,
  };
}

export const formatarHM = (min: number) =>
  `${Math.floor(Math.max(0, min) / 60)}h ${String(Math.round(Math.max(0, min) % 60)).padStart(2, '0')}m`;
