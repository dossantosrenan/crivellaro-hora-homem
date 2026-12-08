/**
 * <LancamentoManual /> — 3 posições editáveis para lançar à mão processos que
 * não puderam ser apontados ao vivo (projeto piloto / apontador único).
 *
 * - O rascunho de cada posição fica salvo neste aparelho enquanto é preenchido.
 * - "Finalizar e lançar" grava no banco central um processo FINALIZADO com as
 *   horas de cada colaborador — entra no BI, Ruas Finalizadas e hora-homem.
 * - Depois de lançar, a posição fica livre para o próximo.
 *
 * Componente isolado: não altera a tela de processos ao vivo.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ClipboardEdit, Copy, Loader2, Plus, Send, Trash2, UserPlus, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { CLIENTES_OFICIAIS, MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import { MOTIVOS_PARADA_CATALOGO } from '../patio-overview/motivosParadaCatalog';
import { FUNCAO_PADRAO, GALPOES } from '../funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { RUAS_PRODUCAO } from '../ruas/ruas';
import {
  ColaboradorManual, montarLancamento, RascunhoManual, rascunhoVazio, SLOTS_MANUAIS, SlotManual,
} from './lancamentoManualEngine';

const CHAVE = '@crivellaro:lancamento_manual_v1';
type Rascunhos = Partial<Record<SlotManual, RascunhoManual>>;

const hojeISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

function ler(): Rascunhos {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? '{}') ?? {}; } catch { return {}; }
}
function gravar(r: Rascunhos) {
  try { localStorage.setItem(CHAVE, JSON.stringify(r)); } catch { /* sem armazenamento */ }
}

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400';
const rotulo = 'mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400';

export const LancamentoManual: React.FC<{ galpaoPadrao?: string }> = ({ galpaoPadrao }) => {
  const [rascunhos, setRascunhos] = useState<Rascunhos>(ler);
  const [aberto, setAberto] = useState<SlotManual | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const salvar = (slot: SlotManual, r: RascunhoManual | null) => {
    setRascunhos(atual => {
      const novo = { ...atual };
      if (r) novo[slot] = { ...r, atualizadoEm: new Date().toISOString() };
      else delete novo[slot];
      gravar(novo);
      return novo;
    });
  };

  const abrir = (slot: SlotManual) => {
    if (!rascunhos[slot]) {
      const g = /G[1-4]/i.exec(galpaoPadrao ?? '')?.[0]?.toUpperCase() ?? '';
      salvar(slot, { ...rascunhoVazio(slot, hojeISO()), galpao: g });
    }
    setAviso(null);
    setAberto(slot);
  };

  return (
    <section className="mt-6 rounded-2xl border border-amber-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <ClipboardEdit className="h-5 w-5 text-amber-400" /> Lançamento manual (3 posições editáveis)
          </h2>
          <p className="text-xs text-slate-400">
            Para processos que não deu para apontar no app na hora. Preencha os dados da caçamba e, para cada colaborador,
            o início, as paradas (almoço, parada técnica…) e o fim. Ao finalizar, o processo entra no BI e nos relatórios.
          </p>
        </div>
      </div>

      {aviso && (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">
          <CheckCircle2 className="h-4 w-4" /> {aviso}
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {SLOTS_MANUAIS.map(slot => {
          const r = rascunhos[slot];
          return (
            <button
              key={slot}
              type="button"
              onClick={() => abrir(slot)}
              className={`rounded-xl border p-4 text-left transition-all ${
                r ? 'border-amber-400/60 bg-amber-500/10 hover:bg-amber-500/15' : 'border-slate-700 bg-slate-900/60 hover:border-amber-400/50'
              }`}
            >
              <div className="text-sm font-black">MANUAL {slot}</div>
              {r ? (
                <div className="mt-1 space-y-0.5 text-[11px] text-amber-100">
                  <div className="font-bold">Em edição{r.numeroProcesso ? ` • #${r.numeroProcesso}` : ''}{r.rua ? ` • Rua ${r.rua}` : ''}</div>
                  <div>{r.colaboradores.length} colaborador(es) • salvo às {new Date(r.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
              ) : (
                <div className="mt-1 text-[11px] text-slate-400">Livre — toque para lançar um processo</div>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] text-slate-500">O rascunho fica salvo neste aparelho até ser lançado.</p>

      {aberto && rascunhos[aberto] && (
        <EditorManual
          rascunho={rascunhos[aberto]!}
          onChange={r => salvar(aberto, r)}
          onFechar={() => setAberto(null)}
          onLimpar={() => { salvar(aberto, null); setAberto(null); }}
          onLancado={msg => { salvar(aberto, null); setAberto(null); setAviso(msg); }}
        />
      )}
    </section>
  );
};

const EditorManual: React.FC<{
  rascunho: RascunhoManual;
  onChange: (r: RascunhoManual) => void;
  onFechar: () => void;
  onLimpar: () => void;
  onLancado: (msg: string) => void;
}> = ({ rascunho: r, onChange, onFechar, onLimpar, onLancado }) => {
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [confirmaLimpar, setConfirmaLimpar] = useState(false);
  const [materialOutro, setMaterialOutro] = useState(
    () => !!r.material && !(MATERIAIS_DESTAQUE as readonly string[]).includes(r.material)
  );

  const set = <K extends keyof RascunhoManual>(k: K, v: RascunhoManual[K]) => onChange({ ...r, [k]: v });
  const setColab = (id: string, patch: Partial<ColaboradorManual>) =>
    set('colaboradores', r.colaboradores.map(c => (c.id === id ? { ...c, ...patch } : c)));

  const previa = useMemo(() => montarLancamento(r), [r]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !enviando && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [enviando, onFechar]);

  const adicionarColaborador = (copiarDe?: ColaboradorManual) =>
    set('colaboradores', [
      ...r.colaboradores,
      copiarDe
        ? { ...copiarDe, id: novoId(), nome: '', paradas: copiarDe.paradas.map(p => ({ ...p, id: novoId() })) }
        : { id: novoId(), nome: '', funcao: FUNCAO_PADRAO, inicio: '', fim: '', paradas: [] },
    ]);

  const lancar = async () => {
    const resultado = montarLancamento(r);
    if (!resultado.processo) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      await api.post('/operations/lancamento-manual', { processo: resultado.processo, sessoes: resultado.sessoes });
      onLancado(
        `Processo #${resultado.processo.numero_processo} lançado na rua ${resultado.processo.rua}: ` +
        `${resultado.porColaborador.length} colaborador(es), ${hm(resultado.totalMinutos)} de HH.`
      );
    } catch (e) {
      setErroEnvio(e instanceof Error ? e.message : 'Falha ao lançar. Os dados continuam salvos no rascunho.');
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6">
      <div className="w-full max-w-5xl rounded-2xl border border-amber-500/40 bg-slate-950 text-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl border-b border-slate-800 bg-slate-900 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-black">
            <ClipboardEdit className="h-5 w-5 text-amber-400" /> Lançamento manual — MANUAL {r.slot}
            <span className="text-[10px] font-normal text-slate-400">(salva sozinho enquanto você digita)</span>
          </h3>
          <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-slate-400 hover:text-white" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Dados do processo */}
          <div>
            <h4 className="mb-2 text-[11px] font-black uppercase tracking-wide text-amber-300">1. Dados do processo</h4>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label><span className={rotulo}>Data do processo</span>
                <input type="date" className={campo} value={r.data} max={hojeISO()} onChange={e => set('data', e.target.value)} />
              </label>
              <label><span className={rotulo}>Nº Processo</span>
                <input className={campo} value={r.numeroProcesso} onChange={e => set('numeroProcesso', e.target.value)} placeholder="Ex: 215318" />
              </label>
              <label><span className={rotulo}>Caçamba</span>
                <input className={campo} value={r.cacamba} onChange={e => set('cacamba', e.target.value)} placeholder="Ex: 327" />
              </label>
              <label><span className={rotulo}>Peso (kg)</span>
                <input className={campo} inputMode="decimal" value={r.pesoKg} onChange={e => set('pesoKg', e.target.value)} placeholder="Ex: 4500" />
              </label>
              <label className="col-span-2"><span className={rotulo}>Cliente (escolha ou digite)</span>
                <input className={`${campo} uppercase`} list="lancamento-manual-clientes" value={r.cliente}
                  onChange={e => set('cliente', e.target.value)} placeholder="Selecione ou digite o cliente" />
                <datalist id="lancamento-manual-clientes">
                  {CLIENTES_OFICIAIS.map(c => <option key={c} value={c} />)}
                </datalist>
              </label>
              <label><span className={rotulo}>Rua onde aconteceu</span>
                <select className={campo} value={r.rua} onChange={e => set('rua', e.target.value)}>
                  <option value="">Selecione...</option>
                  {RUAS_PRODUCAO.map(x => <option key={x} value={x}>{x}</option>)}
                </select>
              </label>
              <div><span className={rotulo}>Condição</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['SECO', 'MOLHADO'] as const).map(c => (
                    <Pilula key={c} ativo={r.condicao === c} onClick={() => set('condicao', c)}>{c === 'SECO' ? 'Seco' : 'Molhado'}</Pilula>
                  ))}
                </div>
              </div>
              <div className="col-span-2"><span className={rotulo}>Material</span>
                <div className="flex flex-wrap gap-1.5">
                  {MATERIAIS_DESTAQUE.map(m => (
                    <Pilula key={m} ativo={!materialOutro && r.material === m} onClick={() => { setMaterialOutro(false); set('material', m); }}>{m}</Pilula>
                  ))}
                  <Pilula ativo={materialOutro} onClick={() => { setMaterialOutro(true); set('material', ''); }}>+ Outro</Pilula>
                  {materialOutro && (
                    <input className={`${campo} w-40 uppercase`} value={r.material} onChange={e => set('material', e.target.value)} placeholder="Qual material?" />
                  )}
                </div>
              </div>
              <div className="col-span-2"><span className={rotulo}>Galpão</span>
                <div className="flex gap-1.5">
                  {GALPOES.map(g => <Pilula key={g} ativo={r.galpao === g} onClick={() => set('galpao', g)}>{g}</Pilula>)}
                </div>
              </div>
            </div>
          </div>

          {/* Colaboradores */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-black uppercase tracking-wide text-amber-300">2. Colaboradores, horários e paradas</h4>
              <button type="button" onClick={() => adicionarColaborador()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold hover:bg-emerald-500">
                <UserPlus className="h-4 w-4" /> Adicionar colaborador
              </button>
            </div>
            {r.colaboradores.length === 0 && (
              <p className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
                Nenhum colaborador ainda. Clique em "Adicionar colaborador".
              </p>
            )}
            <div className="space-y-3">
              {r.colaboradores.map((c, idx) => {
                const calc = previa.porColaborador.find(p => p.id === c.id);
                return (
                  <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.4fr_1fr_0.7fr_0.7fr_auto]">
                      <label className="col-span-2 md:col-span-1"><span className={rotulo}>Colaborador {idx + 1}</span>
                        <input className={campo} list={LISTA_COLABORADORES_ID} value={c.nome} onChange={e => setColab(c.id, { nome: e.target.value })} placeholder="Nome" />
                      </label>
                      <label><span className={rotulo}>Função</span>
                        <FuncaoSelect value={c.funcao || FUNCAO_PADRAO} onChange={f => setColab(c.id, { funcao: f })} className="w-full" />
                      </label>
                      <label><span className={rotulo}>Início</span>
                        <input type="time" className={campo} value={c.inicio} onChange={e => setColab(c.id, { inicio: e.target.value })} />
                      </label>
                      <label><span className={rotulo}>Fim</span>
                        <input type="time" className={campo} value={c.fim} onChange={e => setColab(c.id, { fim: e.target.value })} />
                      </label>
                      <div className="flex items-end gap-1">
                        <button type="button" title="Novo colaborador com os mesmos horários e paradas" onClick={() => adicionarColaborador(c)}
                          className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800"><Copy className="h-4 w-4" /></button>
                        <button type="button" title="Remover colaborador" onClick={() => set('colaboradores', r.colaboradores.filter(x => x.id !== c.id))}
                          className="rounded-lg border border-rose-500/40 p-2 text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>

                    <div className="mt-2 space-y-1.5">
                      {c.paradas.map(p => (
                        <div key={p.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 rounded-lg bg-slate-950/60 px-2 py-1.5">
                          <select className={campo} value={p.motivo}
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, motivo: e.target.value } : x)) })}>
                            <option value="">Motivo da parada...</option>
                            {MOTIVOS_PARADA_CATALOGO.map(cat => (
                              <optgroup key={cat.categoria} label={cat.categoria}>
                                {cat.motivos.map(m => <option key={m} value={m}>{m}</option>)}
                              </optgroup>
                            ))}
                          </select>
                          <input type="time" className={`${campo} w-28`} value={p.inicio} aria-label="Início da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, inicio: e.target.value } : x)) })} />
                          <input type="time" className={`${campo} w-28`} value={p.fim} aria-label="Fim da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, fim: e.target.value } : x)) })} />
                          <button type="button" aria-label="Remover parada" onClick={() => setColab(c.id, { paradas: c.paradas.filter(x => x.id !== p.id) })}
                            className="rounded-md p-1.5 text-rose-300 hover:bg-rose-500/10"><X className="h-4 w-4" /></button>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button type="button"
                          onClick={() => setColab(c.id, { paradas: [...c.paradas, { id: novoId(), motivo: '', inicio: '', fim: '' }] })}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/10">
                          <Plus className="h-3.5 w-3.5" /> Adicionar parada (almoço, parada técnica...)
                        </button>
                        {calc && (
                          <span className="text-[11px] text-slate-300">
                            Trabalhou <b className="font-mono text-emerald-300">{hm(calc.minutos)}</b>
                            {calc.minutosParado > 0 && <> • parado <b className="font-mono text-amber-300">{hm(calc.minutosParado)}</b></>}
                            {calc.viraDia && <span className="ml-1 text-sky-300">(termina no dia seguinte)</span>}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Conferência */}
          <div>
            <h4 className="mb-2 text-[11px] font-black uppercase tracking-wide text-amber-300">3. Conferência</h4>
            {previa.erros.length > 0 ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100">
                <div className="mb-1 flex items-center gap-1.5 font-black"><AlertTriangle className="h-4 w-4" /> Falta completar para lançar:</div>
                <ul className="ml-5 list-disc space-y-0.5">{previa.erros.map(e => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                <div className="mb-1 flex items-center gap-1.5 font-black"><CheckCircle2 className="h-4 w-4" /> Pronto para lançar</div>
                Processo <b>#{previa.processo?.numero_processo}</b> • Rua <b>{previa.processo?.rua}</b> • {previa.processo?.cliente_id} •{' '}
                {new Date(previa.processo!.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} até{' '}
                {new Date(previa.processo!.finalizado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                <div className="mt-1 text-sm font-black">
                  {previa.porColaborador.length} colaborador(es) • Total de horas do processo: <span className="font-mono">{hm(previa.totalMinutos)}</span>
                </div>
              </div>
            )}
            {erroEnvio && <p className="mt-2 rounded-lg bg-rose-500/15 p-2 text-xs font-bold text-rose-200">{erroEnvio}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-slate-800 bg-slate-900 px-5 py-3">
          {confirmaLimpar ? (
            <span className="flex items-center gap-2 text-xs">
              <span className="font-bold text-rose-300">Apagar este rascunho?</span>
              <button type="button" onClick={onLimpar} className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold">Sim, apagar</button>
              <button type="button" onClick={() => setConfirmaLimpar(false)} className="rounded-lg bg-slate-800 px-3 py-1.5 font-bold">Não</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmaLimpar(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10">
              <Trash2 className="h-4 w-4" /> Limpar posição
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onFechar} className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200">
              Fechar (continua salvo)
            </button>
            <button type="button" onClick={lancar} disabled={previa.erros.length > 0 || enviando}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Finalizar e lançar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Pilula: React.FC<{ ativo: boolean; onClick: () => void; children: React.ReactNode }> = ({ ativo, onClick, children }) => (
  <button type="button" onClick={onClick}
    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-all ${
      ativo ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-500/40'
    }`}>
    {children}
  </button>
);
