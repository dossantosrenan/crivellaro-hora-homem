/**
 * PedidosCorrecao — aviso no topo do app.
 *  - Master: "N correções aguardando sua aprovação", com o ANTES e o DEPOIS de cada pedido,
 *    quem pediu, o motivo, e os botões Aprovar / Recusar.
 *  - Demais perfis: "Seus pedidos de correção" (aguardando, aprovado, recusado).
 * Os pedidos vêm do "Corrigir processo" / "Excluir Processo" da rua e do Monte & Umidade.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Check, ChevronDown, ChevronUp, Loader2, X } from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica } from '../../lib/leituraOperacoes';

type Status = 'PENDENTE' | 'APROVADA' | 'RECUSADA' | 'ERRO';
export interface Pedido {
  id: string;
  tipo: 'PROCESSO_CORRIGIR' | 'PROCESSO_EXCLUIR' | 'MU_EDITAR' | 'MU_EXCLUIR';
  alvoId: string;
  resumo: string;
  antes: any;
  depois: any;
  motivo: string;
  status: Status;
  solicitadoPor: string;
  solicitadoPerfil: string;
  decididoPor: string | null;
  decididoEm: string | null;
  observacao: string | null;
  createdAt: string;
}

const TIPO: Record<Pedido['tipo'], string> = {
  PROCESSO_CORRIGIR: 'Correção de processo',
  PROCESSO_EXCLUIR: 'Exclusão de processo',
  MU_EDITAR: 'Correção no Monte & Umidade',
  MU_EXCLUIR: 'Exclusão no Monte & Umidade',
};

const ROTULO: Record<string, string> = {
  numero_processo: 'Nº do processo', cacamba: 'Caçamba', cliente_id: 'Cliente', material: 'Material', peso_kg: 'Peso (kg)',
  molhado: 'Condição', galpao: 'Galpão', rua: 'Rua', criado_em: 'Início do processo', execucao_iniciada_em: 'Início da contagem',
  operador_nome: 'Nome', data_hora_inicio: 'Entrada', data_hora_fim: 'Saída', desconto_almoco_min: 'Almoço (min)',
  motivo_parada: 'Motivo da parada', processo_id: 'Processo', inicio: 'Início', fim: 'Fim', almocoMin: 'Almoço (min)',
  operadores: 'Equipe', observacao: 'Observação', tipo: 'Tipo',
};

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
export function valorBR(k: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'molhado') return v ? 'Molhado' : 'Seco';
  if (typeof v === 'string' && ISO.test(v)) {
    const d = new Date(v);
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

interface Linha { item: string; antes: string; depois: string }

const procMU = (p: any) => `nº ${p.numeroProcesso} • caçamba ${p.cacamba} • ${p.material} • ${p.pesoKg} kg • ${p.cliente}`;

/** Monta as linhas "antes → depois" de um pedido. */
export function linhasDoPedido(p: Pedido): Linha[] {
  const a = p.antes ?? {};
  const d = p.depois ?? {};
  if (p.tipo === 'PROCESSO_EXCLUIR') {
    return [{ item: 'Processo inteiro', antes: `${a.sessoes?.length ?? 0} registro(s) de colaborador`, depois: 'EXCLUIR (processo, equipe, horas e fotos)' }];
  }
  if (p.tipo === 'MU_EXCLUIR') {
    return [{ item: 'Execução inteira', antes: `${a.processos?.length ?? 0} processo(s) • ${valorBR('operadores', a.operadores)}`, depois: 'EXCLUIR' }];
  }
  if (p.tipo === 'MU_EDITAR') {
    const linhas: Linha[] = [];
    for (const k of ['inicio', 'fim', 'almocoMin', 'operadores', 'galpao', 'observacao', 'tipo']) {
      const va = valorBR(k, a[k]); const vd = valorBR(k, d[k]);
      if (va !== vd) linhas.push({ item: ROTULO[k] ?? k, antes: va, depois: vd });
    }
    const pa = (a.processos ?? []).map(procMU).sort().join('\n');
    const pd = (d.processos ?? []).map(procMU).sort().join('\n');
    if (pa !== pd) linhas.push({ item: 'Processos', antes: pa || '—', depois: pd || '—' });
    return linhas;
  }
  // PROCESSO_CORRIGIR
  const linhas: Linha[] = [];
  for (const [k, v] of Object.entries(d.processo ?? {})) {
    linhas.push({ item: ROTULO[k] ?? k, antes: valorBR(k, a[k]), depois: valorBR(k, v) });
  }
  const sessoesAntes: any[] = a.sessoes ?? [];
  const nomeDe = (id: string) => sessoesAntes.find(s => s.id === id)?.operador_nome ?? 'Colaborador';
  for (const s of d.sessoes ?? []) {
    const antes = sessoesAntes.find(x => x.id === s.id) ?? {};
    for (const [k, v] of Object.entries(s.patch ?? {})) {
      if (k === 'rua' || k === 'processo_id') continue;
      linhas.push({ item: `${nomeDe(s.id)} — ${ROTULO[k] ?? k}`, antes: valorBR(k, antes[k]), depois: valorBR(k, v) });
    }
  }
  for (const id of d.excluir ?? []) {
    const s = sessoesAntes.find(x => x.id === id);
    linhas.push({ item: 'Tirar colaborador', antes: s ? `${s.operador_nome} (entrada ${valorBR('x', s.data_hora_inicio)})` : id, depois: 'EXCLUIR' });
  }
  for (const n of d.novas ?? []) {
    linhas.push({ item: 'Incluir colaborador', antes: '—', depois: `${n.operador_nome} • entrada ${valorBR('x', n.data_hora_inicio)} • saída ${valorBR('x', n.data_hora_fim)}` });
  }
  return linhas;
}

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const SELO: Record<Status, string> = {
  PENDENTE: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
  APROVADA: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
  RECUSADA: 'bg-rose-500/15 text-rose-200 border-rose-500/40',
  ERRO: 'bg-orange-500/15 text-orange-200 border-orange-500/40',
};
const NOME_STATUS: Record<Status, string> = { PENDENTE: 'Aguardando o Master', APROVADA: 'Aprovada', RECUSADA: 'Recusada', ERRO: 'Aprovada com problema' };

export const CartaoPedido: React.FC<{ p: Pedido; master: boolean; onDecidido?: () => void }> = ({ p, master, onDecidido }) => {
  const [obs, setObs] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const linhas = linhasDoPedido(p);

  const decidir = async (acao: 'aprovar' | 'recusar') => {
    setOcupado(true); setErro(null);
    try {
      const r = await api.post<{ status: Status; erros?: string[] }>(`/operations/solicitacoes/${encodeURIComponent(p.id)}/${acao}`, acao === 'recusar' ? { observacao: obs.trim() || undefined } : {});
      if (r.erros?.length) window.alert(`Aprovado, mas algumas partes não foram aplicadas:\n\n${r.erros.join('\n')}`);
      onDecidido?.();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-950/80 p-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-black text-white">{p.resumo}</p>
          <p className="text-[11px] text-slate-400">
            {TIPO[p.tipo]} • pedido por <b className="text-slate-200">{p.solicitadoPor}</b> ({p.solicitadoPerfil}) em {quando(p.createdAt)}
          </p>
        </div>
        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-black ${SELO[p.status]}`}>{NOME_STATUS[p.status]}</span>
      </div>
      <p className="mt-1 text-slate-300">Motivo: <i>{p.motivo}</i></p>
      {linhas.length > 0 && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[11px]">
            <thead className="text-[10px] uppercase text-slate-500"><tr><th className="px-2 py-1">O quê</th><th className="px-2 py-1">Antes</th><th className="px-2 py-1">Depois (pedido)</th></tr></thead>
            <tbody className="divide-y divide-slate-800">
              {linhas.map((l, i) => (
                <tr key={i}>
                  <td className="px-2 py-1 font-bold text-slate-200">{l.item}</td>
                  <td className="whitespace-pre-line px-2 py-1 text-rose-200/90">{l.antes}</td>
                  <td className="whitespace-pre-line px-2 py-1 font-bold text-emerald-200">{l.depois}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {p.status !== 'PENDENTE' && (
        <p className="mt-2 text-[11px] text-slate-400">
          {p.decididoPor ? `Decidido por ${p.decididoPor}${p.decididoEm ? ` em ${quando(p.decididoEm)}` : ''}.` : ''} {p.observacao ?? ''}
        </p>
      )}
      {master && p.status === 'PENDENTE' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" disabled={ocupado} onClick={() => void decidir('aprovar')}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-black text-white hover:bg-emerald-600 disabled:opacity-50">
            {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Aprovar
          </button>
          <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Observação para quem pediu (opcional)"
            className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white" />
          <button type="button" disabled={ocupado} onClick={() => void decidir('recusar')}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 font-black text-rose-200 hover:bg-rose-500/20 disabled:opacity-50">
            <X className="h-3.5 w-3.5" /> Recusar
          </button>
          {erro && <span className="w-full text-rose-300">{erro}</span>}
        </div>
      )}
    </div>
  );
};

export const PedidosCorrecao: React.FC<{ perfil: string }> = ({ perfil }) => {
  const master = perfil === 'Master';
  const [pendentes, setPendentes] = useState<Pedido[]>([]);
  const [decididas, setDecididas] = useState<Pedido[]>([]);
  const [aberto, setAberto] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);

  const ler = useCallback(() => {
    api.get<Pedido[]>('/operations/solicitacoes?status=PENDENTE').then(setPendentes).catch(() => undefined);
    api.get<Pedido[]>('/operations/solicitacoes?status=DECIDIDAS').then(setDecididas).catch(() => undefined);
  }, []);
  useEffect(() => leituraPeriodica(ler, 30_000), [ler]);

  // Quem não é Master só vê o aviso enquanto tem pedido aguardando ou decidido nas últimas 24 h.
  const recentes = decididas.filter(p => p.decididoEm && Date.now() - new Date(p.decididoEm).getTime() < 24 * 3_600_000);
  if (master ? pendentes.length === 0 && !aberto : pendentes.length === 0 && recentes.length === 0) return null;

  const titulo = master
    ? `${pendentes.length} correç${pendentes.length === 1 ? 'ão' : 'ões'} aguardando sua aprovação`
    : `Seus pedidos de correção: ${pendentes.length} aguardando o Master${recentes.length ? `, ${recentes.length} decidido(s) hoje` : ''}`;

  return (
    <div className="mb-4 rounded-2xl border border-amber-500/60 bg-slate-900 p-3 shadow-lg" data-aviso-correcoes>
      <button type="button" onClick={() => setAberto(v => !v)} className="flex w-full items-center gap-2 text-left text-sm font-black text-amber-100">
        <BellRing className="h-5 w-5 text-amber-300" />
        <span className="flex-1">{titulo}</span>
        <span className="text-[11px] font-bold text-amber-200">{aberto ? 'Esconder' : 'Ver'}</span>
        {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {aberto && (
        <div className="mt-3 space-y-2">
          {pendentes.map(p => <CartaoPedido key={p.id} p={p} master={master} onDecidido={ler} />)}
          {master && !pendentes.length && <p className="text-xs text-slate-300">Nenhuma correção aguardando.</p>}
          {!master && recentes.map(p => <CartaoPedido key={p.id} p={p} master={false} />)}
          {master && (
            <button type="button" onClick={() => setVerHistorico(v => !v)} className="text-[11px] font-bold text-amber-200 underline">
              {verHistorico ? 'Esconder histórico' : 'Ver pedidos já decididos'}
            </button>
          )}
          {master && verHistorico && decididas.map(p => <CartaoPedido key={p.id} p={p} master />)}
        </div>
      )}
    </div>
  );
};
