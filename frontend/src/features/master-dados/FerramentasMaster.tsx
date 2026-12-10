/**
 * <FerramentasMaster aba="..." /> — barra "Editar / Excluir (Master)" que aparece
 * no topo de cada aba, só para o usuário Master. Isolada: conversa apenas com
 * /api/master-dados e /api/processos-admin (que já existe).
 */
import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, ChevronDown, ChevronUp, Pencil, RefreshCw, Save, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import { CorrecaoProcessosMaster } from '../correcao-processos/CorrecaoProcessosMaster';

type Tipo = 'texto' | 'numero' | 'simnao' | 'datahora' | 'status';
interface Campo { chave: string; rotulo: string; tipo: Tipo; }
interface Entidade { id: string; titulo: string; campos: Campo[]; resumo?: (r: any) => string; }

const ENTIDADES: Record<string, Entidade> = {
  colaboradores: { id: 'colaboradores', titulo: 'Colaboradores', campos: [
    { chave: 'nome', rotulo: 'Nome', tipo: 'texto' }, { chave: 'matricula', rotulo: 'Matrícula', tipo: 'texto' },
    { chave: 'cargo', rotulo: 'Cargo', tipo: 'texto' }, { chave: 'turno', rotulo: 'Turno', tipo: 'texto' },
    { chave: 'ativo', rotulo: 'Ativo', tipo: 'simnao' }] },
  maquinas: { id: 'maquinas', titulo: 'Máquinas', campos: [
    { chave: 'codigo', rotulo: 'Código', tipo: 'texto' }, { chave: 'nome', rotulo: 'Nome', tipo: 'texto' },
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'texto' }, { chave: 'ativo', rotulo: 'Ativo', tipo: 'simnao' }] },
  ruas: { id: 'ruas', titulo: 'Ruas (cadastro)', campos: [
    { chave: 'codigo', rotulo: 'Código', tipo: 'texto' }, { chave: 'nome', rotulo: 'Nome', tipo: 'texto' },
    { chave: 'setor', rotulo: 'Setor', tipo: 'texto' }, { chave: 'ativo', rotulo: 'Ativo', tipo: 'simnao' }] },
  atividades: { id: 'atividades', titulo: 'Atividades', campos: [
    { chave: 'codigo', rotulo: 'Código', tipo: 'texto' }, { chave: 'nome', rotulo: 'Nome', tipo: 'texto' },
    { chave: 'unidadeMedida', rotulo: 'Unidade', tipo: 'texto' }, { chave: 'metaPorHH', rotulo: 'Meta/HH', tipo: 'numero' },
    { chave: 'ativo', rotulo: 'Ativo', tipo: 'simnao' }] },
  apontamentos: { id: 'apontamentos', titulo: 'Apontamentos', campos: [
    { chave: 'inicio', rotulo: 'Início', tipo: 'datahora' }, { chave: 'fim', rotulo: 'Fim', tipo: 'datahora' },
    { chave: 'almocoDeduzidoMin', rotulo: 'Almoço (min)', tipo: 'numero' }, { chave: 'quantidade', rotulo: 'Quantidade', tipo: 'numero' },
    { chave: 'status', rotulo: 'Status', tipo: 'status' }, { chave: 'observacao', rotulo: 'Observação', tipo: 'texto' }],
    resumo: r => `${r.colaborador?.nome ?? '—'} · Rua ${r.rua?.codigo ?? '—'} · ${r.atividade?.nome ?? ''}` },
};

/** Quais ferramentas aparecem em cada aba do menu. */
const POR_ABA: Record<string, string[]> = {
  // Iniciar Processo é só para lançar: a lista de processos para corrigir fica no Início (e em Ruas Finalizadas, dentro de cada processo).
  inicio: ['processos'],
  // BI Executivo: a correção de processos fica no quadro "Processos e colaboradores".
  patio: ['apontamentos'], importacao: ['apontamentos'],
  maquinas: ['maquinas'], cadastros: ['colaboradores', 'maquinas', 'ruas', 'atividades'],
  gestao: ['colaboradores', 'apontamentos'],
};

const campoCss = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white';
const pad = (n: number) => String(n).padStart(2, '0');
const paraInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const mostrar = (c: Campo, v: any) =>
  c.tipo === 'simnao' ? (v ? 'Sim' : 'Não')
    : c.tipo === 'datahora' ? (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—')
    : v === null || v === undefined || v === '' ? '—' : String(v);

function pedirMotivo(acao: string): string | null {
  const m = window.prompt(`Motivo para ${acao} (obrigatório, mín. 5 letras):`);
  if (m === null) return null;
  if (m.trim().length < 5) { window.alert('Motivo muito curto. Nada foi alterado.'); return null; }
  return m.trim();
}

export const FerramentasMaster: React.FC<{ aba: string }> = ({ aba }) => {
  const ferramentas = POR_ABA[aba];
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState<string | null>(null);
  if (!ferramentas) return null;
  const sel = atual && ferramentas.includes(atual) ? atual : ferramentas[0];

  return (
    <section className="mb-4 rounded-2xl border border-rose-500/40 bg-slate-950/90 text-white shadow-xl">
      <button type="button" onClick={() => setAberto(a => !a)} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <span className="flex items-center gap-2 text-sm font-black">
          <ShieldAlert className="h-5 w-5 text-rose-400" /> Editar / Excluir dados desta aba (somente Master)
        </span>
        {aberto ? <ChevronUp className="h-5 w-5 text-slate-400" /> : <ChevronDown className="h-5 w-5 text-slate-400" />}
      </button>
      {aberto && (
        <div className="space-y-3 border-t border-slate-800 p-4">
          {ferramentas.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {ferramentas.map(f => (
                <button key={f} type="button" onClick={() => setAtual(f)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black ${f === sel ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}`}>
                  {f === 'processos' ? 'Processos' : ENTIDADES[f].titulo}
                </button>
              ))}
            </div>
          )}
          {sel === 'processos' ? <CorrecaoProcessosMaster /> : <TabelaMaster key={sel} ent={ENTIDADES[sel]} />}
        </div>
      )}
    </section>
  );
};

const TabelaMaster: React.FC<{ ent: Entidade }> = ({ ent }) => {
  const [itens, setItens] = useState<any[]>([]);
  const [busca, setBusca] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});

  const carregar = async () => {
    setCarregando(true); setErro(null);
    try { setItens(await api.get<any[]>(`/master-dados/${ent.id}?busca=${encodeURIComponent(busca)}`)); }
    catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  };
  useEffect(() => { void carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const abrirEdicao = (r: any) => {
    setEditando(r.id);
    setForm(Object.fromEntries(ent.campos.map(c => [c.chave, c.tipo === 'datahora' ? paraInput(r[c.chave]) : r[c.chave] ?? ''])));
  };

  const salvar = async (r: any) => {
    const motivo = pedirMotivo('editar'); if (!motivo) return;
    const dados: Record<string, unknown> = { motivo };
    for (const c of ent.campos) {
      const v = form[c.chave];
      const original = c.tipo === 'datahora' ? paraInput(r[c.chave]) : r[c.chave] ?? '';
      if (v === original) continue;
      dados[c.chave] = c.tipo === 'numero' ? Number(v)
        : c.tipo === 'simnao' ? v === true || v === 'true'
        : c.tipo === 'datahora' ? (v ? new Date(v).toISOString() : null)
        : c.chave === 'observacao' && v === '' ? null : v;
    }
    if (Object.keys(dados).length === 1) { setEditando(null); return; }
    try {
      await api.patch(`/master-dados/${ent.id}/${r.id}`, dados);
      setEditando(null); setAviso('Alteração salva e registrada na auditoria.'); await carregar();
    } catch (e) { setErro((e as Error).message); }
  };

  const alternarAtivo = async (r: any) => {
    const motivo = pedirMotivo(r.ativo ? 'desativar' : 'reativar'); if (!motivo) return;
    try { await api.patch(`/master-dados/${ent.id}/${r.id}`, { motivo, ativo: !r.ativo }); await carregar(); }
    catch (e) { setErro((e as Error).message); }
  };

  const excluir = async (r: any) => {
    if (!window.confirm('Excluir este registro? Não tem como desfazer.')) return;
    const motivo = pedirMotivo('excluir'); if (!motivo) return;
    try {
      await api.del(`/master-dados/${ent.id}/${r.id}?motivo=${encodeURIComponent(motivo)}`);
      setAviso('Registro excluído (fica registrado na auditoria).'); await carregar();
    } catch (e) { setErro((e as Error).message); }
  };

  const temAtivo = ent.campos.some(c => c.chave === 'ativo');

  return (
    <div className="space-y-3">
      <form onSubmit={e => { e.preventDefault(); void carregar(); }} className="flex flex-wrap gap-2">
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder={`Buscar em ${ent.titulo.toLowerCase()}...`} className={`${campoCss} max-w-xs`} />
        <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black"><Search className="h-4 w-4" /> Buscar</button>
        <button type="button" onClick={() => void carregar()} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} /> Atualizar</button>
        <span className="self-center text-xs text-slate-400">{itens.length} registro(s){itens.length >= 300 ? ' (mostrando os 300 primeiros — use a busca)' : ''}</span>
      </form>
      {erro && <p className="flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-200">{erro}<button type="button" onClick={() => setErro(null)}><X className="h-4 w-4" /></button></p>}
      {aviso && <p className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2 text-xs text-emerald-200"><span className="flex items-center gap-1"><CheckCircle2 className="h-4 w-4" />{aviso}</span><button type="button" onClick={() => setAviso(null)}><X className="h-4 w-4" /></button></p>}

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-xs">
          <thead className="bg-slate-900 text-xs uppercase text-slate-400">
            <tr>
              {ent.resumo && <th className="px-2 py-2 text-left">Registro</th>}
              {ent.campos.map(c => <th key={c.chave} className="px-2 py-2 text-left">{c.rotulo}</th>)}
              <th className="px-2 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {itens.map(r => (
              <tr key={r.id} className="border-t border-slate-800/70 align-top">
                {ent.resumo && <td className="px-2 py-2 font-bold">{ent.resumo(r)}</td>}
                {ent.campos.map(c => (
                  <td key={c.chave} className="px-2 py-2">
                    {editando === r.id ? (
                      c.tipo === 'simnao' ? (
                        <select value={String(form[c.chave])} onChange={e => setForm(f => ({ ...f, [c.chave]: e.target.value === 'true' }))} className={campoCss}>
                          <option value="true">Sim</option><option value="false">Não</option>
                        </select>
                      ) : c.tipo === 'status' ? (
                        <select value={form[c.chave]} onChange={e => setForm(f => ({ ...f, [c.chave]: e.target.value }))} className={campoCss}>
                          <option value="EM_ANDAMENTO">Em andamento</option><option value="CONCLUIDO">Concluído</option><option value="CANCELADO">Cancelado</option>
                        </select>
                      ) : (
                        <input type={c.tipo === 'numero' ? 'number' : c.tipo === 'datahora' ? 'datetime-local' : 'text'} value={form[c.chave]}
                          onChange={e => setForm(f => ({ ...f, [c.chave]: e.target.value }))} className={campoCss} />
                      )
                    ) : <span className={c.chave === 'ativo' && !r.ativo ? 'text-rose-300' : ''}>{mostrar(c, r[c.chave])}</span>}
                  </td>
                ))}
                <td className="whitespace-nowrap px-2 py-2 text-right">
                  {editando === r.id ? (
                    <>
                      <button type="button" onClick={() => void salvar(r)} className="mr-1 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 font-black"><Save className="h-3.5 w-3.5" /> Salvar</button>
                      <button type="button" onClick={() => setEditando(null)} className="rounded-lg bg-slate-800 px-2 py-1 font-bold">Cancelar</button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => abrirEdicao(r)} className="mr-1 inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2 py-1 font-bold"><Pencil className="h-3.5 w-3.5" /> Editar</button>
                      {temAtivo && (
                        <button type="button" onClick={() => void alternarAtivo(r)} className="mr-1 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2 py-1 font-bold"><Ban className="h-3.5 w-3.5" /> {r.ativo ? 'Desativar' : 'Reativar'}</button>
                      )}
                      <button type="button" onClick={() => void excluir(r)} className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2 py-1 font-bold"><Trash2 className="h-3.5 w-3.5" /> Excluir</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!itens.length && !carregando && (
              <tr><td colSpan={ent.campos.length + 2} className="px-2 py-6 text-center text-slate-500">Nenhum registro.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
