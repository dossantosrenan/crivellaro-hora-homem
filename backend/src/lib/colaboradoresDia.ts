/**
 * colaboradoresDia.ts — aba "Colaboradores": onde está cada pessoa hoje e quantas horas fez.
 *
 * Junta todos os "trechos" do dia de cada colaborador:
 *  - entradas/saídas nas ruas e no Manual (SessaoOperador; galpão = do processo);
 *  - execuções de Monte/Umidade (equipe inteira; galpão = da execução);
 *  - presença no galpão sem processo (PresencaGalpao), aberta pela transferência entre galpões.
 *
 * Regras:
 *  - A mesma pessoa é reconhecida mesmo com grafia/função diferente (chaveColaborador).
 *  - Um trecho termina, no máximo, quando começa o trecho seguinte da mesma pessoa — assim a hora
 *    nunca conta duas vezes (ex.: transferido para o G3 e depois colocado numa rua do G3).
 *  - Presença esquecida aberta de outro dia fecha no fim da jornada daquele dia.
 *  - Horas = tempo dentro do dia (até agora) menos almoço/paradas lançados.
 */
import { chaveColaborador } from './colaborador.js';

/** Jornada da empresa: 06:25 às 16:13 com 1 h de almoço (8h48 de trabalho). */
export const JORNADA = { inicio: '06:25', fim: '16:13', almocoMin: 60 } as const;
export const JORNADA_MIN = (16 * 60 + 13) - (6 * 60 + 25) - JORNADA.almocoMin;

/** Brasil (Brasília) não tem horário de verão desde 2019. */
const FUSO = '-03:00';

export type TipoTrecho = 'RUA' | 'MANUAL' | 'MONTE' | 'UMIDADE' | 'GALPAO';

export interface Trecho {
  nome: string;
  galpao: string | null;
  inicio: Date;
  fim: Date | null;
  /** Almoço / paradas já fechadas, em minutos. */
  descontoMin: number;
  tipo: TipoTrecho;
  /** Texto curto: "Rua 2.05 • nº 4512", "Monte", "No galpão (sem processo)". */
  onde: string;
  /** Status da sessão na rua (ATIVO, PAUSADO, TRANSFERIDO, FINALIZADO) ou 'PARADA' (Monte/Umidade parado agora). */
  status?: string;
  motivo?: string | null;
  presencaId?: string;
}

export interface PessoaDia {
  chave: string;
  nome: string;
  galpao: string;
  situacao: 'TRABALHANDO' | 'PARADO';
  onde: string;
  tipo: TipoTrecho;
  motivo: string | null;
  desde: string;
  minutos: number;
  porGalpao: Record<string, number>;
  /** Presença aberta (sem processo) — permite Parar/Voltar na aba. */
  presencaId: string | null;
  trechos: { galpao: string; onde: string; inicio: string; fim: string | null; minutos: number }[];
}

export const SEM_GALPAO = 'Sem galpão';

/** "2026-12-11" no horário de Brasília. */
export function hojeBrasilia(agora: Date = new Date()): string {
  return new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}

export function limitesDoDia(data: string) {
  const inicio = new Date(`${data}T00:00:00${FUSO}`);
  return { inicio, fim: new Date(inicio.getTime() + 24 * 3600_000) };
}

export function fimDaJornada(dia: Date): Date {
  return new Date(`${hojeBrasilia(dia)}T${JORNADA.fim}:00${FUSO}`);
}

/** Tira a função do rótulo: "Paulo (Empilhadeirista)" → "Paulo". */
export const nomeSemFuncao = (nome: string) =>
  nome.replace(/\s*\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)\s*$/i, '').replace(/\s+/g, ' ').trim();

const min = (ms: number) => Math.max(0, Math.round(ms / 60_000));

export function resumirDia(trechos: Trecho[], data: string, agora: Date): PessoaDia[] {
  const dia = limitesDoDia(data);
  const corte = Math.min(dia.fim.getTime(), agora.getTime());
  const porPessoa = new Map<string, Trecho[]>();
  for (const t of trechos) {
    const k = chaveColaborador(t.nome);
    if (!k) continue;
    const l = porPessoa.get(k) ?? [];
    l.push(t);
    porPessoa.set(k, l);
  }

  const pessoas: PessoaDia[] = [];
  for (const [chave, lista] of porPessoa) {
    lista.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    const saida: PessoaDia['trechos'] = [];
    const porGalpao: Record<string, number> = {};
    let total = 0;
    let ultimoAberto = false;
    let ultimo: Trecho | null = null;
    let fimUltimo: number | null = null;

    lista.forEach((t, i) => {
      const proximo = lista[i + 1];
      let fim = t.fim ? t.fim.getTime() : null;
      // Presença esquecida aberta de outro dia: fecha no fim da jornada daquele dia.
      if (fim === null && t.tipo === 'GALPAO' && t.inicio.getTime() < dia.inicio.getTime()) fim = fimDaJornada(t.inicio).getTime();
      const cortadoPeloProximo = proximo && (fim === null || fim > proximo.inicio.getTime());
      if (cortadoPeloProximo) fim = proximo.inicio.getTime();
      const ini = Math.max(t.inicio.getTime(), dia.inicio.getTime());
      const ate = Math.min(fim ?? corte, corte);
      if (t.inicio.getTime() >= dia.fim.getTime() || (fim ?? corte) <= dia.inicio.getTime()) return; // fora do dia
      const bruto = min(ate - ini);
      // Almoço/paradas só descontam no dia em que o trecho começou.
      const desconto = t.inicio.getTime() >= dia.inicio.getTime() ? t.descontoMin : 0;
      const liquido = Math.max(0, bruto - desconto);
      const g = t.galpao || SEM_GALPAO;
      porGalpao[g] = (porGalpao[g] ?? 0) + liquido;
      total += liquido;
      saida.push({ galpao: g, onde: t.onde, inicio: new Date(ini).toISOString(), fim: fim === null ? null : new Date(fim).toISOString(), minutos: liquido });
      ultimo = t;
      fimUltimo = fim;
      ultimoAberto = fim === null;
    });

    if (!ultimo || saida.length === 0) continue;
    const u = ultimo as Trecho;
    const trabalhando = ultimoAberto && u.status !== 'PARADA';
    pessoas.push({
      chave,
      nome: nomeSemFuncao(u.nome),
      galpao: u.galpao || SEM_GALPAO,
      situacao: trabalhando ? 'TRABALHANDO' : 'PARADO',
      onde: u.onde,
      tipo: u.tipo,
      motivo: trabalhando ? null : (u.motivo ?? null),
      desde: (trabalhando || fimUltimo === null ? u.inicio : new Date(fimUltimo)).toISOString(),
      minutos: total,
      porGalpao,
      presencaId: u.tipo === 'GALPAO' && u.presencaId ? u.presencaId : null,
      trechos: saida,
    });
  }
  return pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
