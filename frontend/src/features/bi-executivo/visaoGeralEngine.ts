/**
 * visaoGeralEngine.ts — números da "Visão geral" do BI Executivo (Rua e Manual).
 *
 * Usa exatamente os mesmos processos da lista (montarHistorico), então indicadores,
 * gráficos e lista sempre batem. Puro e testável.
 *
 * Pareto: ordena do maior para o menor e marca como GARGALO os itens que, somados,
 * chegam a 80% do total (os "poucos que pesam muito").
 */
import type { ItemHistorico } from '../historico-ruas/historicoRuasEngine.ts';
import { diaDoProcesso } from '../historico-ruas/historicoRuasEngine.ts';

export interface Fatia { nome: string; valor: number }

export interface ItemPareto {
  nome: string;
  valor: number;
  /** % do total (0–100, 1 casa). */
  pct: number;
  /** % acumulado até este item (0–100, 1 casa). */
  acumulado: number;
  /** Faz parte dos itens que somam os primeiros 80%. */
  gargalo: boolean;
  /** Linha "Outros" (junta o resto quando há itens demais). */
  outros?: boolean;
}

export interface Pareto { itens: ItemPareto[]; total: number; gargalos: number; categorias: number }

export const CORTE_PARETO = 80;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Pareto de uma lista de fatias. Mais de `max` itens: o resto vira "Outros" no fim. */
export function pareto(fatias: Fatia[], max = 12, corte = CORTE_PARETO): Pareto {
  const ord = fatias.filter(f => f.valor > 0).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = ord.reduce((t, f) => t + f.valor, 0);
  if (!total) return { itens: [], total: 0, gargalos: 0, categorias: 0 };
  let acc = 0;
  const todos: ItemPareto[] = ord.map(f => {
    const antes = (acc / total) * 100;
    acc += f.valor;
    return { nome: f.nome, valor: f.valor, pct: r1((f.valor / total) * 100), acumulado: r1((acc / total) * 100), gargalo: antes < corte };
  });
  const gargalos = todos.filter(i => i.gargalo).length;
  if (todos.length <= max) return { itens: todos, total, gargalos, categorias: todos.length };
  const topo = todos.slice(0, max - 1);
  const resto = todos.slice(max - 1);
  const valor = resto.reduce((t, i) => t + i.valor, 0);
  topo.push({ nome: `Outros (${resto.length})`, valor, pct: r1((valor / total) * 100), acumulado: 100, gargalo: false, outros: true });
  return { itens: topo, total, gargalos, categorias: todos.length };
}

export type DimensaoHH = 'cliente' | 'material' | 'rua' | 'colaborador' | 'processo' | 'funcao';

export interface VisaoGeral {
  /** Minutos de HH por dimensão (para o Pareto). */
  hh: Record<DimensaoHH, Fatia[]>;
  /** Kg (só processos finalizados) por cliente e por material. */
  kgCliente: Fatia[];
  kgMaterial: Fatia[];
  /** Um item por dia (dia do processo = dia em que terminou; aberto = hoje). */
  porDia: { dia: string; minutos: number; kg: number; processos: number }[];
  /** Minutos de HH somados (todos os processos da lista, inclusive abertos). */
  totalMinutos: number;
  abertos: number;
}

const nomeBase = (nome: string) => nome.replace(/\s*\([^)]*\)\s*$/, '').trim();
const somar = (m: Map<string, number>, k: string, v: number) => { if (v > 0) m.set(k, (m.get(k) ?? 0) + v); };
const fatias = (m: Map<string, number>): Fatia[] => [...m].map(([nome, valor]) => ({ nome, valor }))
  .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));

export function visaoGeral(itens: ItemHistorico[], agoraMs = Date.now()): VisaoGeral {
  const dims: Record<DimensaoHH, Map<string, number>> = {
    cliente: new Map(), material: new Map(), rua: new Map(), colaborador: new Map(), processo: new Map(), funcao: new Map(),
  };
  const kgCli = new Map<string, number>(), kgMat = new Map<string, number>();
  const dias = new Map<string, { minutos: number; kg: number; processos: number }>();
  let totalMinutos = 0, abertos = 0;

  for (const i of itens) {
    const p = i.processo;
    const fechado = p.status === 'FINALIZADO' && !!p.finalizado_em;
    if (!fechado) abertos++;
    const min = i.totalMinutosHH;
    totalMinutos += min;
    somar(dims.cliente, p.cliente_id || 'Sem cliente', min);
    somar(dims.material, p.material || 'Sem material', min);
    somar(dims.rua, p.rua || 'Sem rua', min);
    somar(dims.processo, String(p.numero_processo ?? '—'), min);
    for (const c of i.colaboradores) {
      somar(dims.colaborador, nomeBase(c.nome), c.minutosLiquidos);
      somar(dims.funcao, String(c.funcao || 'Sem função'), c.minutosLiquidos);
    }
    const kg = fechado ? p.peso_kg || 0 : 0;
    somar(kgCli, p.cliente_id || 'Sem cliente', kg);
    somar(kgMat, p.material || 'Sem material', kg);
    const d = diaDoProcesso(p, agoraMs);
    const acc = dias.get(d) ?? { minutos: 0, kg: 0, processos: 0 };
    acc.minutos += min; acc.kg += kg; acc.processos += 1;
    dias.set(d, acc);
  }

  return {
    hh: {
      cliente: fatias(dims.cliente), material: fatias(dims.material), rua: fatias(dims.rua),
      colaborador: fatias(dims.colaborador), processo: fatias(dims.processo), funcao: fatias(dims.funcao),
    },
    kgCliente: fatias(kgCli),
    kgMaterial: fatias(kgMat),
    porDia: [...dias].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, v]) => ({ dia, ...v })),
    totalMinutos,
    abertos,
  };
}
