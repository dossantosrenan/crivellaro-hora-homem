/**
 * biAvancadoEngine.ts — BI com filtros cruzados sobre a operação real (processos + sessões).
 *
 * Separa três coisas, como as grandes empresas fazem:
 *  - Ocupação     → estar trabalhando (tempo trabalhando ÷ tempo trabalhando + parado)
 *  - Produtividade → gerar resultado (kg/HH e eficiência contra a meta ou contra a média da equipe)
 *  - Proatividade → disciplina e antecipação (paradas com motivo, horas esquecidas, gargalos evitáveis)
 *
 * Fonte: GET /api/operations. Puro e testável (node --test).
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';
import { normalizarRua } from '../ruas/ruas.ts';

const MIN = 60_000;
const ms = (iso?: string | null) => (iso ? new Date(iso).getTime() : NaN);
export const SEM_GALPAO = 'Sem galpão';
/** Sessão aberta há mais que isso é tratada como "hora esquecida" (ninguém fechou). */
export const LIMITE_HORA_ESQUECIDA_MIN = 12 * 60;
/** Pessoas com menos HH que isso no período não entram no ranking de kg/HH (evita distorção). */
export const HH_MINIMO_RANKING_MIN = 60;

export const nomeBase = (nome: string) => nome.replace(/\s*\([^)]*\)\s*$/, '').trim();
const chave = (nome: string) => nomeBase(nome).toLowerCase();
const galpaoDe = (p: ProcessoCacamba) => (p.galpao && /^G[1-4]$/i.test(p.galpao) ? p.galpao.toUpperCase() : SEM_GALPAO);

export type Turno = 'MANHA' | 'TARDE' | 'NOITE';
export const TURNOS: { id: Turno; rotulo: string }[] = [
  { id: 'MANHA', rotulo: 'Manhã (05h–12h)' },
  { id: 'TARDE', rotulo: 'Tarde (12h–18h)' },
  { id: 'NOITE', rotulo: 'Noite (18h–05h)' },
];
export function turnoDe(t: number): Turno {
  const h = new Date(t).getHours();
  if (h >= 5 && h < 12) return 'MANHA';
  if (h >= 12 && h < 18) return 'TARDE';
  return 'NOITE';
}

/** Máquinas: cada máquina corresponde à função de quem a opera. */
export const MAQUINAS: { id: string; rotulo: string; funcao: string }[] = [
  { id: 'PRENSA', rotulo: 'Prensa', funcao: 'Operador de Prensa' },
];

export type Faixa = 'ALTA' | 'MEDIA' | 'BAIXA';
export const FAIXAS: { id: Faixa; rotulo: string }[] = [
  { id: 'ALTA', rotulo: 'Alta (≥ 100%)' },
  { id: 'MEDIA', rotulo: 'Média (75% – 99%)' },
  { id: 'BAIXA', rotulo: 'Gargalo (< 75%)' },
];
export const faixaDe = (eficiencia: number): Faixa => (eficiencia >= 100 ? 'ALTA' : eficiencia >= 75 ? 'MEDIA' : 'BAIXA');

/** Motivos de parada que dependem de outra área (gargalo) — o alvo da proatividade. */
const MOTIVO_GARGALO = /aguardando|falta de material|prensa cheia|falta de energia|manuten/i;

export interface FiltrosBI {
  de: string;            // AAAA-MM-DD
  ate: string;           // AAAA-MM-DD
  galpao?: string;       // G1..G4 ou SEM_GALPAO
  rua?: string;          // 2.01..2.12
  maquina?: string;      // PRENSA
  funcao?: string;
  colaborador?: string;  // nome ou parte do nome (sem função)
  cliente?: string;
  material?: string;
  processo?: string;     // nº do processo (ou parte dele)
  cacamba?: string;      // nº da caçamba (ou parte dele)
  turno?: Turno | '';
  status?: 'EM_ANDAMENTO' | 'FINALIZADO' | '';
  faixa?: Faixa | '';
  metaKgHH?: number;     // meta de kg por hora-homem (0 = sem meta → compara com a média da equipe)
  agoraMs?: number;
}

export interface Fatia { nome: string; valor: number }

export interface ColaboradorBI {
  nome: string;
  funcoes: string[];
  minutos: number;
  minutosParado: number;
  ocupacao: number;      // %
  kg: number;
  kgPorHH: number;
  minutosComProducao: number; // HH em processos finalizados no período (base do kg/HH)
  eficiencia: number;    // % (meta, ou média da equipe se não houver meta)
  faixa: Faixa | null;   // null = sem produção finalizada no período
  processos: number;
  ruas: string[];
  paradas: number;
  paradasSemMotivo: number;
  horasEsquecidas: number;
}

export interface RelatorioBI {
  kpis: {
    minutos: number;
    kg: number;
    kgPorHH: number;
    eficiencia: number;
    baseEficiencia: 'META' | 'MEDIA';
    processos: number;
    processosFinalizados: number;
    pessoas: number;
    trabalhandoAgora: number;
    minutosParado: number;
    ocupacao: number;
    paradas: number;
    pctParadasComMotivo: number;
    pctParadoGargalo: number;
    horasEsquecidas: number;
  };
  pizza: { hhPorGalpao: Fatia[]; hhPorFuncao: Fatia[]; hhPorTurno: Fatia[]; paradoPorMotivo: Fatia[]; kgPorMaterial: Fatia[] };
  ranking: { hhColaborador: Fatia[]; kgHHColaborador: Fatia[]; hhRua: Fatia[]; kgHHRua: Fatia[]; kgCliente: Fatia[]; paradoColaborador: Fatia[]; hhCliente: Fatia[]; hhProcesso: Fatia[]; hhCacamba: Fatia[] };
  porDia: { dia: string; horas: number; kg: number }[];
  /** Kg por cliente + material (maior → menor), com % do total — gráfico de barras + linha. */
  kgClienteMaterial: { cliente: string; material: string; kg: number; pct: number }[];
  colaboradores: ColaboradorBI[];
  opcoes: { colaboradores: string[]; clientes: string[]; materiais: string[]; processos: string[]; cacambas: string[] };
}

const inicioDia = (d: string) => new Date(`${d}T00:00:00`).getTime();
const fimDia = (d: string) => new Date(`${d}T00:00:00`).getTime() + 24 * 60 * MIN;
const diaLocal = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const somar = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
/** Mapa → lista do maior para o menor (só valores > 0). */
const desc = (m: Map<string, number>, arred = (v: number) => Math.round(v)): Fatia[] =>
  [...m].map(([nome, valor]) => ({ nome, valor: arred(valor) })).filter(f => f.valor > 0).sort((a, b) => b.valor - a.valor);

/** Minutos líquidos de [ini, fim] dentro de [de, ate], por dia (almoço proporcional). */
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
    somar(out, diaLocal(cursor), Math.max(0, bruto - almoco * (bruto / total)));
    cursor = corte;
  }
  return out;
}

export function relatorioBI(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], f: FiltrosBI): RelatorioBI {
  const agora = f.agoraMs ?? Date.now();
  const de = inicioDia(f.de);
  const ate = Math.min(fimDia(f.ate), agora);
  const procPorId = new Map(processos.map(p => [p.id, p]));
  const funcaoMaquina = MAQUINAS.find(m => m.id === f.maquina)?.funcao;
  const colabFiltro = (f.colaborador ?? '').trim().toLowerCase();
  const procFiltro = (f.processo ?? '').trim().replace(/^#/, '').toLowerCase();
  const cacFiltro = (f.cacamba ?? '').trim().toLowerCase();

  // Opções dos filtros (sempre com tudo o que existe, para o filtro não "sumir").
  const opColab = new Set<string>();
  const opCliente = new Set<string>();
  const opMaterial = new Set<string>();
  const opProcesso = new Set<string>();
  const opCacamba = new Set<string>();
  for (const p of processos) {
    if (p.cliente_id) opCliente.add(p.cliente_id); if (p.material) opMaterial.add(p.material);
    if (p.numero_processo) opProcesso.add(String(p.numero_processo)); if (p.cacamba) opCacamba.add(String(p.cacamba));
  }
  for (const a of alocacoes) opColab.add(nomeBase(a.operador_nome));

  const processoPassa = (p: ProcessoCacamba) =>
    (!f.galpao || galpaoDe(p) === f.galpao) &&
    (!f.rua || normalizarRua(p.rua) === normalizarRua(f.rua)) &&
    (!f.cliente || p.cliente_id === f.cliente) &&
    (!f.material || p.material === f.material) &&
    (!procFiltro || String(p.numero_processo ?? '').toLowerCase().includes(procFiltro)) &&
    (!cacFiltro || String(p.cacamba ?? '').toLowerCase().includes(cacFiltro)) &&
    (!f.status || (f.status === 'FINALIZADO' ? p.status === 'FINALIZADO' : p.status !== 'FINALIZADO'));

  const finalizadoNoPeriodo = (p: ProcessoCacamba) => {
    const t = ms(p.finalizado_em);
    return p.status === 'FINALIZADO' && t >= de && t <= ate;
  };

  // Minutos líquidos de cada sessão no processo inteiro → rateio do kg.
  const minTotalProc = new Map<string, number>();
  const minSessao = new Map<string, number>();
  for (const a of alocacoes) {
    const ini = ms(a.data_hora_inicio);
    const fim = a.data_hora_fim ? ms(a.data_hora_fim) : agora;
    const m = fim > ini ? Math.max(0, (fim - ini) / MIN - (a.desconto_almoco_min || 0)) : 0;
    minSessao.set(a.id, m);
    somar(minTotalProc, a.processo_id, m);
  }

  type Acc = { nome: string; funcoes: Set<string>; minutos: number; parado: number; kg: number; minFinal: number;
    procs: Set<string>; ruas: Set<string>; paradas: number; semMotivo: number; esquecidas: number };
  const pessoas = new Map<string, Acc>();
  const hhGalpao = new Map<string, number>(), hhFuncao = new Map<string, number>(), hhTurno = new Map<string, number>();
  const paradoMotivo = new Map<string, number>(), kgMaterial = new Map<string, number>();
  const hhRua = new Map<string, number>(), kgRua = new Map<string, number>(), minFinalRua = new Map<string, number>();
  const kgCliente = new Map<string, number>(), hhCliente = new Map<string, number>(), hhProcesso = new Map<string, number>(), hhCacamba = new Map<string, number>();
  const kgCliMat = new Map<string, { cliente: string; material: string; kg: number }>();
  const diaHoras = new Map<string, number>(), diaKg = new Map<string, number>();
  const procsVistos = new Set<string>(), procsFinal = new Set<string>();
  let totMin = 0, totKg = 0, totMinFinal = 0, totParado = 0, totParadoGargalo = 0, paradas = 0, comMotivo = 0, esquecidas = 0;
  const agoraTrabalhando = new Set<string>();

  const ordenadas = [...alocacoes].sort((x, y) => ms(x.data_hora_inicio) - ms(y.data_hora_inicio));
  for (const a of ordenadas) {
    const p = procPorId.get(a.processo_id);
    if (!p || !processoPassa(p)) continue;
    const funcao = funcaoDoNome(a.operador_nome);
    const nome = nomeBase(a.operador_nome);
    const ini = ms(a.data_hora_inicio);
    const fim = a.data_hora_fim ? ms(a.data_hora_fim) : agora;
    if (!Number.isFinite(ini) || !(fim > ini)) continue;
    if (f.funcao && funcao !== f.funcao) continue;
    if (funcaoMaquina && funcao !== funcaoMaquina) continue;
    if (colabFiltro && !nome.toLowerCase().includes(colabFiltro)) continue;
    const turno = turnoDe(ini);
    if (f.turno && turno !== f.turno) continue;

    const k = chave(a.operador_nome);
    const pe: Acc = pessoas.get(k) ?? { nome, funcoes: new Set(), minutos: 0, parado: 0, kg: 0, minFinal: 0,
      procs: new Set(), ruas: new Set(), paradas: 0, semMotivo: 0, esquecidas: 0 };
    let tocouPeriodo = false;

    // Horas trabalhadas dentro do período.
    if (fim > de && ini < ate) {
      const porDia = minutosPorDia(ini, fim, a.desconto_almoco_min || 0, de, ate);
      const m = [...porDia.values()].reduce((t, v) => t + v, 0);
      if (m > 0) {
        tocouPeriodo = true;
        for (const [d, v] of porDia) somar(diaHoras, d, v);
        pe.minutos += m; totMin += m;
        somar(hhGalpao, galpaoDe(p), m); somar(hhFuncao, funcao, m); somar(hhTurno, turno, m); somar(hhRua, p.rua, m);
        somar(hhCliente, p.cliente_id || 'Sem cliente', m); somar(hhProcesso, `#${p.numero_processo}`, m);
        somar(hhCacamba, `Caçamba ${p.cacamba || '—'}`, m);
        pe.funcoes.add(funcao); pe.procs.add(p.id); pe.ruas.add(p.rua); procsVistos.add(p.id);
        if (!a.data_hora_fim && a.status === 'ATIVO') agoraTrabalhando.add(k);
        if (!a.data_hora_fim && (agora - ini) / MIN > LIMITE_HORA_ESQUECIDA_MIN) { pe.esquecidas++; esquecidas++; }
      }
    }

    // Produção: kg do processo finalizado no período, rateado pela HH de cada sessão.
    if (finalizadoNoPeriodo(p)) {
      const total = minTotalProc.get(p.id) ?? 0;
      const meu = minSessao.get(a.id) ?? 0;
      if (total > 0 && meu > 0) {
        const kg = ((p.peso_kg || 0) * meu) / total;
        tocouPeriodo = true;
        pe.kg += kg; pe.minFinal += meu; pe.procs.add(p.id); pe.ruas.add(p.rua); pe.funcoes.add(funcao);
        totKg += kg; totMinFinal += meu;
        somar(kgMaterial, p.material || 'Sem material', kg); somar(kgRua, p.rua, kg); somar(minFinalRua, p.rua, meu);
        somar(kgCliente, p.cliente_id || 'Sem cliente', kg);
        const cm = `${p.cliente_id || 'Sem cliente'}|${p.material || 'Sem material'}`;
        const atualCM = kgCliMat.get(cm) ?? { cliente: p.cliente_id || 'Sem cliente', material: p.material || 'Sem material', kg: 0 };
        atualCM.kg += kg; kgCliMat.set(cm, atualCM);
        somar(diaKg, diaLocal(ms(p.finalizado_em)), kg);
        procsVistos.add(p.id); procsFinal.add(p.id);
      }
    }

    // Paradas: do fim de uma pausa até a pessoa voltar ao mesmo processo.
    if (a.status === 'PAUSADO' && a.data_hora_fim) {
      const proxima = ordenadas.find(b => b.processo_id === a.processo_id && chave(b.operador_nome) === k
        && ms(b.data_hora_inicio) >= fim && b.id !== a.id);
      const volta = proxima ? ms(proxima.data_hora_inicio) : p.status === 'FINALIZADO' ? ms(p.finalizado_em) : agora;
      const parado = Math.max(0, (Math.min(volta, ate) - Math.max(fim, de)) / MIN);
      if (parado > 0) {
        tocouPeriodo = true;
        const motivo = (a.motivo_parada ?? '').trim();
        pe.parado += parado; pe.paradas++; totParado += parado; paradas++;
        if (motivo) comMotivo++; else pe.semMotivo++;
        if (MOTIVO_GARGALO.test(motivo)) totParadoGargalo += parado;
        somar(paradoMotivo, motivo || 'Sem motivo informado', parado);
      }
    }
    if (tocouPeriodo) pessoas.set(k, pe);
  }

  const kgHHEquipe = totMinFinal > 0 ? totKg / (totMinFinal / 60) : 0;
  const meta = f.metaKgHH && f.metaKgHH > 0 ? f.metaKgHH : 0;
  const base = meta || kgHHEquipe;
  const efic = (kgHH: number) => (base > 0 ? Math.round((kgHH / base) * 100) : 0);

  let colaboradores: ColaboradorBI[] = [...pessoas.values()].map(pe => {
    const kgHH = pe.minFinal > 0 ? pe.kg / (pe.minFinal / 60) : 0;
    const temProducao = pe.minFinal > 0;
    return {
      nome: pe.nome,
      funcoes: [...pe.funcoes],
      minutos: Math.round(pe.minutos),
      minutosParado: Math.round(pe.parado),
      ocupacao: pe.minutos + pe.parado > 0 ? Math.round((pe.minutos / (pe.minutos + pe.parado)) * 100) : 0,
      kg: Math.round(pe.kg),
      kgPorHH: r1(kgHH),
      minutosComProducao: Math.round(pe.minFinal),
      eficiencia: temProducao ? efic(kgHH) : 0,
      faixa: temProducao ? faixaDe(efic(kgHH)) : null,
      processos: pe.procs.size,
      ruas: [...pe.ruas].sort(),
      paradas: pe.paradas,
      paradasSemMotivo: pe.semMotivo,
      horasEsquecidas: pe.esquecidas,
    };
  });
  if (f.faixa) colaboradores = colaboradores.filter(c => c.faixa === f.faixa);
  colaboradores.sort((a, b) => b.minutos - a.minutos);

  const kgHHRua = new Map<string, number>();
  for (const [rua, kg] of kgRua) { const m = minFinalRua.get(rua) ?? 0; if (m > 0) kgHHRua.set(rua, kg / (m / 60)); }
  const horas = (v: number) => r1(v / 60);
  const rotTurno = new Map(TURNOS.map(t => [t.id, t.rotulo]));
  const dias = [...new Set([...diaHoras.keys(), ...diaKg.keys()])].sort();

  return {
    kpis: {
      minutos: Math.round(totMin),
      kg: Math.round(totKg),
      kgPorHH: r1(kgHHEquipe),
      eficiencia: meta ? Math.round((kgHHEquipe / meta) * 100) : totMinFinal > 0 ? 100 : 0,
      baseEficiencia: meta ? 'META' : 'MEDIA',
      processos: procsVistos.size,
      processosFinalizados: procsFinal.size,
      pessoas: pessoas.size,
      trabalhandoAgora: agoraTrabalhando.size,
      minutosParado: Math.round(totParado),
      ocupacao: totMin + totParado > 0 ? Math.round((totMin / (totMin + totParado)) * 100) : 0,
      paradas,
      pctParadasComMotivo: paradas ? Math.round((comMotivo / paradas) * 100) : 100,
      pctParadoGargalo: totParado > 0 ? Math.round((totParadoGargalo / totParado) * 100) : 0,
      horasEsquecidas: esquecidas,
    },
    pizza: {
      hhPorGalpao: desc(hhGalpao, horas),
      hhPorFuncao: desc(hhFuncao, horas),
      hhPorTurno: desc(new Map([...hhTurno].map(([t, v]) => [rotTurno.get(t as Turno) ?? t, v])), horas),
      paradoPorMotivo: desc(paradoMotivo, horas),
      kgPorMaterial: desc(kgMaterial),
    },
    ranking: {
      hhColaborador: colaboradores.map(c => ({ nome: c.nome, valor: horas(c.minutos) })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor),
      kgHHColaborador: colaboradores.filter(c => c.faixa && c.minutosComProducao >= HH_MINIMO_RANKING_MIN)
        .map(c => ({ nome: c.nome, valor: c.kgPorHH })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor),
      hhRua: desc(hhRua, horas),
      kgHHRua: desc(kgHHRua, r1),
      kgCliente: desc(kgCliente),
      hhCliente: desc(hhCliente, horas),
      hhProcesso: desc(hhProcesso, horas),
      hhCacamba: desc(hhCacamba, horas),
      paradoColaborador: colaboradores.map(c => ({ nome: c.nome, valor: horas(c.minutosParado) })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor),
    },
    kgClienteMaterial: [...kgCliMat.values()].filter(x => x.kg > 0).sort((a, b) => b.kg - a.kg)
      .map(x => ({ ...x, kg: Math.round(x.kg), pct: totKg > 0 ? Math.round((x.kg / totKg) * 1000) / 10 : 0 })),
    porDia: dias.map(d => ({ dia: d, horas: horas(diaHoras.get(d) ?? 0), kg: Math.round(diaKg.get(d) ?? 0) })),
    colaboradores,
    opcoes: {
      colaboradores: [...opColab].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      clientes: [...opCliente].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      materiais: [...opMaterial].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      processos: [...opProcesso].sort((a, b) => b.localeCompare(a, 'pt-BR', { numeric: true })),
      cacambas: [...opCacamba].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })),
    },
  };
}

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const esc = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const rotuloFaixa = (f: Faixa | null) => (f === 'ALTA' ? 'Alta' : f === 'MEDIA' ? 'Média' : f === 'BAIXA' ? 'Gargalo' : 'Sem produção');

/** Tabela de colaboradores do BI em CSV (abre no Excel). */
export function colaboradoresBIParaCSV(c: ColaboradorBI[]): string {
  const linhas = [
    ['Colaborador', 'Funções', 'Horas trabalhadas', 'Tempo parado', 'Ocupação %', 'Kg', 'Kg/HH', 'Eficiência %', 'Faixa', 'Processos', 'Ruas', 'Paradas', 'Paradas sem motivo', 'Horas esquecidas'],
    ...c.map(x => [x.nome, x.funcoes.join(', '), hm(x.minutos), hm(x.minutosParado), x.ocupacao, x.kg, String(x.kgPorHH).replace('.', ','),
      x.faixa ? x.eficiencia : '', rotuloFaixa(x.faixa), x.processos, x.ruas.join(', '), x.paradas, x.paradasSemMotivo, x.horasEsquecidas]),
  ];
  return '﻿' + linhas.map(l => l.map(esc).join(';')).join('\n');
}
