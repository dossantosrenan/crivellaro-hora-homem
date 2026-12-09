/**
 * <MonteUmidade tipo="MONTE" | "UMIDADE" /> — abas "Monte" e "Umidade" do Iniciar Processo
 * (o mesmo formulário para os dois; cada um tem os seus registros).
 *
 * Registro de processos e pesagem para auditoria (mesmas colunas da planilha
 * "Separação Auditoria"): cliente, processo, caçamba, material, peso, rua,
 * molhado, operadores, início, fim e almoço. Calcula tempo líquido, hora-homem
 * e kg/HH, e mostra o resumo do mês por cliente e por material.
 *
 * Gravado no servidor (/api/operations/monte-umidade). O Master edita e exclui
 * qualquer registro; os demais editam só o que eles mesmos lançaram.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Droplets, Download, Mountain, Loader2, Pencil, RefreshCw, Save, Scale, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../../api/client';
import { useTodosClientes } from '../clientes/useClientesCadastrados';
import { MATERIAIS_MONTE } from './materiaisMonte';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { RUAS_PRODUCAO } from '../ruas/ruas';
import {
  RegistroMonteUmidade, horaHomem, kgPorHH, mesLocal, minutosLiquidos, operadoresDe, qtdOperadores, resumirPor, totais,
} from './monteUmidadeEngine';

const API = '/operations/monte-umidade';
export type TipoMonteUmidade = 'MONTE' | 'UMIDADE';
const TITULO: Record<TipoMonteUmidade, string> = { MONTE: 'Monte', UMIDADE: 'Umidade' };

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400';
const rotulo = 'mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400';

const p2 = (n: number) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const mesAtual = () => hojeISO().slice(0, 7);
const agoraHMS = () => new Date().toTimeString().slice(0, 8);
const diaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const horaLocal = (iso: string) => new Date(iso).toTimeString().slice(0, 8);
const diaBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const kg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hm = (min: number) => `${Math.floor(min / 60)}h ${p2(Math.round(min % 60))}m`;
const pct = (n: number) => `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const comSegundos = (h: string) => (h.length === 5 ? `${h}:00` : h);

interface Formulario {
  tipo: TipoMonteUmidade;
  cliente: string; numeroProcesso: string; cacamba: string; material: string; pesoKg: string; rua: string; molhado: boolean;
  operadores: string[]; dataInicio: string; horaInicio: string; dataFim: string; horaFim: string;
  almocoMin: string; galpao: string; observacao: string;
}

const vazio = (tipo: TipoMonteUmidade, galpao?: string): Formulario => ({
  tipo,
  cliente: '', numeroProcesso: '', cacamba: '', material: 'PAPELÃO', pesoKg: '', rua: '', molhado: false,
  operadores: [''], dataInicio: hojeISO(), horaInicio: agoraHMS(), dataFim: '', horaFim: '',
  almocoMin: '0', galpao: galpao && (GALPOES as readonly string[]).includes(galpao) ? galpao : '', observacao: '',
});

function paraFormulario(r: RegistroMonteUmidade): Formulario {
  return {
    tipo: r.tipo === 'UMIDADE' ? 'UMIDADE' : 'MONTE',
    cliente: r.cliente, numeroProcesso: r.numeroProcesso, cacamba: r.cacamba, material: r.material, pesoKg: String(r.pesoKg),
    rua: r.rua, molhado: r.molhado, operadores: operadoresDe(r).length ? operadoresDe(r) : [''],
    dataInicio: diaLocal(r.inicio), horaInicio: horaLocal(r.inicio),
    dataFim: r.fim ? diaLocal(r.fim) : '', horaFim: r.fim ? horaLocal(r.fim) : '',
    almocoMin: String(r.almocoMin ?? 0), galpao: r.galpao ?? '', observacao: r.observacao ?? '',
  };
}

function montarCorpo(f: Formulario): { corpo?: Record<string, unknown>; erro?: string } {
  if (f.cliente.trim().length < 2) return { erro: 'Informe o cliente.' };
  if (!f.numeroProcesso.trim()) return { erro: 'Informe o nº do processo.' };
  if (!f.cacamba.trim()) return { erro: 'Informe a caçamba.' };
  if (!f.material.trim()) return { erro: 'Informe o material.' };
  const peso = Number(f.pesoKg.replace(',', '.'));
  if (!Number.isFinite(peso) || peso < 0) return { erro: 'Peso inválido.' };
  if (!f.dataInicio || !f.horaInicio) return { erro: 'Informe a data e a hora de início.' };
  const inicio = new Date(`${f.dataInicio}T${comSegundos(f.horaInicio)}`);
  if (Number.isNaN(inicio.getTime())) return { erro: 'Data/hora de início inválida.' };
  let fim: Date | null = null;
  if (f.horaFim) {
    fim = new Date(`${f.dataFim || f.dataInicio}T${comSegundos(f.horaFim)}`);
    if (Number.isNaN(fim.getTime())) return { erro: 'Data/hora de fim inválida.' };
    if (fim <= inicio) return { erro: 'O fim precisa ser depois do início.' };
  }
  const almoco = Math.round(Number(f.almocoMin || 0));
  if (!Number.isFinite(almoco) || almoco < 0) return { erro: 'Almoço inválido (em minutos).' };
  return {
    corpo: {
      tipo: f.tipo, cliente: f.cliente.trim().toUpperCase(), numeroProcesso: f.numeroProcesso.trim(), cacamba: f.cacamba.trim(),
      material: f.material.trim().toUpperCase(), pesoKg: peso, rua: f.rua.trim(), molhado: f.molhado,
      operadores: f.operadores.map(n => n.replace(/\s+/g, ' ').trim()).filter(Boolean),
      inicio: inicio.toISOString(), fim: fim ? fim.toISOString() : null, almocoMin: almoco,
      galpao: f.galpao || null, observacao: f.observacao.trim() || null,
    },
  };
}

interface Props { tipo: TipoMonteUmidade; usuario: string; perfil: string; galpaoPadrao?: string; }

export const MonteUmidade: React.FC<Props> = ({ tipo, usuario, perfil, galpaoPadrao }) => {
  const titulo = TITULO[tipo];
  const LISTA_CLIENTES = `${tipo}-clientes`;
  const LISTA_MATERIAIS = `${tipo}-materiais`;
  const LISTA_RUAS = `${tipo}-ruas`;
  const Icone = tipo === 'MONTE' ? Mountain : Droplets;
  const master = perfil === 'Master';
  const clientes = useTodosClientes();
  const [mes, setMes] = useState(mesAtual);
  const [registros, setRegistros] = useState<RegistroMonteUmidade[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [form, setForm] = useState<Formulario>(() => vazio(tipo, galpaoPadrao));
  const [editando, setEditando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const lista = await api.get<RegistroMonteUmidade[]>(`${API}?mes=${mes}&tipo=${tipo}`);
      setRegistros(lista.filter(r => mesLocal(r.inicio) === mes));
      setErroLista(null);
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : 'Não foi possível carregar os registros.');
    } finally {
      setCarregando(false);
    }
  }, [mes, tipo]);

  useEffect(() => { carregar(); }, [carregar]);

  const set = <K extends keyof Formulario>(k: K, v: Formulario[K]) => setForm(f => ({ ...f, [k]: v }));
  const podeEditar = (r: RegistroMonteUmidade) => master || r.criadoPor === usuario;

  const cancelar = () => { setEditando(null); setForm(vazio(tipo, galpaoPadrao)); setErro(null); };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const { corpo, erro: erroForm } = montarCorpo(form);
    if (!corpo) { setErro(erroForm ?? 'Confira os dados.'); return; }
    setSalvando(true); setErro(null);
    try {
      if (editando) await api.put(`${API}/${editando}`, corpo);
      else await api.post(API, corpo);
      setAviso(editando
        ? (corpo.tipo !== tipo ? `Registro movido para ${TITULO[corpo.tipo as TipoMonteUmidade]}.` : 'Registro atualizado.')
        : 'Registro lançado.');
      window.setTimeout(() => setAviso(null), 4000);
      cancelar();
      await carregar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  const editar = (r: RegistroMonteUmidade) => {
    setEditando(r.id); setForm(paraFormulario(r)); setErro(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const excluir = async (r: RegistroMonteUmidade) => {
    if (!window.confirm(`Excluir o registro do processo ${r.numeroProcesso} (${r.cliente})?`)) return;
    try {
      await api.del(`${API}/${r.id}`);
      if (editando === r.id) cancelar();
      await carregar();
    } catch (err) {
      setErroLista(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  };

  const t = useMemo(() => totais(registros), [registros]);
  const porCliente = useMemo(() => resumirPor(registros, 'cliente'), [registros]);
  const porMaterial = useMemo(() => resumirPor(registros, 'material'), [registros]);

  const exportar = () => {
    const linhas = registros.map(r => {
      const min = minutosLiquidos(r);
      const hh = horaHomem(r);
      const prod = kgPorHH(r);
      return {
        'Cliente': r.cliente, 'Processo': r.numeroProcesso, 'Caçamba': r.cacamba, 'Material': r.material, 'Peso (kg)': r.pesoKg,
        'Rua': r.rua, 'Molhado': r.molhado ? 'Sim' : 'Não', 'Operadores': operadoresDe(r).join(' / '), 'Qtd. operadores': qtdOperadores(r),
        'Data início': diaBR(r.inicio), 'Hora início': horaBR(r.inicio), 'Data fim': r.fim ? diaBR(r.fim) : '',
        'Hora fim': r.fim ? horaBR(r.fim) : '', 'Almoço (min)': r.almocoMin, 'Tempo líquido (h)': min === null ? '' : +(min / 60).toFixed(2),
        'Hora-homem': hh === null ? '' : +hh.toFixed(2), 'kg/HH': prod === null ? '' : +prod.toFixed(1), 'Galpão': r.galpao ?? '',
        'Observação': r.observacao ?? '', 'Lançado por': r.criadoPor,
      };
    });
    const resumo = (lista: typeof porCliente, nome: string) => [
      ...lista.map(l => ({ [nome]: l.chave, 'Qtd. processos': l.qtd, 'Peso total (kg)': l.pesoKg, '% do peso': +(l.pct * 100).toFixed(1) })),
      { [nome]: 'TOTAL', 'Qtd. processos': t.registros, 'Peso total (kg)': t.pesoKg, '% do peso': t.pesoKg > 0 ? 100 : 0 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Separação Auditoria');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo(porCliente, 'Cliente')), 'Resumo por Cliente');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo(porMaterial, 'Material')), 'Resumo por Material');
    XLSX.writeFile(wb, `${titulo}_${mes}.xlsx`);
  };

  const cartoes = [
    { titulo: 'Processos', valor: String(t.registros), detalhe: t.emAberto ? `${t.emAberto} sem hora de fim` : 'todos com fim' },
    { titulo: 'Peso total', valor: `${kg(t.pesoKg)} kg`, detalhe: 'soma do mês' },
    { titulo: 'Molhados', valor: String(t.molhados), detalhe: `${kg(t.pesoMolhadoKg)} kg` },
    { titulo: 'Hora-homem', valor: t.hh.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), detalhe: 'horas × operadores' },
    { titulo: 'Produtividade', valor: t.kgPorHH === null ? '—' : `${kg(t.kgPorHH)} kg/HH`, detalhe: 'peso ÷ hora-homem' },
  ];

  return (
    <section className="rounded-2xl border border-cyan-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5 space-y-5">
      <datalist id={LISTA_CLIENTES}>{clientes.map(c => <option key={c} value={c} />)}</datalist>
      <datalist id={LISTA_MATERIAIS}>{MATERIAIS_MONTE.map(m => <option key={m} value={m} />)}</datalist>
      <datalist id={LISTA_RUAS}>{RUAS_PRODUCAO.map(r => <option key={r} value={r} />)}</datalist>

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <Icone className="h-5 w-5 text-cyan-400" /> {titulo}
          </h2>
          <p className="text-xs text-slate-400">
            {titulo}: registro de processos e pesagem para auditoria. Informe os dados da caçamba, se o material está molhado,
            os operadores e os horários. O tempo líquido desconta o almoço; a hora-homem é o tempo líquido vezes o número de operadores.
          </p>
        </div>
      </div>

      <form onSubmit={salvar} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-cyan-200">{editando ? 'Editar registro' : 'Novo registro'}</h3>
          {editando && (
            <button type="button" onClick={cancelar} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-800">
              <X className="h-3.5 w-3.5" /> Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {editando && (
            <div className="col-span-2 md:col-span-4">
              <label className={rotulo}>Processo (mude para mover o registro de aba)</label>
              <div className="grid grid-cols-2 gap-1 md:w-1/2">
                {(['MONTE', 'UMIDADE'] as TipoMonteUmidade[]).map(t => (
                  <button key={t} type="button" onClick={() => set('tipo', t)}
                    className={`rounded-lg border px-2 py-2 text-xs font-bold ${form.tipo === t
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 bg-slate-950 text-slate-400'}`}>
                    {TITULO[t]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="col-span-2">
            <label className={rotulo}>Cliente</label>
            <input list={LISTA_CLIENTES} value={form.cliente} onChange={e => set('cliente', e.target.value)} placeholder="Ex: UNILEVER VINHEDO" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Nº processo</label>
            <input value={form.numeroProcesso} onChange={e => set('numeroProcesso', e.target.value)} inputMode="numeric" placeholder="Ex: 215669" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Caçamba</label>
            <input value={form.cacamba} onChange={e => set('cacamba', e.target.value)} placeholder="Ex: 023" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Material</label>
            <input list={LISTA_MATERIAIS} value={form.material} onChange={e => set('material', e.target.value)} className={campo} />
          </div>
          <div>
            <label className={rotulo}>Peso (kg)</label>
            <input value={form.pesoKg} onChange={e => set('pesoKg', e.target.value)} inputMode="decimal" placeholder="Ex: 4250" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Rua</label>
            <input list={LISTA_RUAS} value={form.rua} onChange={e => set('rua', e.target.value)} placeholder="Ex: 2.02/01" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Molhado</label>
            <div className="grid grid-cols-2 gap-1">
              {[false, true].map(v => (
                <button key={String(v)} type="button" onClick={() => set('molhado', v)}
                  className={`rounded-lg border px-2 py-2 text-xs font-bold ${form.molhado === v
                    ? (v ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-emerald-400 bg-emerald-500/15 text-emerald-200')
                    : 'border-slate-700 bg-slate-950 text-slate-400'}`}>
                  {v ? 'Sim' : 'Não'}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-2 md:col-span-4">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className={`${rotulo} mb-0`}>Operadores ({form.operadores.filter(n => n.trim()).length})</label>
              <button type="button" onClick={() => set('operadores', [...form.operadores, ''])}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold hover:bg-emerald-500">
                <UserPlus className="h-4 w-4" /> Adicionar operador
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {form.operadores.map((nome, i) => (
                <div key={i} className="flex gap-1">
                  <input list={LISTA_COLABORADORES_ID} value={nome}
                    onChange={e => set('operadores', form.operadores.map((n, j) => (j === i ? e.target.value : n)))}
                    placeholder={i === 0 ? 'Nome do operador (busque ou digite)' : `Operador ${i + 1}`} className={campo} />
                  {form.operadores.length > 1 && (
                    <button type="button" title="Remover operador"
                      onClick={() => set('operadores', form.operadores.filter((_, j) => j !== i))}
                      className="shrink-0 rounded-lg border border-slate-700 px-2 text-slate-400 hover:border-rose-400 hover:text-rose-300">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div>
            <label className={rotulo}>Data de início</label>
            <input type="date" value={form.dataInicio} onChange={e => set('dataInicio', e.target.value)} className={campo} />
          </div>
          <div>
            <label className={rotulo}>Hora de início</label>
            <input type="time" step={1} value={form.horaInicio} onChange={e => set('horaInicio', e.target.value)} className={campo} />
          </div>
          <div>
            <label className={rotulo}>Data de fim</label>
            <input type="date" value={form.dataFim} onChange={e => set('dataFim', e.target.value)} className={campo} />
          </div>
          <div>
            <label className={rotulo}>Hora de fim</label>
            <div className="flex gap-1">
              <input type="time" step={1} value={form.horaFim} onChange={e => set('horaFim', e.target.value)} className={campo} />
              <button type="button" title="Agora" onClick={() => setForm(f => ({ ...f, dataFim: hojeISO(), horaFim: agoraHMS() }))}
                className="shrink-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-[10px] font-bold text-slate-300 hover:border-cyan-400">
                Agora
              </button>
            </div>
          </div>
          <div>
            <label className={rotulo}>Almoço (min)</label>
            <input value={form.almocoMin} onChange={e => set('almocoMin', e.target.value)} inputMode="numeric" className={campo} />
          </div>
          <div>
            <label className={rotulo}>Galpão</label>
            <select value={form.galpao} onChange={e => set('galpao', e.target.value)} className={campo}>
              <option value="">—</option>
              {GALPOES.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className={rotulo}>Observação</label>
            <input value={form.observacao} onChange={e => set('observacao', e.target.value)} placeholder="Opcional" className={campo} />
          </div>
        </div>
        <p className="text-[11px] text-slate-500">Sem hora de fim, o registro fica em aberto e pode ser completado depois. Data de fim vazia = mesmo dia do início.</p>

        {erro && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{erro}</p>}
        {aviso && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">{aviso}</p>}

        <div className="flex justify-end">
          <button type="submit" disabled={salvando}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-60">
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editando ? 'Salvar alterações' : 'Lançar registro'}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label className={rotulo}>Mês/ano</label>
          <input type="month" value={mes} onChange={e => e.target.value && setMes(e.target.value)} className={`${campo} w-40`} />
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-[11px] font-bold text-slate-300 hover:bg-slate-800">
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? 'animate-spin' : ''}`} /> Atualizar
          </button>
          <button type="button" onClick={exportar} disabled={!registros.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-2 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Exportar para Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cartoes.map(c => (
          <div key={c.titulo} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{c.titulo}</p>
            <p className="text-lg font-black text-white">{c.valor}</p>
            <p className="text-[11px] text-slate-500">{c.detalhe}</p>
          </div>
        ))}
      </div>

      {erroLista && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{erroLista}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[1100px] text-left text-[11px]">
          <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
            <tr>
              {['Cliente', 'Processo', 'Caçamba', 'Material', 'Peso (kg)', 'Rua', 'Molhado', 'Operadores', 'Início', 'Fim', 'Almoço', 'Tempo líquido', 'HH', 'kg/HH', ''].map(h => (
                <th key={h} className="px-2 py-2 font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {carregando && !registros.length ? (
              <tr><td colSpan={15} className="px-2 py-6 text-center text-slate-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></td></tr>
            ) : !registros.length ? (
              <tr><td colSpan={15} className="px-2 py-6 text-center text-slate-500">Nenhum registro neste mês.</td></tr>
            ) : registros.map(r => {
              const min = minutosLiquidos(r);
              const hh = horaHomem(r);
              const prod = kgPorHH(r);
              return (
                <tr key={r.id} className={editando === r.id ? 'bg-cyan-500/10' : 'hover:bg-slate-900/60'}>
                  <td className="px-2 py-1.5 font-semibold text-white">{r.cliente}</td>
                  <td className="px-2 py-1.5">{r.numeroProcesso}</td>
                  <td className="px-2 py-1.5">{r.cacamba}</td>
                  <td className="px-2 py-1.5">{r.material}</td>
                  <td className="px-2 py-1.5 font-bold">{kg(r.pesoKg)}</td>
                  <td className="px-2 py-1.5">{r.rua || '—'}</td>
                  <td className="px-2 py-1.5">{r.molhado ? <span className="font-bold text-cyan-300">Sim</span> : 'Não'}</td>
                  <td className="px-2 py-1.5">{operadoresDe(r).join(' / ') || '—'}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{diaBR(r.inicio)} {horaBR(r.inicio)}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{r.fim ? `${diaBR(r.fim)} ${horaBR(r.fim)}` : <span className="text-amber-300">em aberto</span>}</td>
                  <td className="px-2 py-1.5">{r.almocoMin ? `${r.almocoMin} min` : '—'}</td>
                  <td className="px-2 py-1.5">{min === null ? '—' : hm(min)}</td>
                  <td className="px-2 py-1.5">{hh === null ? '—' : hh.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}{hh !== null && qtdOperadores(r) === 0 ? ' (sem operador)' : ''}</td>
                  <td className="px-2 py-1.5">{prod === null ? '—' : kg(prod)}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex justify-end gap-1">
                      {podeEditar(r) && (
                        <button type="button" title="Editar" onClick={() => editar(r)} className="rounded-md border border-slate-700 p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-200">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {master && (
                        <button type="button" title="Excluir" onClick={() => excluir(r)} className="rounded-md border border-slate-700 p-1 text-slate-300 hover:border-rose-400 hover:text-rose-300">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {registros.length > 0 && (
            <tfoot className="bg-slate-900 text-[11px] font-black text-white">
              <tr>
                <td className="px-2 py-2">TOTAL GERAL</td>
                <td className="px-2 py-2">{t.registros}</td>
                <td colSpan={2} />
                <td className="px-2 py-2">{kg(t.pesoKg)}</td>
                <td colSpan={7} />
                <td className="px-2 py-2">{t.hh.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td>
                <td className="px-2 py-2">{t.kgPorHH === null ? '—' : kg(t.kgPorHH)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[{ titulo: 'Resumo por cliente', linhas: porCliente }, { titulo: 'Resumo por material', linhas: porMaterial }].map(bloco => (
          <div key={bloco.titulo} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-black text-cyan-200"><Scale className="h-4 w-4" /> {bloco.titulo}</h3>
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] uppercase tracking-wide text-slate-400">
                <tr><th className="py-1">{bloco.titulo.endsWith('cliente') ? 'Cliente' : 'Material'}</th><th className="py-1 text-right">Qtd. processos</th><th className="py-1 text-right">Peso total (kg)</th><th className="py-1 text-right">% do peso</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {bloco.linhas.map(l => (
                  <tr key={l.chave}>
                    <td className="py-1 font-semibold text-white">{l.chave}</td>
                    <td className="py-1 text-right">{l.qtd}</td>
                    <td className="py-1 text-right">{kg(l.pesoKg)}</td>
                    <td className="py-1 text-right">{pct(l.pct)}</td>
                  </tr>
                ))}
                {!bloco.linhas.length && <tr><td colSpan={4} className="py-3 text-center text-slate-500">Sem dados.</td></tr>}
              </tbody>
              {bloco.linhas.length > 0 && (
                <tfoot className="font-black text-white">
                  <tr><td className="pt-2">TOTAL</td><td className="pt-2 text-right">{t.registros}</td><td className="pt-2 text-right">{kg(t.pesoKg)}</td><td className="pt-2 text-right">100%</td></tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
      </div>
    </section>
  );
};
