/**
 * <EditarProcessoMaster /> — botão "Corrigir processo" (todos os perfis desde dez/2026) + janela com controle
 * total do processo aberto: dados do processo (nº, caçamba, cliente, material,
 * peso, condição, galpão, rua, data/hora de início) e de cada pessoa da equipe
 * (nome, início, fim, almoço, motivo da parada, excluir, incluir pessoa nova).
 * Sessões abertas na rua mas ligadas a outro processo aparecem marcadas e são
 * religadas a este processo ao salvar. Isolado: devolve as mudanças por callbacks.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Pencil, Save, Trash2, UserPlus, X } from 'lucide-react';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { RUAS_PRODUCAO, normalizarRua } from '../ruas/ruas';
import { CLIENTES_OFICIAIS, MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { api } from '../../api/client';

export type PatchProcesso = Partial<Pick<ProcessoCacamba,
  'numero_processo' | 'cacamba' | 'cliente_id' | 'material' | 'peso_kg' | 'molhado' | 'galpao' | 'rua' |
  'criado_em' | 'execucao_iniciada_em'>>;
export type PatchSessao = Partial<Pick<AlocacaoOperador,
  'operador_nome' | 'data_hora_inicio' | 'data_hora_fim' | 'desconto_almoco_min' | 'motivo_parada' | 'processo_id' | 'rua'>>;
export interface NovaSessao {
  operador_nome: string; data_hora_inicio: string; data_hora_fim: string | null; desconto_almoco_min: number; motivo_parada?: string;
}

const FUNCOES = ['Operador de Triagem', 'Empilhadeirista', 'Operador de Prensa', 'Tratorista'] as const;
const comFuncao = (nome: string, funcao: string) => (funcao === 'Operador de Triagem' ? nome : `${nome} (${funcao})`);

interface Props {
  processo: ProcessoCacamba;
  alocacoes: AlocacaoOperador[];
  ruasOcupadas: string[];
  onSalvar: (processo: PatchProcesso, sessoes: { id: string; patch: PatchSessao }[], excluir: string[], novas: NovaSessao[], motivo?: string) => void;
  /** Quem não é Master: a correção vira um pedido que só vale depois que o Master aprova. */
  pedeAprovacao?: boolean;
  /** Opcional: controla a janela por fora (ex.: botão "Alterar / Editar" do Centro de Operação). */
  aberto?: boolean;
  onAbertoChange?: (aberto: boolean) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const paraInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const paraIso = (v: string) => (v ? new Date(v).toISOString() : null);
const SUFIXO_FUNCAO = /\s+\((?:Empilhadeirista|Tratorista|Operador de Prensa|Operador de Triagem)\)$/i;
const unicos = (xs: string[]) => [...new Set(xs.map(x => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/**
 * Campo livre + botão com a lista de cadastrados. A lista abre sempre completa
 * (mesmo com o campo preenchido) e escolher um item preenche o campo; quem não
 * estiver cadastrado é só digitar.
 */
const CampoComOpcoes: React.FC<{
  value: string; onChange: (v: string) => void; opcoes: string[]; placeholder?: string; disabled?: boolean; rotuloLista: string;
}> = ({ value, onChange, opcoes, placeholder, disabled, rotuloLista }) => (
  <div className="flex gap-1">
    <input className={css} value={value} disabled={disabled} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
    <select aria-label={rotuloLista} title={rotuloLista} disabled={disabled || !opcoes.length} value=""
      onChange={e => e.target.value && onChange(e.target.value)}
      className="w-9 shrink-0 cursor-pointer rounded-lg border border-violet-500/50 bg-violet-900/40 px-1 text-xs text-white">
      <option value="">▾</option>
      {opcoes.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  </div>
);

const css = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white';
const rot = 'text-[10px] font-bold uppercase text-slate-400';

export const EditarProcessoMaster: React.FC<Props> = props => {
  const [abertoInterno, setAbertoInterno] = useState(false);
  const aberto = props.aberto ?? abertoInterno;
  const setAberto = (v: boolean) => (props.onAbertoChange ? props.onAbertoChange(v) : setAbertoInterno(v));
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} title="Corrigir todos os dados do processo"
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-xs font-black">
        <Pencil className="w-4 h-4" /><span>Corrigir processo</span>
      </button>
      {aberto && <Janela {...props} onFechar={() => setAberto(false)} />}
    </>
  );
};

interface LinhaSessao {
  id: string; nome: string; inicio: string; fim: string; almoco: string; motivo: string; excluir: boolean;
  /** Pessoa nova (ainda não existe): */ nova?: boolean; funcao?: string;
  /** Sessão aberta na rua mas ligada a outro processo. */ outroProcesso?: boolean;
}

const Janela: React.FC<Props & { onFechar: () => void }> = ({ processo, alocacoes, ruasOcupadas, onSalvar, onFechar, pedeAprovacao }) => {
  const [motivo, setMotivo] = useState('');
  const [f, setF] = useState({
    numero_processo: processo.numero_processo, cacamba: processo.cacamba, cliente_id: processo.cliente_id,
    material: processo.material, peso_kg: String(processo.peso_kg ?? ''), molhado: !!processo.molhado,
    galpao: processo.galpao ?? '', rua: normalizarRua(processo.rua), criado_em: paraInput(processo.criado_em),
  });
  const ordenadas = useMemo(() => [...alocacoes].sort((a, b) => a.data_hora_inicio.localeCompare(b.data_hora_inicio)), [alocacoes]);
  const [linhas, setLinhas] = useState<LinhaSessao[]>(ordenadas.map(a => ({
    id: a.id, nome: a.operador_nome, inicio: paraInput(a.data_hora_inicio), fim: paraInput(a.data_hora_fim),
    almoco: String(a.desconto_almoco_min || 0), motivo: a.motivo_parada ?? '', excluir: false,
    outroProcesso: a.processo_id !== processo.id,
  })));
  const adicionarPessoa = () => setLinhas(ls => [...ls, {
    id: `nova-${Date.now()}-${ls.length}`, nome: '', funcao: FUNCOES[0], inicio: f.criado_em || paraInput(new Date().toISOString()),
    fim: '', almoco: '0', motivo: '', excluir: false, nova: true,
  }]);
  const [erro, setErro] = useState<string | null>(null);
  const cadastrados = useColaboradoresCadastrados();
  const opcoesClientes = useMemo(() => unicos([...CLIENTES_OFICIAIS, processo.cliente_id]), [processo.cliente_id]);
  const opcoesMateriais = useMemo(() => unicos([...MATERIAIS_DESTAQUE, processo.material]), [processo.material]);
  const opcoesColaboradores = useMemo(
    () => unicos([...cadastrados.map(c => c.nome), ...alocacoes.map(a => a.operador_nome.replace(SUFIXO_FUNCAO, ''))]),
    [cadastrados, alocacoes]
  );
  /** Escolheu da lista: troca o nome mas mantém a função "(Empilhadeirista)" já escrita. */
  const escolherNome = (id: string, atual: string, nome: string) =>
    setLinha(id, 'nome', `${nome}${atual.match(SUFIXO_FUNCAO)?.[0] ?? ''}`);
  const set = (k: keyof typeof f, v: string | boolean) => setF(x => ({ ...x, [k]: v }));
  const setLinha = (id: string, k: keyof LinhaSessao, v: string | boolean) =>
    setLinhas(ls => ls.map(l => (l.id === id ? { ...l, [k]: v } : l)));

  const salvar = async () => {
    setErro(null);
    const peso = Number(String(f.peso_kg).replace(',', '.'));
    if (!f.numero_processo.trim() || !f.cacamba.trim() || f.cliente_id.trim().length < 3 || !f.material.trim()) {
      return setErro('Preencha nº do processo, caçamba, cliente (mín. 3 letras) e material.');
    }
    if (!Number.isFinite(peso) || peso <= 0) return setErro('Informe um peso válido.');
    if (f.rua !== normalizarRua(processo.rua) && ruasOcupadas.includes(f.rua)) return setErro(`A rua ${f.rua} já tem outro processo aberto.`);
    const agora = Date.now() + 60_000;
    if (!f.criado_em) return setErro('Informe a data/hora de início do processo.');
    if (new Date(f.criado_em).getTime() > agora) return setErro('O início do processo está no futuro.');
    for (const l of linhas.filter(x => !x.excluir)) {
      if (l.nome.trim().length < 2) return setErro('Toda pessoa precisa de nome.');
      if (!l.inicio) return setErro(`Informe o início de ${l.nome}.`);
      const ini = new Date(l.inicio).getTime();
      if (ini > agora) return setErro(`O início de ${l.nome} está no futuro.`);
      if (l.fim) {
        const fim = new Date(l.fim).getTime();
        if (fim <= ini) return setErro(`O fim de ${l.nome} precisa ser depois do início.`);
        if (fim > agora) return setErro(`O fim de ${l.nome} está no futuro.`);
      }
      const alm = Number(l.almoco || 0);
      if (!Number.isInteger(alm) || alm < 0 || alm > 600) return setErro(`Almoço de ${l.nome} inválido (0 a 600 min).`);
    }
    if (pedeAprovacao && motivo.trim().length < 5) return setErro('Escreva o motivo da correção (o Master vai ler antes de aprovar).');
    const qtdExcluir = linhas.filter(l => l.excluir && !l.nova).length;
    if (!pedeAprovacao && qtdExcluir && !window.confirm(`Excluir ${qtdExcluir} registro(s) de pessoa deste processo? Não tem como desfazer.`)) return;

    const patchProc: PatchProcesso = {};
    const novo: PatchProcesso = {
      numero_processo: f.numero_processo.trim(), cacamba: f.cacamba.trim(), cliente_id: f.cliente_id.trim(),
      material: f.material.trim(), peso_kg: peso, molhado: f.molhado, galpao: f.galpao || null, rua: f.rua,
    };
    for (const [k, v] of Object.entries(novo) as [keyof PatchProcesso, unknown][]) {
      const atual = k === 'rua' ? normalizarRua(processo.rua) : (processo as any)[k] ?? (k === 'galpao' ? null : undefined);
      if (atual !== v) (patchProc as any)[k] = v;
    }
    if (f.criado_em !== paraInput(processo.criado_em)) {
      const novoInicio = paraIso(f.criado_em)!;
      patchProc.criado_em = novoInicio;
      // Processo que nunca pausou conta o tempo a partir do início: acompanha a correção.
      if (processo.execucao_iniciada_em && paraInput(processo.execucao_iniciada_em) === paraInput(processo.criado_em)) {
        patchProc.execucao_iniciada_em = novoInicio;
      }
    }
    const ruaFinal = f.rua;
    const sessoes = linhas.filter(l => !l.excluir && !l.nova).flatMap(l => {
      const a = alocacoes.find(x => x.id === l.id)!;
      const p: PatchSessao = {};
      if (l.nome.trim() !== a.operador_nome) p.operador_nome = l.nome.trim();
      if (l.inicio !== paraInput(a.data_hora_inicio)) p.data_hora_inicio = paraIso(l.inicio)!;
      if (l.fim !== paraInput(a.data_hora_fim)) p.data_hora_fim = paraIso(l.fim);
      if (Number(l.almoco || 0) !== (a.desconto_almoco_min || 0)) p.desconto_almoco_min = Number(l.almoco || 0);
      if (l.motivo.trim() !== (a.motivo_parada ?? '')) p.motivo_parada = l.motivo.trim();
      if (a.processo_id !== processo.id) { p.processo_id = processo.id; p.rua = ruaFinal; }
      return Object.keys(p).length ? [{ id: l.id, patch: p }] : [];
    });
    const novas: NovaSessao[] = linhas.filter(l => l.nova && !l.excluir).map(l => ({
      operador_nome: comFuncao(l.nome.trim(), l.funcao ?? FUNCOES[0]),
      data_hora_inicio: paraIso(l.inicio)!, data_hora_fim: paraIso(l.fim),
      desconto_almoco_min: Number(l.almoco || 0), motivo_parada: l.motivo.trim() || undefined,
    }));
    if (pedeAprovacao && !Object.keys(patchProc).length && !sessoes.length && !novas.length && !qtdExcluir) return setErro('Nada foi alterado.');
    // Nº do processo não pode repetir (pedido do Renan, dez/2026).
    if (patchProc.numero_processo) {
      try {
        const r = await api.get<{ existe: boolean; mensagem?: string }>(
          `/operations/numero-processo?numero=${encodeURIComponent(patchProc.numero_processo)}&ignorar=${encodeURIComponent(processo.id)}`);
        if (r.existe) return setErro(r.mensagem ?? 'Esse nº de processo já existe.');
      } catch {
        /* sem conexão: o servidor confere de novo ao gravar */
      }
    }
    onSalvar(patchProc, sessoes, linhas.filter(l => l.excluir && !l.nova).map(l => l.id), novas, pedeAprovacao ? motivo.trim() : undefined);
    onFechar();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-violet-500/40 bg-slate-950 text-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 bg-slate-900 px-5 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black"><Pencil className="h-5 w-5 text-violet-400" /> Corrigir processo #{processo.numero_processo}</h2>
            <p className="text-[11px] text-slate-400">
              {pedeAprovacao
                ? 'Altere o que estiver errado. A correção vai para o Master aprovar e só vale depois da aprovação.'
                : 'Altere qualquer informação do processo e da equipe. As horas são recalculadas automaticamente.'}
            </p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-slate-400 hover:text-white" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className={rot}>Nº processo<input className={`mt-1 ${css}`} value={f.numero_processo} onChange={e => set('numero_processo', e.target.value)} /></label>
            <label className={rot}>Caçamba<input className={`mt-1 ${css}`} value={f.cacamba} onChange={e => set('cacamba', e.target.value)} /></label>
            <label className={rot}>Peso (kg)<input className={`mt-1 ${css}`} inputMode="decimal" value={f.peso_kg} onChange={e => set('peso_kg', e.target.value)} /></label>
            <label className={rot}>Material
              <div className="mt-1"><CampoComOpcoes value={f.material} onChange={v => set('material', v)} opcoes={opcoesMateriais} rotuloLista="Materiais cadastrados" /></div>
            </label>
            <label className={`${rot} col-span-2`}>Cliente (escolha na lista ▾ ou digite)
              <div className="mt-1"><CampoComOpcoes value={f.cliente_id} onChange={v => set('cliente_id', v)} opcoes={opcoesClientes} rotuloLista="Clientes cadastrados" /></div>
            </label>
            <label className={rot}>Condição
              <select className={`mt-1 ${css}`} value={f.molhado ? 'm' : 's'} onChange={e => set('molhado', e.target.value === 'm')}>
                <option value="s">Seco</option><option value="m">Molhado</option>
              </select>
            </label>
            <label className={rot}>Galpão
              <select className={`mt-1 ${css}`} value={f.galpao} onChange={e => set('galpao', e.target.value)}>
                <option value="">—</option>{['G1', 'G2', 'G3', 'G4'].map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label className={rot}>Rua
              <select className={`mt-1 ${css}`} value={f.rua} onChange={e => set('rua', e.target.value)}>
                {RUAS_PRODUCAO.map(r => {
                  const ocupada = r !== normalizarRua(processo.rua) && ruasOcupadas.includes(r);
                  return <option key={r} value={r} disabled={ocupada}>{r}{ocupada ? ' (ocupada)' : ''}</option>;
                })}
              </select>
            </label>
            <label className={`${rot} col-span-2`}>Data/hora de início do processo
              <input type="datetime-local" step={1} className={`mt-1 ${css}`} value={f.criado_em} onChange={e => set('criado_em', e.target.value)} />
            </label>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase text-violet-300">Equipe — entradas, saídas e paradas</h3>
              <button type="button" onClick={adicionarPessoa}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-black hover:bg-emerald-600">
                <UserPlus className="h-3.5 w-3.5" /> Incluir pessoa
              </button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-2 py-2 text-left">Colaborador (função entre parênteses)</th><th className="px-2 py-2 text-left">Início</th>
                    <th className="px-2 py-2 text-left">Fim (vazio = trabalhando)</th><th className="px-2 py-2 text-left">Almoço (min)</th><th className="px-2 py-2 text-left">Motivo da parada</th><th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {linhas.map(l => (
                    <tr key={l.id} className={`border-t border-slate-800/70 ${l.excluir ? 'opacity-40 line-through' : ''}`}>
                      <td className="px-2 py-1.5 min-w-[240px]">
                        <CampoComOpcoes value={l.nome} disabled={l.excluir} placeholder="Nome do colaborador" rotuloLista="Colaboradores cadastrados"
                          opcoes={opcoesColaboradores}
                          onChange={v => (opcoesColaboradores.includes(v) && v !== l.nome ? escolherNome(l.id, l.nome, v) : setLinha(l.id, 'nome', v))} />
                        {l.nova && (
                          <select className={`mt-1 ${css}`} value={l.funcao} disabled={l.excluir} onChange={e => setLinha(l.id, 'funcao', e.target.value)}>
                            {FUNCOES.map(fn => <option key={fn} value={fn}>{fn}</option>)}
                          </select>
                        )}
                        {l.outroProcesso && <span className="mt-0.5 block text-[10px] font-bold text-amber-300">Estava ligado a outro processo — salvar corrige</span>}
                      </td>
                      <td className="px-2 py-1.5"><input type="datetime-local" step={1} className={css} value={l.inicio} disabled={l.excluir} onChange={e => setLinha(l.id, 'inicio', e.target.value)} /></td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <input type="datetime-local" step={1} className={css} value={l.fim} disabled={l.excluir} onChange={e => setLinha(l.id, 'fim', e.target.value)} />
                        {l.fim && !l.excluir && <button type="button" onClick={() => setLinha(l.id, 'fim', '')} className="text-[10px] text-sky-300 underline">voltar a trabalhando</button>}
                      </td>
                      <td className="px-2 py-1.5 w-24"><input type="number" min={0} max={600} className={css} value={l.almoco} disabled={l.excluir} onChange={e => setLinha(l.id, 'almoco', e.target.value)} /></td>
                      <td className="px-2 py-1.5 min-w-[140px]"><input className={css} value={l.motivo} disabled={l.excluir} placeholder="—" onChange={e => setLinha(l.id, 'motivo', e.target.value)} /></td>
                      <td className="px-2 py-1.5 text-right">
                        <button type="button" onClick={() => (l.nova ? setLinhas(ls => ls.filter(x => x.id !== l.id)) : setLinha(l.id, 'excluir', !l.excluir))} title={l.excluir ? 'Desfazer' : 'Excluir este registro'}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold no-underline ${l.excluir ? 'bg-slate-700' : 'bg-rose-800 hover:bg-rose-700'}`}>
                          {l.excluir ? 'Desfazer' : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!linhas.length && <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">Nenhuma pessoa neste processo. Use “Incluir pessoa” para lançar a equipe.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          {pedeAprovacao && (
            <label className="block text-[11px] font-bold text-amber-200">Motivo da correção (obrigatório — o Master vai ler)
              <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: número do processo digitado errado"
                className="mt-1 w-full rounded-lg border border-amber-500/40 bg-slate-900 px-2 py-1.5 text-xs font-normal text-white" />
            </label>
          )}
          {erro && <p className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200"><AlertTriangle className="h-4 w-4" />{erro}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 px-5 py-3">
          <button type="button" onClick={onFechar} className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold">Cancelar</button>
          <button type="button" onClick={() => void salvar()} className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2 text-xs font-black hover:bg-violet-500"><Save className="h-4 w-4" /> {pedeAprovacao ? 'Enviar para aprovação do Master' : 'Salvar alterações'}</button>
        </div>
      </div>
    </div>
  );
};
