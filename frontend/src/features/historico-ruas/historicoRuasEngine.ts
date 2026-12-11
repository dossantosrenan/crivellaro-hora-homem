/**
 * historicoRuasEngine.ts — histórico de ruas finalizadas a partir do banco central.
 * Mesmo cálculo de HH do "Finalizar Rua" (fechamentoRuaEngine), aplicado a
 * cada processo FINALIZADO. Puro e testável.
 */
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { funcaoDoNome } from '../funcoes/funcoesOperacionais.ts';
import { calcularPreviaFechamento, formatarMinutos, inicioRealProcesso, type ColaboradorFechamento } from '../finalizar-rua/fechamentoRuaEngine.ts';

export interface FiltrosHistorico {
  galpao?: string;          // '' = todos
  de?: string;              // 'AAAA-MM-DD' (inclusive)
  ate?: string;             // 'AAAA-MM-DD' (inclusive)
  busca?: string;           // nº processo, caçamba, cliente, rua ou colaborador
  /** FINALIZADO (padrão) | ABERTO (em andamento ou pausado) | TODOS. */
  situacao?: 'FINALIZADO' | 'ABERTO' | 'TODOS';
  /** "Agora" para medir processos ainda abertos (padrão: Date.now()). */
  agoraMs?: number;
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

/**
 * Dia a que o processo pertence (abas de data do BI):
 *  - finalizado → dia em que terminou (mesmo que tenha começado antes);
 *  - ainda aberto (em execução ou pausado) → hoje, porque está na rua agora.
 */
export function diaDoProcesso(p: ProcessoCacamba, agoraMs = Date.now()): string {
  return dia(p.status === 'FINALIZADO' && p.finalizado_em ? p.finalizado_em : new Date(agoraMs).toISOString());
}

/**
 * Começou num dia e terminou (ou segue) em outro? Devolve o dia em que começou.
 * Usa o início REAL (1ª entrada) quando o Start ficou pendurado de outro dia.
 */
export function comecouAntes(p: ProcessoCacamba, agoraMs = Date.now(), alocacoes: AlocacaoOperador[] = []): string | null {
  const inicio = dia(new Date(inicioRealProcesso(p, alocacoes)).toISOString());
  return inicio < diaDoProcesso(p, agoraMs) ? inicio : null;
}

export function montarHistorico(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], f: FiltrosHistorico = {}) {
  const termo = (f.busca ?? '').trim().toLowerCase();
  const situacao = f.situacao ?? 'FINALIZADO';
  const agora = f.agoraMs ?? Date.now();
  const finalizado = (p: ProcessoCacamba) => p.status === 'FINALIZADO' && !!p.finalizado_em;
  // Data de referência: fim do processo; se ainda está aberto, hoje (está na rua agora).
  const referencia = (p: ProcessoCacamba) => (finalizado(p) ? p.finalizado_em! : new Date(agora).toISOString());
  const itens: ItemHistorico[] = processos
    .filter(p => (situacao === 'TODOS' ? true : situacao === 'FINALIZADO' ? finalizado(p) : !finalizado(p) && p.status !== 'FINALIZADO'))
    .filter(p => !f.galpao || (p.galpao ?? 'G2') === f.galpao)
    .filter(p => !f.de || dia(referencia(p)) >= f.de)
    .filter(p => !f.ate || dia(referencia(p)) <= f.ate)
    .map(p => {
      const fimMs = finalizado(p) ? new Date(p.finalizado_em!).getTime() : agora;
      const previa = calcularPreviaFechamento(p, alocacoes, p.peso_kg, fimMs);
      return {
        processo: p,
        colaboradores: previa.colaboradores,
        totalMinutosHH: previa.totalMinutosHH,
        // Tempo de rua = tempo com alguém da equipe trabalhando (não conta a noite nem paradas).
        duracaoMin: previa.tempoRuaMin,
        kgPorHH: previa.kgPorHH,
      };
    })
    .filter(i => {
      if (!termo) return true;
      const p = i.processo;
      return [p.numero_processo, p.cacamba, p.cliente_id, p.rua, p.material, ...i.colaboradores.map(c => c.nome)]
        .some(v => String(v ?? '').toLowerCase().includes(termo));
    })
    .sort((a, b) => new Date(referencia(b.processo)).getTime() - new Date(referencia(a.processo)).getTime());

  // Os números do resumo contam só as ruas finalizadas (peso e HH fechados).
  const fechados = itens.filter(i => finalizado(i.processo));
  const totalKg = fechados.reduce((t, i) => t + (i.processo.peso_kg || 0), 0);
  const totalMin = fechados.reduce((t, i) => t + i.totalMinutosHH, 0);
  return {
    itens,
    resumo: {
      ruas: fechados.length,
      abertos: itens.length - fechados.length,
      totalKg,
      totalMinutosHH: totalMin,
      kgPorHH: totalMin > 0 ? Math.round((totalKg / (totalMin / 60)) * 10) / 10 : 0,
      duracaoMediaMin: fechados.length ? Math.round(fechados.reduce((t, i) => t + i.duracaoMin, 0) / fechados.length) : 0,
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
