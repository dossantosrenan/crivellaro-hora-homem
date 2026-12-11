/**
 * <PreencherDadosProcesso /> — último passo do apontador (Renan, 11/12/2026).
 *
 * A rua entra em execução já na aba Colaboradores (Start → galpão → rua → colaboradores), com as
 * horas contando desde o Start, mas SEM os dados do processo. Aqui, no topo do Centro de Operação
 * da rua, o apontador completa o que falta: nº do processo, caçamba, cliente, material, condição
 * e peso. É lançamento (campo vazio), não correção: vale na hora para todos os perfis.
 * O que já estiver preenchido fica como está (corrigir continua pelo "Alterar / Editar").
 */
import React, { useMemo, useState } from 'react';
import { Check, ClipboardEdit, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import type { ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { useTodosClientes } from '../clientes/useClientesCadastrados';
import { normalizarMaterial, useTodosMateriais } from '../monte-umidade/useMateriais';

/** Campos que faltam no processo (vazio = ainda não preenchido). */
export function camposFaltando(p: ProcessoCacamba): string[] {
  const f: string[] = [];
  if (!p.numero_processo?.trim()) f.push('Processo');
  if (!p.cacamba?.trim()) f.push('Caçamba');
  if (!p.cliente_id?.trim()) f.push('Cliente');
  if (!p.material?.trim()) f.push('Material');
  if (!(p.peso_kg > 0)) f.push('Peso');
  return f;
}

const campo = 'w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none';

export const PreencherDadosProcesso: React.FC<{
  processo: ProcessoCacamba;
  onSalvar: (patch: Partial<ProcessoCacamba>) => void;
}> = ({ processo, onSalvar }) => {
  const clientes = useTodosClientes();
  const materiais = useTodosMateriais();
  const vazio = useMemo(() => new Set(camposFaltando(processo)), [processo]);
  const [numero, setNumero] = useState('');
  const [cacamba, setCacamba] = useState('');
  const [cliente, setCliente] = useState('');
  const [material, setMaterial] = useState('');
  const [molhado, setMolhado] = useState<boolean | null>(null);
  const [peso, setPeso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  if (vazio.size === 0) return null;

  const salvar = async () => {
    setErro(null); setOk(null);
    const patch: Partial<ProcessoCacamba> = {};
    if (vazio.has('Processo') && numero.trim()) patch.numero_processo = numero.trim();
    if (vazio.has('Caçamba') && cacamba.trim()) patch.cacamba = cacamba.trim();
    if (vazio.has('Cliente') && cliente.trim()) patch.cliente_id = cliente.trim();
    if (vazio.has('Material') && material.trim()) patch.material = normalizarMaterial(material);
    if (vazio.has('Peso') && peso.trim()) {
      const kg = Number(peso.replace(',', '.'));
      if (!(kg > 0)) { setErro('Peso inválido.'); return; }
      patch.peso_kg = kg;
    }
    if (molhado !== null) patch.molhado = molhado;
    if (!Object.keys(patch).length) { setErro('Preencha pelo menos um campo.'); return; }
    if (patch.numero_processo) {
      setSalvando(true);
      try {
        // Nº do processo nunca repete (nem com finalizado).
        const r = await api.get<{ existe: boolean; mensagem?: string }>(`/operations/numero-processo?numero=${encodeURIComponent(patch.numero_processo)}`);
        if (r.existe) { setErro(r.mensagem ?? 'Esse nº de processo já existe.'); return; }
      } catch { /* sem conexão: segue */ } finally { setSalvando(false); }
    }
    onSalvar(patch);
    setOk('Salvo.');
  };

  const campoDe = ({ nome, children }: { nome: string; children: React.ReactNode }) =>
    vazio.has(nome) ? (
      <label className="block min-w-[140px] flex-1 text-[13px] font-black uppercase tracking-wide text-amber-200">{nome}{children}</label>
    ) : null;

  return (
    <div className="mt-2 space-y-2 rounded-2xl border border-amber-300/60 bg-amber-500/10 p-3">
      <p className="flex items-center gap-2 text-sm font-black text-amber-200">
        <ClipboardEdit className="h-4 w-4" /> Falta preencher: {[...vazio].join(', ')}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {campoDe({ nome: 'Processo', children: <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="Nº" inputMode="numeric" className={`${campo} mt-1`} /> })}
        {campoDe({ nome: 'Caçamba', children: <input value={cacamba} onChange={e => setCacamba(e.target.value)} placeholder="Nº da caçamba" className={`${campo} mt-1`} /> })}
        {campoDe({ nome: 'Cliente', children: <>
          <input value={cliente} onChange={e => setCliente(e.target.value)} list="preencher-clientes" placeholder="Cliente" className={`${campo} mt-1`} />
          <datalist id="preencher-clientes">{clientes.map(c => <option key={c} value={c} />)}</datalist>
        </> })}
        {campoDe({ nome: 'Material', children: <>
          <input value={material} onChange={e => setMaterial(e.target.value)} list="preencher-materiais" placeholder="Material" className={`${campo} mt-1`} />
          <datalist id="preencher-materiais">{materiais.map(m => <option key={m} value={m} />)}</datalist>
        </> })}
        {campoDe({ nome: 'Peso', children: <input value={peso} onChange={e => setPeso(e.target.value)} placeholder="kg" inputMode="decimal" className={`${campo} mt-1`} /> })}
        <div className="flex gap-1.5">
          {[{ v: false, t: 'Seco' }, { v: true, t: 'Molhado' }].map(o => (
            <button key={o.t} type="button" onClick={() => setMolhado(o.v)}
              className={(molhado ?? processo.molhado) === o.v && molhado !== null ? 'botao-principal' : 'botao-secundario'}>{o.t}</button>
          ))}
        </div>
        <button type="button" disabled={salvando} onClick={() => void salvar()} className="botao-principal">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Salvar
        </button>
      </div>
      {erro && <p className="text-sm font-bold text-rose-300">{erro}</p>}
      {ok && <p className="text-sm font-bold text-emerald-300">{ok}</p>}
    </div>
  );
};
