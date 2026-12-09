/**
 * hhColaboradorEngine.ts — hora-homem detalhada por colaborador.
 *
 * Para cada pessoa, no período escolhido:
 *  - horas líquidas (almoço descontado), dias trabalhados, ruas e processos
 *  - horas por dia, por rua e por função
 *  - tempo parado entre sessões, por motivo da pausa
 *  - produção atribuída (kg do processo finalizado, rateado pela HH de cada um)
 *  - cada sessão: data, rua, processo, cliente, início, fim, almoço, horas, motivo
 *
 * Fonte: GET /api/operations. Puro e testável.
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';

const MIN = 60_000;
const ms = (iso?: string | null) => (iso ? new Date(iso).getTime() : NaN);

/** "João (Empilhadeirista)" → "João". */
export const nomeBase = (nome: string) => nome.replace(/\s*\([^)]*\)\s*$/, '').trim();
const chave = (nome: string) => nomeBase(nome).toLowerCase();

export const diaLocal = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Divide [ini, fim] pelos dias locais, devolvendo minutos de cada dia (almoço proporcional). */
function minutosPorDia(ini: number, fim: number, almoco: number, de: number, ate: number): Map<string, number> {
  const out = new Map<string, number>();
  const total = (fim - ini) / MIN;
  if (total <= 0) return out;
  let cursor = Math.max(ini, de);
  const limite = Math.min(fim, ate);
  while (cursor < limite) {
    const meiaNoite = new Date(cursor);
    meiaNoite.setHours(24, 0, 0, 0);
    const corte = Math.min(meiaNoite.getTime(), limite);
    const bruto = (corte - cursor) / MIN;
    out.set(diaLocal(cursor), (out.get(diaLocal(cursor)) ?? 0) + Math.max(0, bruto - almoco * (bruto / total)));
    cursor = corte;
  }
  return out;
}

export interface SessaoDetalhe {
  id: string;
  dia: string;
  rua: string;
  galpao: string;
  processo: string;
  cliente: string;
  funcao: string;
  inicio: string;
  fim: string | null;
  almocoMin: number;
  minutos: number;
  status: string;
  motivo: string;
}

export interface ColaboradorHH {
  chave: string;
  nome: string;
  funcoes: string[];
  minutos: number;
  dias: number;
  ruas: string[];
  processos: number;
  sessoes: SessaoDetalhe[];
  porDia: { dia: string; minutos: number }[];
  porRua: { rua: string; minutos: number }[];
  pausas: { motivo: string; minutos: number; vezes: number }[];
  minutosParado: number;
  kgAtribuido: number;
  kgPorHH: number;
  trabalhandoAgora: string | null; // rua onde está agora
  primeiraEntrada: string | null;
  ultimaSaida: string | null;
}

export interface FiltrosHH {
  de: string;   // AAAA-MM-DD
  ate: string;  // AAAA-MM-DD
  galpao?: string;
  busca?: string;
  agoraMs?: number;
}

const inicioDia = (d: string) => new Date(`${d}T00:00:00`).getTime();
const fimDia = (d: string) => new Date(`${d}T00:00:00`).getTime() + 24 * 60 * MIN;

export function relatorioHHColaboradores(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], f: FiltrosHH) {
  const agora = f.agoraMs ?? Date.now();
  const de = inicioDia(f.de);
  const ate = Math.min(fimDia(f.ate), agora);
  const procPorId = new Map(processos.map(p => [p.id, p]));
  const noGalpao = (p?: ProcessoCacamba) => !!p && (!f.galpao || (p.galpao ?? 'G2') === f.galpao);

  // Minutos de cada pessoa em cada processo (processo inteiro) — para ratear kg.
  const minPessoaProc = new Map<string, Map<string, number>>();
  const minTotalProc = new Map<string, number>();
  for (const a of alocacoes) {
    const ini = ms(a.data_hora_inicio);
    const fim = a.data_hora_fim ? ms(a.data_hora_fim) : agora;
    if (!(fim > ini)) continue;
    const m = Math.max(0, (fim - ini) / MIN - (a.desconto_almoco_min || 0));
    const porPessoa = minPessoaProc.get(a.processo_id) ?? new Map<string, number>();
    porPessoa.set(chave(a.operador_nome), (porPessoa.get(chave(a.operador_nome)) ?? 0) + m);
    minPessoaProc.set(a.processo_id, porPessoa);
    minTotalProc.set(a.processo_id, (minTotalProc.get(a.processo_id) ?? 0) + m);
  }

  type Acumulador = ColaboradorHH & {
    _dias: Map<string, number>;
    _ruas: Map<string, number>;
    _procs: Set<string>;
    _pausas: Map<string, { minutos: number; vezes: number }>;
    _funcoes: Set<string>;
  };
  const pessoas = new Map<string, Acumulador>();

  const ordenadas = [...alocacoes].sort((x, y) => ms(x.data_hora_inicio) - ms(y.data_hora_inicio));
  for (const a of ordenadas) {
    const p = procPorId.get(a.processo_id);
    if (!noGalpao(p)) continue;
    const ini = ms(a.data_hora_inicio);
    const fim = a.data_hora_fim ? ms(a.data_hora_fim) : agora;
    if (!Number.isFinite(ini) || !(fim > ini) || fim <= de || ini >= ate) continue;

    const k = chave(a.operador_nome);
    const pessoa: Acumulador = pessoas.get(k) ?? {
      chave: k, nome: nomeBase(a.operador_nome), funcoes: [], minutos: 0, dias: 0, ruas: [], processos: 0, sessoes: [],
      porDia: [], porRua: [], pausas: [], minutosParado: 0, kgAtribuido: 0, kgPorHH: 0, trabalhandoAgora: null,
      primeiraEntrada: null, ultimaSaida: null,
      _dias: new Map(), _ruas: new Map(), _procs: new Set(), _pausas: new Map(), _funcoes: new Set(),
    };
    const porDia = minutosPorDia(ini, fim, a.desconto_almoco_min || 0, de, ate);
    const minutos = [...porDia.values()].reduce((t, v) => t + v, 0);
    for (const [d, v] of porDia) pessoa._dias.set(d, (pessoa._dias.get(d) ?? 0) + v);
    pessoa._ruas.set(p!.rua, (pessoa._ruas.get(p!.rua) ?? 0) + minutos);
    pessoa._procs.add(p!.id);
    const funcao = funcaoDoNome(a.operador_nome);
    pessoa._funcoes.add(funcao);
    pessoa.minutos += minutos;
    if (!a.data_hora_fim && a.status === 'ATIVO') pessoa.trabalhandoAgora = p!.rua;
    if (!pessoa.primeiraEntrada || ini < ms(pessoa.primeiraEntrada)) pessoa.primeiraEntrada = a.data_hora_inicio;
    if (a.data_hora_fim && (!pessoa.ultimaSaida || fim > ms(pessoa.ultimaSaida))) pessoa.ultimaSaida = a.data_hora_fim;

    pessoa.sessoes.push({
      id: a.id, dia: diaLocal(ini), rua: p!.rua, galpao: p!.galpao ?? 'G2', processo: p!.numero_processo,
      cliente: p!.cliente_id, funcao, inicio: a.data_hora_inicio, fim: a.data_hora_fim, almocoMin: a.desconto_almoco_min || 0,
      minutos: Math.round(minutos), status: a.status, motivo: a.motivo_parada ?? '',
    });

    // Tempo parado: do fim de uma pausa até a pessoa voltar no mesmo processo.
    if (a.status === 'PAUSADO' && a.data_hora_fim) {
      const proxima = ordenadas.find(b =>
        b.processo_id === a.processo_id && chave(b.operador_nome) === k && ms(b.data_hora_inicio) >= fim && b.id !== a.id);
      const ateQuando = proxima ? ms(proxima.data_hora_inicio) : p!.status === 'FINALIZADO' ? ms(p!.finalizado_em) : agora;
      const parado = Math.max(0, (Math.min(ateQuando, ate) - Math.max(fim, de)) / MIN);
      if (parado > 0) {
        const motivo = a.motivo_parada || 'Sem motivo';
        const atual = pessoa._pausas.get(motivo) ?? { minutos: 0, vezes: 0 };
        pessoa._pausas.set(motivo, { minutos: atual.minutos + parado, vezes: atual.vezes + 1 });
        pessoa.minutosParado += parado;
      }
    }
    pessoas.set(k, pessoa);
  }

  const colaboradores: ColaboradorHH[] = [...pessoas.values()].map(pe => {
    let kg = 0;
    let minFinalizados = 0;
    for (const id of pe._procs) {
      const p = procPorId.get(id)!;
      const fimP = ms(p.finalizado_em);
      if (p.status !== 'FINALIZADO' || !(fimP >= de && fimP <= ate)) continue;
      const meu = minPessoaProc.get(id)?.get(pe.chave) ?? 0;
      const total = minTotalProc.get(id) ?? 0;
      if (total > 0) { kg += ((p.peso_kg || 0) * meu) / total; minFinalizados += meu; }
    }
    const { _dias, _ruas, _procs, _pausas, _funcoes, ...resto } = pe;
    return {
      ...resto,
      minutos: Math.round(pe.minutos),
      minutosParado: Math.round(pe.minutosParado),
      funcoes: [..._funcoes],
      dias: [..._dias.values()].filter(v => v >= 1).length,
      ruas: [..._ruas.keys()].sort(),
      processos: _procs.size,
      porDia: [..._dias].map(([dia, m]) => ({ dia, minutos: Math.round(m) })).sort((a, b) => a.dia.localeCompare(b.dia)),
      porRua: [..._ruas].map(([rua, m]) => ({ rua, minutos: Math.round(m) })).sort((a, b) => b.minutos - a.minutos),
      pausas: [..._pausas].map(([motivo, v]) => ({ motivo, minutos: Math.round(v.minutos), vezes: v.vezes })).sort((a, b) => b.minutos - a.minutos),
      kgAtribuido: Math.round(kg),
      kgPorHH: minFinalizados > 0 ? Math.round((kg / (minFinalizados / 60)) * 10) / 10 : 0,
      sessoes: pe.sessoes.sort((x, y) => ms(y.inicio) - ms(x.inicio)),
    };
  });

  const termo = (f.busca ?? '').trim().toLowerCase();
  const filtrados = colaboradores
    .filter(c => !termo || c.nome.toLowerCase().includes(termo) || c.funcoes.some(fn => fn.toLowerCase().includes(termo))
      // Também acha a pessoa pelo processo, cliente ou rua em que trabalhou.
      || c.sessoes.some(x => [x.processo, x.cliente, x.rua].some(v => String(v ?? '').toLowerCase().includes(termo))))
    .sort((a, b) => b.minutos - a.minutos);

  const totalMin = filtrados.reduce((t, c) => t + c.minutos, 0);
  return {
    colaboradores: filtrados,
    resumo: {
      pessoas: filtrados.length,
      totalMinutos: totalMin,
      mediaMinutosPorPessoa: filtrados.length ? Math.round(totalMin / filtrados.length) : 0,
      trabalhandoAgora: filtrados.filter(c => c.trabalhandoAgora).length,
      minutosParado: filtrados.reduce((t, c) => t + c.minutosParado, 0),
    },
  };
}

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const dec = (m: number) => String(Math.round((m / 60) * 100) / 100).replace('.', ',');
const esc = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (linhas: unknown[][]) => '﻿' + linhas.map(l => l.map(esc).join(';')).join('\n');

/** Resumo: uma linha por colaborador. */
export function resumoParaCSV(c: ColaboradorHH[]): string {
  return csv([
    ['Colaborador', 'Funções', 'Horas líquidas', 'HH (decimal)', 'Dias', 'Ruas', 'Processos', 'Tempo parado', 'Kg atribuído', 'Kg/HH', 'Primeira entrada', 'Última saída'],
    ...c.map(x => [x.nome, x.funcoes.join(', '), hm(x.minutos), dec(x.minutos), x.dias, x.ruas.join(', '), x.processos,
      hm(x.minutosParado), x.kgAtribuido, String(x.kgPorHH).replace('.', ','),
      x.primeiraEntrada ? new Date(x.primeiraEntrada).toLocaleString('pt-BR') : '',
      x.ultimaSaida ? new Date(x.ultimaSaida).toLocaleString('pt-BR') : '']),
  ]);
}

/** Detalhe: uma linha por sessão (cada entrada/saída de cada pessoa). */
export function sessoesParaCSV(c: ColaboradorHH[]): string {
  return csv([
    ['Colaborador', 'Função', 'Data', 'Galpão', 'Rua', 'Processo', 'Cliente', 'Início', 'Fim', 'Almoço (min)', 'Horas líquidas', 'HH (decimal)', 'Situação', 'Motivo da parada'],
    ...c.flatMap(x => x.sessoes.map(s => [x.nome, s.funcao, s.dia.split('-').reverse().join('/'), s.galpao, s.rua, s.processo, s.cliente,
      new Date(s.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      s.fim ? new Date(s.fim).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'em andamento',
      s.almocoMin, hm(s.minutos), dec(s.minutos),
      s.status === 'ATIVO' ? 'Trabalhando' : s.status === 'PAUSADO' ? 'Pausado' : 'Encerrado', s.motivo])),
  ]);
}
