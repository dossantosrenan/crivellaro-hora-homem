/**
 * <CentroExecucaoMU /> — "Centro de Operação" de uma execução do Monte ou da Umidade
 * (pedido do Renan, dez/2026): os mesmos botões inteligentes da Rua e do Manual.
 *
 *  - barra de comando: Execução (tempo), Tirar Foto (Câmera), Ver Fotos e Vídeos,
 *    Corrigir execução (formulário completo), Excluir Execução, Fechar Tela;
 *  - equipe com lápis (editar nome/função) e lixeira (tirar da equipe) por colaborador,
 *    e "Adicionar colaborador";
 *  - processos (caçambas) com lápis e lixeira por processo, e "Adicionar processo";
 *  - fotos e vídeos de evidência (livres para qualquer perfil).
 *
 * Toda mudança de dado já lançado vai por /api/operations/solicitacoes (MU_EDITAR):
 *  - Master: vale na hora (e fica no histórico de pedidos);
 *  - demais perfis: vira pedido para o Master aprovar (regra do PR 29).
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, Camera, Check, Clock, Droplets, Edit3, Images, Loader2, Mountain, PackagePlus, Pencil, Trash2, UserPlus, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { MidiasEvidencia } from '../evidencias/MidiasEvidencia';
import { normalizarNomeCliente } from '../clientes/clientes';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { FUNCAO_PADRAO, funcaoDoNome, rotuloComFuncao } from '../funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import {
  CONDICOES, Condicao, ExecucaoMU, ProcessoMU, diaLocal, horaHomem, kgPorHH, pesoExecucao, qtdCacambas, rotuloCondicao,
} from './monteUmidadeEngine';
import { normalizarMaterial } from './useMateriais';

/** Mesmo efeito ao passar o mouse dos botões do Iniciar Processo (PR 33). */
export const HOVER_BOTAO =
  'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none';

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-400';
const rotulo = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400';

const p2 = (n: number) => String(n).padStart(2, '0');
const hm = (min: number) => `${Math.floor(min / 60)}h ${p2(Math.round(min % 60))}m`;
const kg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const MOTIVO_MASTER = 'Correção do Master no Monte & Umidade';

interface ProcessoEdicao { cliente: string; numeroProcesso: string; cacamba: string; material: string; pesoKg: string; rua: string; condicao: Condicao; }

const paraEdicao = (p: ProcessoMU): ProcessoEdicao => ({
  cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material,
  pesoKg: String(p.pesoKg ?? ''), rua: p.rua ?? '', condicao: (p.condicao as Condicao) ?? 'SECO',
});
const processoNovo = (base?: ProcessoMU): ProcessoEdicao => ({
  cliente: base?.cliente ?? '', numeroProcesso: '', cacamba: '', material: base?.material ?? 'PAPELÃO', pesoKg: '', rua: base?.rua ?? '',
  condicao: (base?.condicao as Condicao) ?? 'SECO',
});

function validarProcesso(p: ProcessoEdicao): { processo?: ProcessoMU; erro?: string } {
  if (p.cliente.trim().length < 2) return { erro: 'Informe o cliente.' };
  if (!p.numeroProcesso.trim()) return { erro: 'Informe o nº do processo.' };
  if (!p.cacamba.trim()) return { erro: 'Informe a caçamba.' };
  if (!p.material.trim()) return { erro: 'Informe o material.' };
  const peso = Number(p.pesoKg.replace(/\./g, '').replace(',', '.') || 0);
  if (!Number.isFinite(peso) || peso < 0) return { erro: 'Peso inválido.' };
  return {
    processo: {
      cliente: normalizarNomeCliente(p.cliente), numeroProcesso: p.numeroProcesso.trim(), cacamba: p.cacamba.trim(),
      material: normalizarMaterial(p.material), pesoKg: peso, rua: p.rua.trim(), condicao: p.condicao,
    },
  };
}

/** Corpo completo da execução (o mesmo do PUT), com as mudanças pedidas. */
function corpoDe(e: ExecucaoMU, mudar: { operadores?: string[]; processos?: ProcessoMU[] }) {
  const processos = (mudar.processos ?? e.processos).map(p => ({
    cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material,
    pesoKg: Number(p.pesoKg) || 0, rua: p.rua ?? '', condicao: (p.condicao as Condicao) ?? 'SECO',
  }));
  return {
    tipo: e.tipo, inicio: e.inicio, fim: e.fim, almocoMin: e.almocoMin ?? 0,
    operadores: mudar.operadores ?? e.operadores, galpao: e.galpao, observacao: e.observacao, processos,
  };
}

const BotaoBarra: React.FC<{ cor: string; onClick: () => void; disabled?: boolean; title?: string; children: React.ReactNode }> = (
  { cor, onClick, disabled, title, children },
) => (
  <button type="button" onClick={onClick} disabled={disabled} title={title}
    className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40 ${cor}`}>
    {children}
  </button>
);

const Pilula: React.FC<{ ativo: boolean; onClick: () => void; children: React.ReactNode }> = ({ ativo, onClick, children }) => (
  <button type="button" onClick={onClick}
    className={`${HOVER_BOTAO} rounded-lg border px-3 py-1.5 text-xs font-bold ${
      ativo ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-cyan-400/60 hover:bg-slate-900 hover:text-white'
    }`}>
    {children}
  </button>
);

interface Props {
  execucao: ExecucaoMU;
  master: boolean;
  listaClientes: string;
  listaMateriais: string;
  listaRuas: string;
  onFechar: () => void;
  /** Abre o formulário completo ("Corrigir execução"). */
  onCorrigirTudo: (e: ExecucaoMU) => void;
  /** Excluir (Master) ou pedir exclusão (demais) — mesma regra da lista. */
  onExcluir: (e: ExecucaoMU) => Promise<void> | void;
  /** Recarrega a lista depois de uma mudança que já valeu. */
  recarregar: () => Promise<void> | void;
}

export const CentroExecucaoMU: React.FC<Props> = ({
  execucao: e, master, listaClientes, listaMateriais, listaRuas, onFechar, onCorrigirTudo, onExcluir, recarregar,
}) => {
  const titulo = e.tipo === 'UMIDADE' ? 'Umidade' : 'Monte';
  const Icone = e.tipo === 'UMIDADE' ? Droplets : Mountain;
  const [agora, setAgora] = useState(Date.now());
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [camera, setCamera] = useState(0);
  const midiasRef = useRef<HTMLDivElement>(null);

  // Equipe
  const [editandoPessoa, setEditandoPessoa] = useState<number | null>(null);
  const [pessoaNome, setPessoaNome] = useState('');
  const [pessoaFuncao, setPessoaFuncao] = useState<string>(FUNCAO_PADRAO);
  const [novaPessoa, setNovaPessoa] = useState(false);

  // Processos
  const [editandoProc, setEditandoProc] = useState<number | 'novo' | null>(null);
  const [procForm, setProcForm] = useState<ProcessoEdicao>(processoNovo());
  const [materialOutro, setMaterialOutro] = useState(false);

  useEffect(() => {
    if (e.fim) return undefined;
    const t = window.setInterval(() => setAgora(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [e.fim]);

  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && editandoPessoa === null && editandoProc === null && !novaPessoa) onFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar, editandoPessoa, editandoProc, novaPessoa]);

  const fimMs = e.fim ? new Date(e.fim).getTime() : agora;
  const execucaoMin = Math.max(0, (fimMs - new Date(e.inicio).getTime()) / 60_000 - (e.fim ? e.almocoMin || 0 : 0));
  const hh = horaHomem(e);
  const prod = kgPorHH(e);

  const mostrarAviso = (msg: string) => { setAviso(msg); window.setTimeout(() => setAviso(a => (a === msg ? null : a)), 7000); };

  /** Manda a mudança. Master: vale na hora. Demais: motivo + pedido ao Master. */
  const enviar = async (mudar: { operadores?: string[]; processos?: ProcessoMU[] }, oQue: string): Promise<boolean> => {
    let motivo = MOTIVO_MASTER;
    if (!master) {
      const m = window.prompt(`${oQue}\n\nMotivo (obrigatório, mín. 5 letras). O Master lê antes de aprovar:`, '');
      if (m === null) return false;
      if (m.trim().length < 5) { window.alert('Motivo muito curto. Nada foi enviado.'); return false; }
      motivo = m.trim();
    }
    setEnviando(true); setErro(null);
    try {
      const r = await api.post<{ status: string }>('/operations/solicitacoes', {
        tipo: 'MU_EDITAR', alvoId: e.id, motivo, depois: corpoDe(e, mudar),
      });
      if (r.status === 'PENDENTE') mostrarAviso(`Pedido enviado ao Master: "${oQue}". Só vale depois da aprovação.`);
      else { mostrarAviso(`Feito: ${oQue}.`); await recarregar(); }
      return true;
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
      return false;
    } finally {
      setEnviando(false);
    }
  };

  // ---- Equipe ----
  const abrirEdicaoPessoa = (i: number) => {
    const rot = e.operadores[i] ?? '';
    const funcao = funcaoDoNome(rot);
    setEditandoPessoa(i); setNovaPessoa(false);
    setPessoaNome(funcao === FUNCAO_PADRAO ? rot : rot.replace(/\s*\([^)]*\)\s*$/, ''));
    setPessoaFuncao(funcao);
  };
  const abrirNovaPessoa = () => { setNovaPessoa(true); setEditandoPessoa(null); setPessoaNome(''); setPessoaFuncao(FUNCAO_PADRAO); };
  const fecharPessoa = () => { setEditandoPessoa(null); setNovaPessoa(false); };

  const salvarPessoa = async () => {
    const nome = pessoaNome.replace(/\s+/g, ' ').trim();
    if (nome.length < 2) { setErro('Informe o nome do colaborador.'); return; }
    const rot = rotuloComFuncao(nome, pessoaFuncao);
    const repetido = e.operadores.some((o, j) => j !== editandoPessoa && o.trim().toLowerCase() === rot.toLowerCase());
    if (repetido) { setErro(`${rot} já está na equipe.`); return; }
    if (novaPessoa) {
      if (await enviar({ operadores: [...e.operadores, rot] }, `Incluir ${rot} na equipe`)) fecharPessoa();
      return;
    }
    if (editandoPessoa === null) return;
    const antigo = e.operadores[editandoPessoa];
    if (antigo === rot) { fecharPessoa(); return; }
    if (await enviar({ operadores: e.operadores.map((o, j) => (j === editandoPessoa ? rot : o)) }, `Trocar "${antigo}" por "${rot}"`)) fecharPessoa();
  };

  const removerPessoa = async (i: number) => {
    const nome = e.operadores[i];
    if (e.operadores.length <= 1) { window.alert('A equipe precisa de pelo menos 1 colaborador. Para apagar tudo, use "Excluir Execução".'); return; }
    if (!window.confirm(`Tirar ${nome} da equipe desta execução?${master ? '' : '\n\nVai como pedido para o Master aprovar.'}`)) return;
    await enviar({ operadores: e.operadores.filter((_, j) => j !== i) }, `Tirar ${nome} da equipe`);
  };

  // ---- Processos ----
  const abrirEdicaoProc = (i: number) => {
    const p = paraEdicao(e.processos[i]);
    setProcForm(p); setEditandoProc(i);
    setMaterialOutro(!(MATERIAIS_DESTAQUE as readonly string[]).includes(p.material));
  };
  const abrirNovoProc = () => {
    const base = e.processos[e.processos.length - 1];
    const p = processoNovo(base);
    setProcForm(p); setEditandoProc('novo');
    setMaterialOutro(!(MATERIAIS_DESTAQUE as readonly string[]).includes(p.material));
  };
  const setProc = (m: Partial<ProcessoEdicao>) => setProcForm(f => ({ ...f, ...m }));

  const salvarProc = async () => {
    const { processo, erro: errProc } = validarProcesso(procForm);
    if (!processo) { setErro(errProc ?? 'Confira os dados do processo.'); return; }
    if (editandoProc === 'novo') {
      if (await enviar({ processos: [...e.processos, processo] }, `Incluir processo #${processo.numeroProcesso}`)) setEditandoProc(null);
      return;
    }
    if (editandoProc === null) return;
    const antigo = e.processos[editandoProc];
    if (await enviar({ processos: e.processos.map((p, j) => (j === editandoProc ? processo : p)) }, `Corrigir processo #${antigo.numeroProcesso}`)) {
      setEditandoProc(null);
    }
  };

  const removerProc = async (i: number) => {
    const p = e.processos[i];
    if (e.processos.length <= 1) { window.alert('A execução precisa de pelo menos 1 processo. Para apagar tudo, use "Excluir Execução".'); return; }
    if (!window.confirm(`Excluir o processo #${p.numeroProcesso} (caçamba ${p.cacamba}) desta execução?${master ? '' : '\n\nVai como pedido para o Master aprovar.'}`)) return;
    await enviar({ processos: e.processos.filter((_, j) => j !== i) }, `Excluir processo #${p.numeroProcesso}`);
  };

  const controlesPessoa = (i: number) => (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => abrirEdicaoPessoa(i)} title="Editar colaborador" aria-label={`Editar colaborador ${e.operadores[i]}`}
        className={`${HOVER_BOTAO} rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white`}>
        <Edit3 className="h-4 w-4" />
      </button>
      <button type="button" onClick={() => void removerPessoa(i)} title="Remover da equipe" aria-label={`Remover colaborador ${e.operadores[i]} da equipe`}
        className={`${HOVER_BOTAO} rounded-lg bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900 hover:text-white`}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );

  const editorPessoa = (
    <div className="flex flex-wrap items-center gap-1.5">
      <input autoFocus list={LISTA_COLABORADORES_ID} value={pessoaNome} onChange={ev => setPessoaNome(ev.target.value)}
        onKeyDown={ev => { if (ev.key === 'Enter') void salvarPessoa(); if (ev.key === 'Escape') fecharPessoa(); }}
        placeholder="Nome (busque ou digite)" aria-label="Nome do colaborador" className={`${campo} w-52`} />
      <FuncaoSelect value={pessoaFuncao} onChange={setPessoaFuncao} className="w-48 !rounded-lg" />
      <button type="button" onClick={() => void salvarPessoa()} disabled={enviando} title="Salvar" aria-label="Salvar colaborador"
        className={`${HOVER_BOTAO} rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-500 disabled:opacity-50`}>
        {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </button>
      <button type="button" onClick={fecharPessoa} title="Cancelar" aria-label="Cancelar edição do colaborador"
        className={`${HOVER_BOTAO} rounded-lg bg-slate-800 p-2 text-slate-300 hover:text-white`}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  const editorProcesso = (
    <div className="space-y-3 rounded-xl border border-cyan-500/40 bg-slate-950/80 p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <label className="col-span-2"><span className={rotulo}>Cliente</span>
          <input list={listaClientes} value={procForm.cliente} onChange={ev => setProc({ cliente: ev.target.value })} placeholder="Busque ou digite" className={campo} />
        </label>
        <label><span className={rotulo}>Nº processo</span>
          <input value={procForm.numeroProcesso} onChange={ev => setProc({ numeroProcesso: ev.target.value })} inputMode="numeric" className={campo} />
        </label>
        <label><span className={rotulo}>Caçamba</span>
          <input value={procForm.cacamba} onChange={ev => setProc({ cacamba: ev.target.value })} className={campo} />
        </label>
        <label><span className={rotulo}>Peso (kg)</span>
          <input value={procForm.pesoKg} onChange={ev => setProc({ pesoKg: ev.target.value })} inputMode="decimal" className={campo} />
        </label>
        <label><span className={rotulo}>Rua</span>
          <input list={listaRuas} value={procForm.rua} onChange={ev => setProc({ rua: ev.target.value })} placeholder="2.02/01" className={campo} />
        </label>
        <div className="col-span-2"><span className={rotulo}>Condição</span>
          <div className="flex flex-wrap gap-1.5">
            {CONDICOES.map(c => <Pilula key={c.id} ativo={procForm.condicao === c.id} onClick={() => setProc({ condicao: c.id })}>{c.rotulo}</Pilula>)}
          </div>
        </div>
        <div className="col-span-2 md:col-span-4"><span className={rotulo}>Material</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {MATERIAIS_DESTAQUE.map(m => (
              <Pilula key={m} ativo={!materialOutro && procForm.material === m} onClick={() => { setMaterialOutro(false); setProc({ material: m }); }}>{m}</Pilula>
            ))}
            <Pilula ativo={materialOutro} onClick={() => { setMaterialOutro(true); setProc({ material: '' }); }}>+ Outro</Pilula>
            {materialOutro && (
              <input list={listaMateriais} value={procForm.material} onChange={ev => setProc({ material: ev.target.value })}
                placeholder="Qual material?" className={`${campo} w-48 uppercase`} />
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setEditandoProc(null)}
          className={`${HOVER_BOTAO} rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-white`}>
          Cancelar
        </button>
        <button type="button" onClick={() => void salvarProc()} disabled={enviando}
          className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50`}>
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {master ? 'Salvar processo' : 'Enviar para o Master'}
        </button>
      </div>
    </div>
  );

  // Portal no <body>: a tela cobre tudo, como o Centro de Operação da rua.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-slate-950 text-white">
      {/* Barra de comando (a mesma da Rua e do Manual) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-500/30 bg-gradient-to-r from-cyan-950 via-slate-900 to-slate-950 px-6 py-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onFechar}
            className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:border-cyan-400`}>
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/20">
            <Icone className="h-6 w-6 text-cyan-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black sm:text-2xl">Centro de Operação — {titulo}</h2>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${e.fim
                ? 'border-slate-500/40 bg-slate-700/60 text-slate-200' : 'border-amber-400/30 bg-amber-500/20 text-amber-300'}`}>
                {e.fim ? 'EXECUÇÃO FINALIZADA' : 'EXECUÇÃO EM ABERTO'}
              </span>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-200">
              <span>Iniciada em {dataHora(e.inicio)}</span>
              {e.fim && <span className="ml-2 text-slate-300">• Finalizada em {diaLocal(e.fim) !== diaLocal(e.inicio) ? dataHora(e.fim) : horaBR(e.fim)}</span>}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{e.processos.length} processo(s)</span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{qtdCacambas(e.processos)} caçamba(s)</span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{kg(pesoExecucao(e))} kg</span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{e.operadores.length} pessoa(s)</span>
              {e.galpao && <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{e.galpao}</span>}
              {hh !== null && <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">HH {num(hh, 2)}</span>}
              {prod !== null && <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5">{kg(prod)} kg/HH</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-emerald-300">
            <Clock className="h-4 w-4" /> Execução: {hm(execucaoMin)}
          </div>
          <BotaoBarra cor="bg-sky-600 hover:bg-sky-500" onClick={() => setCamera(n => n + 1)}>
            <Camera className="h-4 w-4" /> Tirar Foto (Câmera)
          </BotaoBarra>
          <BotaoBarra cor="bg-sky-900 hover:bg-sky-800" onClick={() => midiasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <Images className="h-4 w-4" /> Ver Fotos e Vídeos
          </BotaoBarra>
          <BotaoBarra cor="bg-violet-600 hover:bg-violet-500" onClick={() => onCorrigirTudo(e)}
            title={master ? 'Abre o formulário completo da execução' : 'Abre o formulário completo; a correção vai para o Master aprovar'}>
            <Pencil className="h-4 w-4" /> Corrigir execução
          </BotaoBarra>
          <BotaoBarra cor="bg-rose-700 hover:bg-rose-600" onClick={() => void onExcluir(e)}
            title={master ? 'Excluir esta execução' : 'Pedir ao Master a exclusão desta execução'}>
            <Trash2 className="h-4 w-4" /> Excluir Execução
          </BotaoBarra>
          <BotaoBarra cor="border border-rose-500/40 bg-rose-600/20 text-rose-200 hover:bg-rose-600/30" onClick={onFechar}>
            <X className="h-4 w-4" /> Fechar Tela
          </BotaoBarra>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl flex-1 space-y-6 overflow-y-auto p-6">
        {!master && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-100">
            Qualquer correção ou exclusão aqui vira pedido para o Master aprovar. Fotos e vídeos são livres.
          </p>
        )}
        {aviso && (
          <p className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-bold text-emerald-100">
            <span>{aviso}</span>
            <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso" className="text-emerald-300 hover:text-white"><X className="h-4 w-4" /></button>
          </p>
        )}
        {erro && (
          <p className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-bold text-rose-200">
            <span>{erro}</span>
            <button type="button" onClick={() => setErro(null)} aria-label="Fechar erro" className="text-rose-300 hover:text-white"><X className="h-4 w-4" /></button>
          </p>
        )}

        {/* Equipe */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-cyan-200">Equipe ({e.operadores.length})</h3>
            <button type="button" onClick={abrirNovaPessoa}
              className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-500`}>
              <UserPlus className="h-4 w-4" /> Adicionar colaborador
            </button>
          </div>
          <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
            {e.operadores.map((o, i) => (
              <div key={`${o}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                {editandoPessoa === i ? editorPessoa : (
                  <>
                    <span className="text-sm font-bold text-white">
                      {o.replace(/\s*\([^)]*\)\s*$/, '')}
                      <span className="ml-2 rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">{funcaoDoNome(o)}</span>
                    </span>
                    {controlesPessoa(i)}
                  </>
                )}
              </div>
            ))}
            {!e.operadores.length && <p className="px-3 py-3 text-sm text-slate-500">Nenhum colaborador.</p>}
            {novaPessoa && <div className="px-3 py-2">{editorPessoa}</div>}
          </div>
        </section>

        {/* Processos */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-cyan-200">Processos (caçambas) desta execução ({e.processos.length})</h3>
            <button type="button" onClick={abrirNovoProc}
              className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-500`}>
              <PackagePlus className="h-4 w-4" /> Adicionar processo
            </button>
          </div>
          <div className="space-y-2">
            {e.processos.map((p, i) => (
              <div key={p.id ?? i}>
                {editandoProc === i ? editorProcesso : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="font-black text-white">#{p.numeroProcesso}</span>
                      <span className="text-slate-200">{p.cliente}</span>
                      <span className="text-slate-400">Caçamba <b className="text-slate-200">{p.cacamba}</b></span>
                      <span className="text-slate-400">{p.material}</span>
                      <span className="font-bold text-emerald-300">{kg(p.pesoKg)} kg</span>
                      {p.rua && <span className="text-slate-400">Rua {p.rua}</span>}
                      <span className="rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">{rotuloCondicao(p.condicao)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => abrirEdicaoProc(i)} title="Editar processo" aria-label={`Editar processo ${p.numeroProcesso}`}
                        className={`${HOVER_BOTAO} rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white`}>
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => void removerProc(i)} title="Excluir processo" aria-label={`Excluir processo ${p.numeroProcesso}`}
                        className={`${HOVER_BOTAO} rounded-lg bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900 hover:text-white`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {editandoProc === 'novo' && editorProcesso}
          </div>
          {e.observacao && <p className="mt-2 text-xs text-slate-400">Obs.: {e.observacao}</p>}
        </section>

        {/* Fotos e vídeos */}
        <section ref={midiasRef} className="scroll-mt-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <MidiasEvidencia comFotos dono={{ processoId: null, rua: `MU-${e.id}` }} abrirCamera={camera} />
        </section>
      </div>
    </div>,
    document.body,
  );
};
