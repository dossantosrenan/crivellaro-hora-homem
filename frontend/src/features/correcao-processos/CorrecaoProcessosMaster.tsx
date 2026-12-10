/**
 * <CorrecaoProcessosMaster /> — corrigir ou excluir processos (somente Master).
 *
 * Fala direto com o banco central (/api/processos-admin). Toda correção pede
 * um motivo e fica registrada na auditoria com o antes e o depois.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Pencil, RotateCcw, Save, Search, ShieldAlert, Trash2, UserPlus } from 'lucide-react';
import { api } from '../../api/client';
import { CLIENTES_OFICIAIS } from '../../services/sessionAllocationEngine';
import { FUNCAO_PADRAO, FUNCOES_OPERACIONAIS, GALPOES, funcaoDoNome, rotuloComFuncao } from '../funcoes/funcoesOperacionais';
import { EquipeDoProcesso } from '../equipe-processo/EquipeDoProcesso';

import { RUAS_PRODUCAO as RUAS } from '../ruas/ruas';

export interface SessaoAdmin {
  id: string;
  colaborador: string;
  inicio: string;
  fim: string | null;
  desconto_almoco_min: number;
  status: string;
  motivo?: string | null;
}
export interface ProcessoAdmin {
  id: string;
  numero_processo: string;
  cacamba: string;
  cliente_id: string;
  material: string;
  peso_kg: number;
  rua: string;
  molhado: boolean;
  galpao: string | null;
  status: string;
  criado_em: string;
  finalizado_em: string | null;
  sessoes: SessaoAdmin[];
}

/** ISO → valor do <input type="datetime-local"> no horário local. */
const paraInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const deInput = (v: string) => (v ? new Date(v).toISOString() : null);
const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';
const rotulo = 'mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400';

export const CorrecaoProcessosMaster: React.FC = () => {
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<'FINALIZADO' | 'TODOS'>('FINALIZADO');
  const [lista, setLista] = useState<ProcessoAdmin[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [equipeAberta, setEquipeAberta] = useState<string | null>(null);
  // Exclusão em lote (só Master — esta tela inteira só aparece para o Master).
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [motivoLote, setMotivoLote] = useState('');
  const [palavra, setPalavra] = useState('');
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const todosMarcados = lista.length > 0 && lista.every(p => selecionados.has(p.id));
  const alternar = (id: string) => setSelecionados(prev => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const alternarTodos = () => setSelecionados(todosMarcados ? new Set() : new Set(lista.map(p => p.id)));
  const excluirLote = async () => {
    setExcluindo(true);
    setErro(null);
    try {
      const r = await api.post<{ excluidos: number }>('/processos-admin/excluir-lote', { ids: [...selecionados], motivo: motivoLote.trim() });
      setAviso(`${r.excluidos} processo(s) excluído(s), com as sessões e fotos.`);
      setSelecionados(new Set());
      setConfirmando(false);
      setMotivoLote('');
      setPalavra('');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao excluir.');
    }
    setExcluindo(false);
  };

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const q = new URLSearchParams({ status, ...(busca.trim() ? { busca: busca.trim() } : {}) });
      setLista(await api.get<ProcessoAdmin[]>(`/processos-admin?${q}`));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar processos.');
    }
    setCarregando(false);
  }, [busca, status]);

  useEffect(() => { carregar(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nova busca: mantém selecionado só o que continua na lista.
  useEffect(() => { setSelecionados(prev => new Set(lista.filter(p => prev.has(p.id)).map(p => p.id))); }, [lista]);

  return (
    <section className="mb-6 rounded-2xl border border-rose-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <ShieldAlert className="h-5 w-5 text-rose-400" /> Correção de processos (somente Master)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Corrija dados digitados errado (rua, nº do processo, caçamba, peso, cliente, horários) ou exclua um processo.
            Toda alteração exige motivo e fica registrada na auditoria.
          </p>
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={e => { e.preventDefault(); carregar(); }}
        >
          <select value={status} onChange={e => setStatus(e.target.value as 'FINALIZADO' | 'TODOS')} className={`${campo} w-auto`}>
            <option value="FINALIZADO">Finalizados</option>
            <option value="TODOS">Todos</option>
          </select>
          <input
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Nº processo, caçamba, cliente ou rua"
            className={`${campo} w-64`}
          />
          <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold hover:bg-emerald-500">
            <Search className="h-3.5 w-3.5" /> Buscar
          </button>
        </form>
      </div>

      {erro && <p className="mt-3 rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
      {aviso && <p className="mt-3 rounded-lg bg-emerald-500/10 p-2 text-xs text-emerald-300">{aviso}</p>}

      {/* Barra de exclusão em lote */}
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs">
        <label className="inline-flex cursor-pointer items-center gap-2 font-bold">
          <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={todosMarcados} onChange={alternarTodos} disabled={!lista.length} />
          Selecionar tudo ({lista.length})
        </label>
        <span className="text-slate-400">{selecionados.size} selecionado(s)</span>
        {selecionados.size > 0 && (
          <>
            <button type="button" onClick={() => setSelecionados(new Set())} className="rounded-lg border border-slate-700 px-2.5 py-1 font-bold hover:bg-slate-800">
              Limpar seleção
            </button>
            <button type="button" onClick={() => { setConfirmando(true); setAviso(null); }}
              className="ml-auto inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-black hover:bg-rose-500">
              <Trash2 className="h-3.5 w-3.5" /> Excluir selecionados ({selecionados.size})
            </button>
          </>
        )}
        {status === 'FINALIZADO' && (
          <span className="w-full text-[11px] text-amber-300">Para incluir processos abertos ou pausados, troque o filtro para "Todos" e clique em Buscar.</span>
        )}
      </div>

      {confirmando && (
        <div className="mt-3 space-y-2 rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-xs">
          <p className="font-black text-rose-200">
            Excluir {selecionados.size} processo(s) com todas as sessões de colaboradores e fotos? Não dá para desfazer.
          </p>
          <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto_auto]">
            <input className={campo} value={motivoLote} onChange={e => setMotivoLote(e.target.value)} placeholder="Motivo (ex.: limpeza dos testes antes do piloto)" />
            <input className={campo} value={palavra} onChange={e => setPalavra(e.target.value)} placeholder='Digite EXCLUIR' />
            <button type="button" disabled={excluindo || palavra.trim().toUpperCase() !== 'EXCLUIR' || motivoLote.trim().length < 5}
              onClick={excluirLote}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-black hover:bg-rose-500 disabled:opacity-40">
              {excluindo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Confirmar exclusão
            </button>
            <button type="button" onClick={() => setConfirmando(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 font-bold hover:bg-slate-800">
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[820px] text-xs">
          <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
            <tr>
              <th className="w-8 px-3 py-2">
                <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={todosMarcados} onChange={alternarTodos} disabled={!lista.length} aria-label="Selecionar tudo" />
              </th>
              <th className="px-3 py-2 text-left">Processo</th>
              <th className="px-3 py-2 text-left">Rua</th>
              <th className="px-3 py-2 text-left">Cliente</th>
              <th className="px-3 py-2 text-left">Caçamba</th>
              <th className="px-3 py-2 text-right">Peso (kg)</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-left">Finalizado em</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr><td colSpan={9} className="px-3 py-4 text-center text-slate-400"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" /> Carregando...</td></tr>
            )}
            {!carregando && lista.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-4 text-center text-slate-500">Nenhum processo encontrado.</td></tr>
            )}
            {!carregando && lista.map(p => (
              <React.Fragment key={p.id}>
                <tr className={`border-t border-slate-800/70 ${selecionados.has(p.id) ? 'bg-rose-500/10' : ''}`}>
                  <td className="px-3 py-2">
                    <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={selecionados.has(p.id)} onChange={() => alternar(p.id)} aria-label={`Selecionar processo ${p.numero_processo}`} />
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setEquipeAberta(e => (e === p.id ? null : p.id))}
                      className="inline-flex items-center gap-1 font-bold text-sky-300 underline decoration-dotted underline-offset-2 hover:text-sky-200"
                      title="Ver quem trabalhou neste processo"
                    >
                      #{p.numero_processo}
                      {equipeAberta === p.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </td>
                  <td className="px-3 py-2">{p.rua}</td>
                  <td className="px-3 py-2">{p.cliente_id}</td>
                  <td className="px-3 py-2">{p.cacamba}</td>
                  <td className="px-3 py-2 text-right">{p.peso_kg.toLocaleString('pt-BR')}</td>
                  <td className="px-3 py-2">{p.status === 'FINALIZADO' ? 'Finalizado' : p.status === 'PAUSADO' ? 'Pausado' : 'Em andamento'}</td>
                  <td className="px-3 py-2">{dataHora(p.finalizado_em)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setAberto(a => (a === p.id ? null : p.id))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 font-bold hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Corrigir {aberto === p.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </td>
                </tr>
                {equipeAberta === p.id && aberto !== p.id && (
                  <tr>
                    <td colSpan={9} className="bg-slate-900/60 px-6 py-3">
                      <h4 className="mb-2 text-[11px] font-black uppercase tracking-wide text-sky-300">
                        Equipe do processo #{p.numero_processo} — Rua {p.rua}
                      </h4>
                      <EquipeDoProcesso
                        fimDoProcesso={p.finalizado_em}
                        sessoes={p.sessoes.map(s => ({
                          id: s.id,
                          colaborador: s.colaborador,
                          inicio: s.inicio,
                          fim: s.fim,
                          almocoMin: s.desconto_almoco_min,
                          status: s.status,
                          motivo: s.motivo ?? null,
                        }))}
                      />
                    </td>
                  </tr>
                )}
                {aberto === p.id && (
                  <tr>
                    <td colSpan={9} className="bg-slate-900/60 p-4">
                      <EditorProcesso
                        processo={p}
                        onSalvo={carregar}
                        onExcluido={() => { setAberto(null); carregar(); }}
                      />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export const EditorProcesso: React.FC<{ processo: ProcessoAdmin; onSalvo: () => void; onExcluido: () => void }> = ({
  processo, onSalvo, onExcluido,
}) => {
  const [f, setF] = useState({
    numero_processo: processo.numero_processo,
    cacamba: processo.cacamba,
    cliente_id: processo.cliente_id,
    material: processo.material,
    peso_kg: String(processo.peso_kg),
    rua: processo.rua,
    molhado: processo.molhado,
    galpao: processo.galpao ?? '',
    criado_em: paraInput(processo.criado_em),
    finalizado_em: paraInput(processo.finalizado_em),
  });
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmaExclusao, setConfirmaExclusao] = useState(false);

  const motivoOk = motivo.trim().length >= 5;
  const executar = async (acao: () => Promise<unknown>, sucesso: string, depois: () => void) => {
    if (!motivoOk) { setMsg({ tipo: 'erro', texto: 'Escreva o motivo da correção (mínimo 5 letras).' }); return; }
    setOcupado(true);
    setMsg(null);
    try {
      await acao();
      setMsg({ tipo: 'ok', texto: sucesso });
      depois();
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Falha ao salvar.' });
    }
    setOcupado(false);
  };

  const salvarProcesso = () => {
    const peso = Number(f.peso_kg.replace(',', '.'));
    const mudou: Record<string, unknown> = {};
    if (f.numero_processo.trim() !== processo.numero_processo) mudou.numero_processo = f.numero_processo.trim();
    if (f.cacamba.trim() !== processo.cacamba) mudou.cacamba = f.cacamba.trim();
    if (f.cliente_id.trim().toUpperCase() !== processo.cliente_id) mudou.cliente_id = f.cliente_id.replace(/\s+/g, ' ').trim().toUpperCase();
    if (f.material.trim() !== processo.material) mudou.material = f.material.trim();
    if (peso !== processo.peso_kg) mudou.peso_kg = peso;
    if (f.rua !== processo.rua) mudou.rua = f.rua;
    if (f.molhado !== processo.molhado) mudou.molhado = f.molhado;
    if (f.galpao && f.galpao !== (processo.galpao ?? '')) mudou.galpao = f.galpao;
    if (f.criado_em && f.criado_em !== paraInput(processo.criado_em)) mudou.criado_em = deInput(f.criado_em);
    if (f.finalizado_em && f.finalizado_em !== paraInput(processo.finalizado_em)) mudou.finalizado_em = deInput(f.finalizado_em);
    if (Object.keys(mudou).length === 0) { setMsg({ tipo: 'erro', texto: 'Nenhum dado foi alterado.' }); return; }
    executar(
      () => api.patch(`/processos-admin/${encodeURIComponent(processo.id)}`, { ...mudou, motivo: motivo.trim() }),
      'Processo corrigido e registrado na auditoria.',
      onSalvo
    );
  };

  const reabrir = () =>
    executar(
      () => api.post(`/processos-admin/${encodeURIComponent(processo.id)}/reabrir`, { motivo: motivo.trim() }),
      'Processo reaberto: voltou para a rua (pausado). Corrija os horários ou retome no Centro de Operação.',
      onSalvo
    );

  const excluirProcesso = () =>
    executar(
      () => api.del(`/processos-admin/${encodeURIComponent(processo.id)}?motivo=${encodeURIComponent(motivo.trim())}`),
      'Processo excluído.',
      onExcluido
    );

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(atual => ({ ...atual, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label><span className={rotulo}>Nº Processo</span><input className={campo} value={f.numero_processo} onChange={set('numero_processo')} /></label>
        <label><span className={rotulo}>Rua</span>
          <select className={campo} value={f.rua} onChange={set('rua')}>
            {!RUAS.includes(f.rua) && <option value={f.rua}>{f.rua} (antiga)</option>}
            {RUAS.map(r => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label><span className={rotulo}>Caçamba</span><input className={campo} value={f.cacamba} onChange={set('cacamba')} /></label>
        <label><span className={rotulo}>Peso (kg)</span><input className={campo} inputMode="decimal" value={f.peso_kg} onChange={set('peso_kg')} /></label>
        <label className="md:col-span-2"><span className={rotulo}>Cliente</span>
          {/* Lista dos oficiais, mas aceita digitar outro cliente. */}
          <input className={campo} list={`clientes-${processo.id}`} value={f.cliente_id} onChange={set('cliente_id')} />
          <datalist id={`clientes-${processo.id}`}>
            {CLIENTES_OFICIAIS.map(c => <option key={c} value={c} />)}
          </datalist>
        </label>
        <label><span className={rotulo}>Material</span><input className={campo} value={f.material} onChange={set('material')} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className={rotulo}>Condição</span>
            <select className={campo} value={f.molhado ? 'M' : 'S'} onChange={e => setF(a => ({ ...a, molhado: e.target.value === 'M' }))}>
              <option value="S">Seco</option><option value="M">Molhado</option>
            </select>
          </label>
          <label><span className={rotulo}>Galpão</span>
            <select className={campo} value={f.galpao} onChange={set('galpao')}>{!processo.galpao && <option value="">— não informado —</option>}{GALPOES.map(g => <option key={g}>{g}</option>)}</select>
          </label>
        </div>
        <label className="md:col-span-2"><span className={rotulo}>Início do processo (dia e hora:min:seg)</span>
          <input type="datetime-local" step={1} className={campo} value={f.criado_em} onChange={set('criado_em')} />
        </label>
        <label className="md:col-span-2"><span className={rotulo}>Fim do processo (dia e hora:min:seg)</span>
          <input type="datetime-local" step={1} className={campo} value={f.finalizado_em} onChange={set('finalizado_em')}
            disabled={processo.status !== 'FINALIZADO'} title={processo.status !== 'FINALIZADO' ? 'Processo ainda aberto na rua' : undefined} />
        </label>
      </div>

      <label className="block">
        <span className={rotulo}>Motivo da correção *</span>
        <input
          className={campo}
          value={motivo}
          onChange={e => setMotivo(e.target.value)}
          placeholder="Ex.: rua digitada errada pelo supervisor (era 2.05)"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={ocupado}
          onClick={salvarProcesso}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-black hover:bg-emerald-500 disabled:opacity-50"
        >
          <Save className="h-4 w-4" /> Salvar correção
        </button>
        {processo.status === 'FINALIZADO' && (
          <button
            type="button"
            disabled={ocupado}
            onClick={reabrir}
            title="Volta o processo para a rua (pausado) para corrigir horários ou continuar o trabalho"
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-xs font-black hover:bg-sky-600 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" /> Reabrir processo
          </button>
        )}
        {confirmaExclusao ? (
          <>
            <span className="text-xs font-bold text-rose-300">Excluir o processo #{processo.numero_processo} e todas as horas dele?</span>
            <button type="button" disabled={ocupado} onClick={excluirProcesso} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-black hover:bg-rose-500 disabled:opacity-50">
              Sim, excluir
            </button>
            <button type="button" onClick={() => setConfirmaExclusao(false)} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold">Não</button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmaExclusao(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/10"
          >
            <Trash2 className="h-4 w-4" /> Excluir processo
          </button>
        )}
        {ocupado && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        {msg && <span className={`text-xs font-bold ${msg.tipo === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.texto}</span>}
      </div>

      <div>
        <h4 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-300">
          Horas dos colaboradores ({processo.sessoes.length})
        </h4>
        {processo.sessoes.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhuma sessão registrada neste processo.</p>
        ) : (
          <div className="space-y-2">
            {processo.sessoes.map(s => (
              <LinhaSessao key={s.id} sessao={s} motivo={motivo} motivoOk={motivoOk} onAlterado={onSalvo} />
            ))}
          </div>
        )}
        <NovaSessaoMaster processoId={processo.id} padrao={processo.criado_em} motivo={motivo} motivoOk={motivoOk} onIncluido={onSalvo} />
        <p className="mt-2 text-[11px] text-slate-500">As correções de horas também usam o motivo escrito acima.</p>
      </div>
    </div>
  );
};

const LinhaSessao: React.FC<{ sessao: SessaoAdmin; motivo: string; motivoOk: boolean; onAlterado: () => void }> = ({
  sessao, motivo, motivoOk, onAlterado,
}) => {
  const [nome, setNome] = useState(nomeSemFuncao(sessao.colaborador));
  const [funcao, setFuncao] = useState<string>(funcaoDoNome(sessao.colaborador));
  const [inicio, setInicio] = useState(paraInput(sessao.inicio));
  const [fim, setFim] = useState(paraInput(sessao.fim));
  const [almoco, setAlmoco] = useState(String(sessao.desconto_almoco_min));
  const [parada, setParada] = useState(sessao.motivo ?? '');
  const [estado, setEstado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const salvar = async () => {
    if (!motivoOk) { setEstado('Escreva o motivo acima.'); return; }
    const corpo: Record<string, unknown> = { motivo: motivo.trim() };
    const completo = rotuloComFuncao(nome, funcao);
    if (completo !== sessao.colaborador.trim()) corpo.colaborador = completo;
    if (parada.trim() !== (sessao.motivo ?? '')) corpo.motivo_parada = parada.trim() || null;
    if (inicio !== paraInput(sessao.inicio)) corpo.inicio = deInput(inicio);
    if (fim !== paraInput(sessao.fim)) corpo.fim = deInput(fim);
    if (Number(almoco) !== sessao.desconto_almoco_min) corpo.desconto_almoco_min = Number(almoco) || 0;
    if (Object.keys(corpo).length === 1) { setEstado('Nada alterado.'); return; }
    try {
      await api.patch(`/processos-admin/sessoes/${encodeURIComponent(sessao.id)}`, corpo);
      setEstado('Salvo.');
      onAlterado();
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'Falha.');
    }
  };

  const excluir = async () => {
    if (!motivoOk) { setEstado('Escreva o motivo acima.'); return; }
    try {
      await api.del(`/processos-admin/sessoes/${encodeURIComponent(sessao.id)}?motivo=${encodeURIComponent(motivo.trim())}`);
      onAlterado();
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'Falha.');
    }
  };

  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2">
      <label className="min-w-[180px] flex-1"><span className={rotulo}>Colaborador</span><input className={campo} value={nome} onChange={e => setNome(e.target.value)} /></label>
      <SeletorFuncao valor={funcao} onChange={setFuncao} />
      <label><span className={rotulo}>Entrada (dia e hora)</span><input type="datetime-local" step={1} className={campo} value={inicio} onChange={e => setInicio(e.target.value)} /></label>
      <label><span className={rotulo}>Saída (dia e hora)</span><input type="datetime-local" step={1} className={campo} value={fim} onChange={e => setFim(e.target.value)} /></label>
      <label className="min-w-[160px]"><span className={rotulo}>Motivo da parada</span><input className={campo} value={parada} onChange={e => setParada(e.target.value)} placeholder="sem parada" /></label>
      <label className="w-24"><span className={rotulo}>Almoço (min)</span><input className={campo} inputMode="numeric" value={almoco} onChange={e => setAlmoco(e.target.value)} /></label>
      <button type="button" onClick={salvar} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold hover:bg-emerald-600">Salvar</button>
      {confirmar ? (
        <>
          <button type="button" onClick={excluir} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold">Confirmar exclusão</button>
          <button type="button" onClick={() => setConfirmar(false)} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold">Não</button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirmar(true)} className="rounded-lg border border-rose-500/50 px-3 py-1.5 text-xs font-bold text-rose-300">Excluir</button>
      )}
      {estado && <span className="w-full text-[11px] text-slate-300">{estado}</span>}
    </div>
  );
};

/** Inclui uma entrada/saída que não foi apontada (ex.: alguém que trabalhou em outro dia). */
const NovaSessaoMaster: React.FC<{ processoId: string; padrao: string; motivo: string; motivoOk: boolean; onIncluido: () => void }> = ({
  processoId, padrao, motivo, motivoOk, onIncluido,
}) => {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [funcao, setFuncao] = useState<string>(FUNCAO_PADRAO);
  const [inicio, setInicio] = useState(paraInput(padrao));
  const [fim, setFim] = useState('');
  const [almoco, setAlmoco] = useState('0');
  const [parada, setParada] = useState('');
  const [estado, setEstado] = useState<string | null>(null);

  const incluir = async () => {
    if (!motivoOk) { setEstado('Escreva o motivo acima.'); return; }
    if (nome.trim().length < 2 || !inicio) { setEstado('Informe o colaborador e a entrada.'); return; }
    try {
      await api.post(`/processos-admin/${encodeURIComponent(processoId)}/sessoes`, {
        motivo: motivo.trim(), colaborador: rotuloComFuncao(nome, funcao), inicio: deInput(inicio), fim: deInput(fim), desconto_almoco_min: Number(almoco) || 0,
        motivo_parada: parada.trim() || null,
      });
      setEstado('Incluído.');
      setNome(''); setFim(''); setParada('');
      onIncluido();
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'Falha.');
    }
  };

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/10">
        <UserPlus className="h-4 w-4" /> Incluir entrada de colaborador (outro dia ou esquecida)
      </button>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-2">
      <label className="min-w-[180px] flex-1"><span className={rotulo}>Colaborador</span><input className={campo} value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome" /></label>
      <SeletorFuncao valor={funcao} onChange={setFuncao} />
      <label><span className={rotulo}>Entrada (dia e hora)</span><input type="datetime-local" step={1} className={campo} value={inicio} onChange={e => setInicio(e.target.value)} /></label>
      <label><span className={rotulo}>Saída (dia e hora)</span><input type="datetime-local" step={1} className={campo} value={fim} onChange={e => setFim(e.target.value)} /></label>
      <label className="min-w-[160px]"><span className={rotulo}>Motivo da parada</span><input className={campo} value={parada} onChange={e => setParada(e.target.value)} placeholder="sem parada" /></label>
      <label className="w-24"><span className={rotulo}>Almoço (min)</span><input className={campo} inputMode="numeric" value={almoco} onChange={e => setAlmoco(e.target.value)} /></label>
      <button type="button" onClick={incluir} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold hover:bg-emerald-600">Incluir</button>
      <button type="button" onClick={() => setAberto(false)} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold">Cancelar</button>
      {estado && <span className="w-full text-[11px] text-slate-300">{estado}</span>}
    </div>
  );
};

/** "João (Empilhadeirista)" → "João". Só tira o parêntese quando ele é uma função conhecida. */
const nomeSemFuncao = (nome: string) => {
  const m = /\s*\(([^)]+)\)\s*$/.exec(nome);
  const ehFuncao = m && FUNCOES_OPERACIONAIS.some(f => f.toLowerCase() === m[1].trim().toLowerCase());
  return (ehFuncao ? nome.slice(0, m.index) : nome).trim();
};

const SeletorFuncao: React.FC<{ valor: string; onChange: (v: string) => void }> = ({ valor, onChange }) => (
  <label><span className={rotulo}>Função</span>
    <select className={campo} value={valor} onChange={e => onChange(e.target.value)}>
      {FUNCOES_OPERACIONAIS.map(f => <option key={f}>{f}</option>)}
    </select>
  </label>
);
