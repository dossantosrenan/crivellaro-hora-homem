/**
 * <CadastrosRapidos /> — aba "Cadastros" do Iniciar Processo (clientes, colaboradores e materiais).
 *
 * Qualquer perfil (inclusive o apontador) cadastra no dia a dia um cliente, um
 * colaborador ou um material novo. O servidor não deixa repetir: se o nome já existe, usa o que
 * já está cadastrado. Os nomes passam a aparecer nas listas de todas as telas.
 * Só o Master remove clientes e materiais cadastrados aqui.
 */
import React, { useMemo, useState } from 'react';
import { Boxes, Building2, CheckCircle2, Loader2, Plus, Search, Trash2, Users } from 'lucide-react';
import { api } from '../../api/client';
import { CLIENTES_OFICIAIS } from '../../services/sessionAllocationEngine';
import { normalizarNomeCliente } from '../clientes/clientes';
import { recarregarClientes, useClientesCadastrados } from '../clientes/useClientesCadastrados';
import { recarregarColaboradores, useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { MATERIAIS_MONTE } from '../monte-umidade/materiaisMonte';
import { normalizarMaterial, recarregarMateriais, useMateriaisCadastrados } from '../monte-umidade/useMateriais';

const API = '/operations/cadastros-rapidos';
const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-violet-400';
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type Resposta = { nome: string; jaExistia?: boolean };

const Painel: React.FC<{
  titulo: string; icone: React.ElementType; placeholder: string; itens: { chave: string; nome: string; detalhe?: string; remover?: () => void }[];
  onCadastrar: (nome: string) => Promise<Resposta>;
}> = ({ titulo, icone: Icone, placeholder, itens, onCadastrar }) => {
  const [nome, setNome] = useState('');
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const filtrados = useMemo(() => {
    const q = semAcento(busca.trim());
    return q ? itens.filter(i => semAcento(i.nome).includes(q)) : itens;
  }, [busca, itens]);

  const cadastrar = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = nome.replace(/\s+/g, ' ').trim();
    if (n.length < 2) { setMsg({ ok: false, texto: 'Digite o nome completo.' }); return; }
    setSalvando(true); setMsg(null);
    try {
      const r = await onCadastrar(n);
      setMsg({ ok: true, texto: r.jaExistia ? `${r.nome} já estava cadastrado.` : `${r.nome} cadastrado.` });
      setNome('');
    } catch (err) {
      setMsg({ ok: false, texto: err instanceof Error ? err.message : 'Não foi possível cadastrar.' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-black text-violet-200"><Icone className="h-4 w-4" /> {titulo} ({itens.length})</h3>
      <form onSubmit={cadastrar} className="flex gap-2">
        <input value={nome} onChange={e => setNome(e.target.value)} placeholder={placeholder} className={campo} />
        <button type="submit" disabled={salvando}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Cadastrar
        </button>
      </form>
      {msg && (
        <p className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${msg.ok
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
          {msg.ok && <CheckCircle2 className="h-4 w-4" />} {msg.texto}
        </p>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar na lista..." className={`${campo} pl-8`} />
      </div>
      <ul className="max-h-72 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800">
        {filtrados.slice(0, 300).map(i => (
          <li key={i.chave} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
            <span className="text-white">{i.nome}{i.detalhe && <span className="ml-2 text-[10px] text-slate-500">{i.detalhe}</span>}</span>
            {i.remover && (
              <button type="button" title="Remover" onClick={i.remover} className="rounded-md p-1 text-slate-500 hover:text-rose-300">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}
        {!filtrados.length && <li className="px-3 py-3 text-center text-xs text-slate-500">Nada encontrado.</li>}
      </ul>
    </div>
  );
};

export const CadastrosRapidos: React.FC<{ perfil: string }> = ({ perfil }) => {
  const master = perfil === 'Master';
  const clientesCadastrados = useClientesCadastrados();
  const colaboradores = useColaboradoresCadastrados();
  const materiaisCadastrados = useMateriaisCadastrados();

  const itensMateriais = useMemo(() => {
    const padrao = new Set(MATERIAIS_MONTE.map(normalizarMaterial));
    return [
      ...MATERIAIS_MONTE.map(nome => ({ chave: `pd-${nome}`, nome, detalhe: undefined as string | undefined, remover: undefined as (() => void) | undefined })),
      ...materiaisCadastrados
        .filter(m => !padrao.has(normalizarMaterial(m.nome)))
        .map(m => ({
          chave: m.id, nome: m.nome, detalhe: `cadastrado por ${m.criadoPor}`,
          remover: master ? () => {
            if (!window.confirm(`Remover o material ${m.nome} da lista?`)) return;
            api.del(`${API}/materiais/${m.id}`).then(recarregarMateriais).catch(() => undefined);
          } : undefined,
        })),
    ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [materiaisCadastrados, master]);

  const cadastrarMaterial = async (nome: string) => {
    const padrao = MATERIAIS_MONTE.find(m => normalizarMaterial(m) === normalizarMaterial(nome));
    if (padrao) return { nome: padrao, jaExistia: true };
    const r = await api.post<Resposta>(`${API}/materiais`, { nome });
    recarregarMateriais();
    return r;
  };

  const itensClientes = useMemo(() => {
    const oficiais = new Set(CLIENTES_OFICIAIS.map(normalizarNomeCliente));
    const lista = [
      ...CLIENTES_OFICIAIS.map(nome => ({ chave: `of-${nome}`, nome, detalhe: 'oficial' })),
      ...clientesCadastrados
        .filter(c => !oficiais.has(normalizarNomeCliente(c.nome)))
        .map(c => ({
          chave: c.id, nome: c.nome, detalhe: `cadastrado por ${c.criadoPor}`,
          remover: master ? () => {
            if (!window.confirm(`Remover o cliente ${c.nome} da lista?`)) return;
            api.del(`${API}/clientes/${c.id}`).then(recarregarClientes).catch(() => undefined);
          } : undefined,
        })),
    ];
    return lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [clientesCadastrados, master]);

  const itensColaboradores = useMemo(
    () => colaboradores.map(c => ({ chave: c.id, nome: c.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [colaboradores],
  );

  const cadastrarCliente = async (nome: string) => {
    const oficial = CLIENTES_OFICIAIS.find(c => normalizarNomeCliente(c) === normalizarNomeCliente(nome));
    if (oficial) return { nome: oficial, jaExistia: true };
    const r = await api.post<Resposta>(`${API}/clientes`, { nome });
    recarregarClientes();
    return r;
  };

  const cadastrarColaborador = async (nome: string) => {
    const r = await api.post<Resposta>(`${API}/colaboradores`, { nome });
    recarregarColaboradores();
    return r;
  };

  return (
    <section className="rounded-2xl border border-violet-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-black">
          <Users className="h-5 w-5 text-violet-400" /> Cadastros: clientes, colaboradores e materiais
        </h2>
        <p className="text-xs text-slate-400">
          Cadastre aqui um cliente, colaborador ou material que ainda não aparece na lista. Nomes repetidos não são duplicados.
          Depois de cadastrado, o nome aparece para todos nos campos de cliente, de equipe e de material.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Painel titulo="Clientes" icone={Building2} placeholder="Nome do cliente novo" itens={itensClientes} onCadastrar={cadastrarCliente} />
        <Painel titulo="Colaboradores" icone={Users} placeholder="Nome completo do colaborador" itens={itensColaboradores} onCadastrar={cadastrarColaborador} />
        <Painel titulo="Materiais" icone={Boxes} placeholder="Nome do material novo" itens={itensMateriais} onCadastrar={cadastrarMaterial} />
      </div>
    </section>
  );
};
