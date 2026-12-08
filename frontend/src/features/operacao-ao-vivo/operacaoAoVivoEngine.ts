/**
 * operacaoAoVivoEngine.ts — todos os números do painel "Operação ao Vivo".
 *
 * Fonte: o mesmo snapshot do banco central usado pela tela de processos
 * (GET /api/operations). Função pura: recebe dados + "agora" e devolve
 * os indicadores. Testes: node --test src/features/operacao-ao-vivo/
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';

import { normalizarRua, RUAS_PRODUCAO } from '../ruas/ruas.ts';

export const RUAS = RUAS_PRODUCAO;
export type Periodo = 'hoje' | '7d' | '30d';

const MIN = 60_000;
const ms = (iso?: string | null) => (iso ? new Date(iso).getTime() : NaN);

export function inicioDoPeriodo(periodo: Periodo, agoraMs: number): number {
  const d = new Date(agoraMs);
  d.setHours(0, 0, 0, 0);
  if (periodo === '7d') d.setDate(d.getDate() - 6);
  if (periodo === '30d') d.setDate(d.getDate() - 29);
  return d.getTime();
}

/** Minutos líquidos da sessão dentro da janela [de, ate] (almoço proporcional). */
export function minutosNaJanela(a: AlocacaoOperador, de: number, ate: number): number {
  const ini = ms(a.data_hora_inicio);
  const fim = a.data_hora_fim ? ms(a.data_hora_fim) : ate;
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) return 0;
  const total = (fim - ini) / MIN;
  const dentro = (Math.min(fim, ate) - Math.max(ini, de)) / MIN;
  if (dentro <= 0) return 0;
  const almoco = (a.desconto_almoco_min || 0) * (dentro / total);
  return Math.max(0, dentro - almoco);
}

export type EstadoRua = 'LIVRE' | 'EXECUTANDO' | 'PAUSADA';

export interface RuaAoVivo {
  rua: string;
  estado: EstadoRua;
  processo: ProcessoCacamba | null;
  pessoasAtivas: number;
  pessoasPausa: number;
  abertaHaMin: number;
  execucaoMin: number;
  hhProcessoMin: number;
  alertaHoraEsquecida: boolean;
}

export interface Fatia { nome: string; valor: number }

export interface OperacaoAoVivo {
  ruas: RuaAoVivo[];
  kpis: {
    ruasExecutando: number;
    ruasPausadas: number;
    ruasLivres: number;
    pessoasTrabalhando: number;
    pessoasPausa: number;
    hhPeriodoMin: number;
    kgPeriodo: number;
    kgPorHH: number;
    processosFinalizados: number;
    tempoMedioRuaMin: number;
    alertas: number;
  };
  pessoasPorRua: Fatia[];
  funcoesAgora: Fatia[];
  materialEmProcesso: Fatia[];
  hhPorRua: Fatia[];
  hhPorCliente: Fatia[];
  rankingColaboradores: { nome: string; kgPorHH: number; hh: number; kg: number }[];
}

const contarPor = <T,>(itens: T[], chave: (t: T) => string): Fatia[] => {
  const m = new Map<string, number>();
  for (const i of itens) m.set(chave(i), (m.get(chave(i)) ?? 0) + 1);
  return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
};

/** Mantém as `max-1` maiores fatias e junta o resto em "Outros". */
export function agruparOutros(fatias: Fatia[], max = 6): Fatia[] {
  if (fatias.length <= max) return fatias;
  const topo = fatias.slice(0, max - 1);
  const resto = fatias.slice(max - 1).reduce((t, f) => t + f.valor, 0);
  return [...topo, { nome: 'Outros', valor: resto }];
}

const pessoa = (nome: string) => nome.trim().toLowerCase();

export function calcularOperacaoAoVivo(
  processos: ProcessoCacamba[],
  alocacoes: AlocacaoOperador[],
  opcoes: { agoraMs?: number; periodo?: Periodo; galpao?: string | null } = {}
): OperacaoAoVivo {
  const agora = opcoes.agoraMs ?? Date.now();
  const de = inicioDoPeriodo(opcoes.periodo ?? 'hoje', agora);
  const noGalpao = (p: ProcessoCacamba) => !opcoes.galpao || (p.galpao ?? 'G2') === opcoes.galpao;
  const procs = processos.filter(noGalpao);
  const idsProc = new Set(procs.map(p => p.id));
  const alocs = alocacoes.filter(a => idsProc.has(a.processo_id));
  const ativos = procs.filter(p => p.status !== 'FINALIZADO');

  // ── Ruas agora ──
  const ruas: RuaAoVivo[] = RUAS.map(rua => {
    const p = ativos.find(x => normalizarRua(x.rua) === rua) ?? null;
    const doProc = p ? alocs.filter(a => a.processo_id === p.id) : [];
    const abertas = doProc.filter(a => a.status === 'ATIVO' && !a.data_hora_fim);
    const segmento = p?.status === 'EM_ANDAMENTO' && p.execucao_iniciada_em ? agora - ms(p.execucao_iniciada_em) : 0;
    return {
      rua,
      estado: !p ? 'LIVRE' : p.status === 'PAUSADO' ? 'PAUSADA' : 'EXECUTANDO',
      processo: p,
      pessoasAtivas: new Set(abertas.map(a => pessoa(a.operador_nome))).size,
      pessoasPausa: new Set(doProc.filter(a => a.status === 'PAUSADO').map(a => pessoa(a.operador_nome))).size,
      abertaHaMin: p ? Math.max(0, Math.round((agora - ms(p.criado_em)) / MIN)) : 0,
      execucaoMin: p ? Math.round(((p.tempo_execucao_ms ?? 0) + Math.max(0, segmento || 0)) / MIN) : 0,
      hhProcessoMin: Math.round(doProc.reduce((t, a) => t + minutosNaJanela(a, -Infinity, agora), 0)),
      alertaHoraEsquecida: abertas.some(a => agora - ms(a.data_hora_inicio) > 12 * 60 * MIN),
    };
  });

  const ativosAgora = alocs.filter(a => a.status === 'ATIVO' && !a.data_hora_fim && idsProc.has(a.processo_id));
  const emPausa = new Set(ruas.flatMap(r => (r.processo ? alocs.filter(a => a.processo_id === r.processo!.id && a.status === 'PAUSADO').map(a => pessoa(a.operador_nome)) : [])));
  const trabalhando = new Set(ativosAgora.map(a => pessoa(a.operador_nome)));

  // ── Período ──
  const hhPorProc = new Map<string, number>();
  for (const a of alocs) {
    const m = minutosNaJanela(a, de, agora);
    if (m > 0) hhPorProc.set(a.processo_id, (hhPorProc.get(a.processo_id) ?? 0) + m);
  }
  const hhPeriodoMin = [...hhPorProc.values()].reduce((t, v) => t + v, 0);
  const finalizados = procs.filter(p => p.status === 'FINALIZADO' && ms(p.finalizado_em) >= de);
  const kgPeriodo = finalizados.reduce((t, p) => t + (p.peso_kg || 0), 0);
  const hhFinalizadosMin = finalizados.reduce(
    (t, p) => t + alocs.filter(a => a.processo_id === p.id).reduce((s, a) => s + minutosNaJanela(a, -Infinity, agora), 0),
    0
  );

  const somarPor = (chave: (p: ProcessoCacamba) => string): Fatia[] => {
    const m = new Map<string, number>();
    for (const [id, min] of hhPorProc) {
      const p = procs.find(x => x.id === id);
      if (p) m.set(chave(p), (m.get(chave(p)) ?? 0) + min / 60);
    }
    return [...m].map(([nome, valor]) => ({ nome, valor: Math.round(valor * 10) / 10 })).sort((a, b) => b.valor - a.valor);
  };

  // Produtividade individual: kg de cada processo finalizado rateado pela HH de cada pessoa.
  const porPessoa = new Map<string, { nome: string; min: number; kg: number }>();
  for (const p of finalizados) {
    const sess = alocs.filter(a => a.processo_id === p.id);
    const minPorPessoa = new Map<string, { nome: string; min: number }>();
    for (const a of sess) {
      const k = pessoa(a.operador_nome);
      const atual = minPorPessoa.get(k) ?? { nome: a.operador_nome.trim(), min: 0 };
      atual.min += minutosNaJanela(a, -Infinity, agora);
      minPorPessoa.set(k, atual);
    }
    const total = [...minPorPessoa.values()].reduce((t, v) => t + v.min, 0);
    for (const [k, v] of minPorPessoa) {
      const acc = porPessoa.get(k) ?? { nome: v.nome, min: 0, kg: 0 };
      acc.min += v.min;
      acc.kg += total > 0 ? ((p.peso_kg || 0) * v.min) / total : 0;
      porPessoa.set(k, acc);
    }
  }
  const rankingColaboradores = [...porPessoa.values()]
    .filter(v => v.min >= 1)
    .map(v => ({
      nome: v.nome,
      hh: Math.round((v.min / 60) * 10) / 10,
      kg: Math.round(v.kg),
      kgPorHH: Math.round((v.kg / (v.min / 60)) * 10) / 10,
    }))
    .sort((a, b) => b.kgPorHH - a.kgPorHH);

  return {
    ruas,
    kpis: {
      ruasExecutando: ruas.filter(r => r.estado === 'EXECUTANDO').length,
      ruasPausadas: ruas.filter(r => r.estado === 'PAUSADA').length,
      ruasLivres: ruas.filter(r => r.estado === 'LIVRE').length,
      pessoasTrabalhando: trabalhando.size,
      pessoasPausa: [...emPausa].filter(n => !trabalhando.has(n)).length,
      hhPeriodoMin: Math.round(hhPeriodoMin),
      kgPeriodo: Math.round(kgPeriodo),
      kgPorHH: hhFinalizadosMin > 0 ? Math.round((kgPeriodo / (hhFinalizadosMin / 60)) * 10) / 10 : 0,
      processosFinalizados: finalizados.length,
      tempoMedioRuaMin: finalizados.length
        ? Math.round(finalizados.reduce((t, p) => t + (ms(p.finalizado_em) - ms(p.criado_em)) / MIN, 0) / finalizados.length)
        : 0,
      alertas: ruas.filter(r => r.alertaHoraEsquecida).length,
    },
    pessoasPorRua: ruas
      .filter(r => r.pessoasAtivas > 0)
      .map(r => ({ nome: r.rua, valor: r.pessoasAtivas }))
      .sort((a, b) => b.valor - a.valor),
    funcoesAgora: contarPor([...new Map(ativosAgora.map(a => [pessoa(a.operador_nome), a])).values()], a => funcaoDoNome(a.operador_nome)),
    materialEmProcesso: contarPor(ativos, p => p.material || 'Sem material'),
    hhPorRua: somarPor(p => p.rua),
    hhPorCliente: somarPor(p => p.cliente_id || 'Sem cliente'),
    rankingColaboradores,
  };
}
