/**
 * historicoRuasEngine.ts — histórico de ruas finalizadas a partir do banco central.
 * Mesmo cálculo de HH do "Finalizar Rua" (fechamentoRuaEngine), aplicado a
 * cada processo FINALIZADO. Puro e testável.
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';
import { calcularPreviaFechamento, formatarMinutos, type ColaboradorFechamento } from '../finalizar-rua/fechamentoRuaEngine.ts';

export interface FiltrosHistorico {
  galpao?: string;          // '' = todos
  de?: string;              // 'AAAA-MM-DD' (inclusive)
  ate?: string;             // 'AAAA-MM-DD' (inclusive)
  busca?: string;           // nº processo, caçamba, cliente, rua ou colaborador
}

export interface ItemHistorico {
  processo: ProcessoCacamba;
  colaboradores: ColaboradorFechamento[];
  totalMinutosHH: number;
  duracaoMin: number;
  kgPorHH: number;
}

const dia = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function montarHistorico(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], f: FiltrosHistorico = {}) {
  const termo = (f.busca ?? '').trim().toLowerCase();
  const itens: ItemHistorico[] = processos
    .filter(p => p.status === 'FINALIZADO' && p.finalizado_em)
    .filter(p => !f.galpao || (p.galpao ?? 'G2') === f.galpao)
    .filter(p => !f.de || dia(p.finalizado_em!) >= f.de)
    .filter(p => !f.ate || dia(p.finalizado_em!) <= f.ate)
    .map(p => {
      const fimMs = new Date(p.finalizado_em!).getTime();
      const previa = calcularPreviaFechamento(p, alocacoes, p.peso_kg, fimMs);
      return {
        processo: p,
        colaboradores: previa.colaboradores,
        totalMinutosHH: previa.totalMinutosHH,
        duracaoMin: Math.max(0, Math.round((fimMs - new Date(p.criado_em).getTime()) / 60000)),
        kgPorHH: previa.kgPorHH,
      };
    })
    .filter(i => {
      if (!termo) return true;
      const p = i.processo;
      return [p.numero_processo, p.cacamba, p.cliente_id, p.rua, p.material, ...i.colaboradores.map(c => c.nome)]
        .some(v => String(v ?? '').toLowerCase().includes(termo));
    })
    .sort((a, b) => new Date(b.processo.finalizado_em!).getTime() - new Date(a.processo.finalizado_em!).getTime());

  const totalKg = itens.reduce((t, i) => t + (i.processo.peso_kg || 0), 0);
  const totalMin = itens.reduce((t, i) => t + i.totalMinutosHH, 0);
  return {
    itens,
    resumo: {
      ruas: itens.length,
      totalKg,
      totalMinutosHH: totalMin,
      kgPorHH: totalMin > 0 ? Math.round((totalKg / (totalMin / 60)) * 10) / 10 : 0,
      duracaoMediaMin: itens.length ? Math.round(itens.reduce((t, i) => t + i.duracaoMin, 0) / itens.length) : 0,
    },
  };
}

/** CSV (separador ; e BOM) — abre direto no Excel em português. Uma linha por colaborador. */
export function historicoParaCSV(itens: ItemHistorico[]): string {
  const n = (v: number) => String(v).replace('.', ',');
  const data = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : '');
  const cab = ['Finalizado em', 'Galpão', 'Rua', 'Processo', 'Caçamba', 'Cliente', 'Material', 'Condição', 'Peso (kg)',
    'Tempo de rua', 'Colaborador', 'Função', 'Horas líquidas', 'HH (decimal)', 'Produção atribuída (kg)'];
  const linhas = itens.flatMap(i => {
    const p = i.processo;
    const base = [data(p.finalizado_em), p.galpao ?? 'G2', p.rua, p.numero_processo, p.cacamba, p.cliente_id, p.material,
      p.molhado ? 'Molhado' : 'Seco', n(p.peso_kg), formatarMinutos(i.duracaoMin)];
    if (i.colaboradores.length === 0) return [[...base, '(sem colaboradores)', '', '0h 00m', '0', '0']];
    return i.colaboradores.map(c => [...base, c.nome, funcaoDoNome(c.nome), formatarMinutos(c.minutosLiquidos),
      n(Math.round((c.minutosLiquidos / 60) * 100) / 100), n(c.producaoKg)]);
  });
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return '﻿' + [cab, ...linhas].map(l => l.map(v => esc(String(v))).join(';')).join('\n');
}
