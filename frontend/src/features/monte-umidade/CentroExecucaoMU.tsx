/**
 * <CentroExecucaoMU /> — "Centro de Operação" de uma execução do Monte ou da Umidade
 * (pedido do Renan, dez/2026): os mesmos botões inteligentes da Rua e do Manual.
 *
 *  - cabeçalho igual ao da rua (campos com rótulo) e barra de comando: Execução (tempo),
 *    Tirar Foto (Câmera), Lançar Almoço, Corrigir processo, Excluir Processo, Finalizar,
 *    Alterar / Editar, Fechar Tela;
 *  - "Adicionar Efetivo" e colunas "Em execução" (equipe) e "Processos (caçambas)";
 *  - equipe com lápis (editar nome/função) e lixeira (tirar da equipe) por colaborador,
 *    e "Adicionar colaborador";
 *  - processos (caçambas) com lápis e lixeira por processo, e "Adicionar processo";
 *  - fotos e vídeos de evidência (livres para qualquer perfil).
 *
 * Finalizar e Lançar Almoço são operação do dia: livres enquanto a execução está em aberto
 * (POST /execucoes/:id/operacao). Depois de finalizada, viram pedido como o resto.
 *
 * Toda mudança de dado já lançado vai por /api/operations/solicitacoes (MU_EDITAR):
 *  - Master: vale na hora (e fica no histórico de pedidos);
 *  - demais perfis: vira pedido para o Master aprovar (regra do PR 29).
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, Camera, Check, Clock, Droplets, Edit3, Flag, Images, Loader2, Mountain, Package, PackagePlus, PauseCircle, Pencil, Play, Trash2, Truck,
  UserPlus, UtensilsCrossed, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { MidiasEvidencia } from '../evidencias/MidiasEvidencia';
import { normalizarNomeCliente } from '../clientes/clientes';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { SugestoesDoGalpao } from '../colaboradores-galpao/SugestoesDoGalpao';
import { atualizarColaboradoresHoje } from '../colaboradores-galpao/useColaboradoresHoje';
import { FUNCAO_PADRAO, funcaoDoNome, rotuloComFuncao } from '../funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import {
  CONDICOES, Condicao, ExecucaoMU, MOTIVOS_PARADA_LOTE, ProcessoMU, diaLocal, horarioDoProcesso, horarioProprio, minutosLiquidos, minutosParados, paradaAberta, horaHomem, kgPorHH, pesoExecucao, qtdCacambas, rotuloCondicao,
} from './monteUmidadeEngine';
import { normalizarMaterial } from './useMateriais';

/** Mesmo efeito ao passar o mouse dos botões do Iniciar Processo (PR 33). */
export const HOVER_BOTAO =
  'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none';

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-400';
const rotulo = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-400';

const p2 = (n: number) => String(n).padStart(2, '0');
const hm = (min: number) => `${Math.floor(min / 60)}h ${p2(Math.round(min % 60))}m`;
const kg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const MOTIVO_MASTER = 'Correção do Master no Monte & Umidade';

interface ProcessoEdicao {
  cliente: string; numeroProcesso: string; cacamba: string; material: string; pesoKg: string; rua: string; condicao: Condicao;
  /** Data e hora (datetime-local, com segundos). Fim vazio = processo ainda em andamento. */
  inicio: string; fim: string;
}

/** ISO → "AAAA-MM-DDTHH:MM:SS" no horário local (campo datetime-local). */
const paraCampoData = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};
const agoraCampo = () => paraCampoData(new Date().toISOString());

const paraEdicao = (p: ProcessoMU, e: ExecucaoMU): ProcessoEdicao => {
  const h = horarioDoProcesso(p, e);
  return {
    cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material,
    pesoKg: String(p.pesoKg ?? ''), rua: p.rua ?? '', condicao: (p.condicao as Condicao) ?? 'SECO',
    inicio: paraCampoData(h.inicio), fim: paraCampoData(h.fim),
  };
};
const processoNovo = (base?: ProcessoMU): ProcessoEdicao => ({
  cliente: base?.cliente ?? '', numeroProcesso: '', cacamba: '', material: base?.material ?? 'PAPELÃO', pesoKg: '', rua: base?.rua ?? '',
  condicao: (base?.condicao as Condicao) ?? 'SECO', inicio: agoraCampo(), fim: '',
});

function validarProcesso(p: ProcessoEdicao): { processo?: ProcessoMU; erro?: string } {
  if (p.cliente.trim().length < 2) return { erro: 'Informe o cliente.' };
  if (!p.numeroProcesso.trim()) return { erro: 'Informe o nº do processo.' };
  if (!p.cacamba.trim()) return { erro: 'Informe a caçamba.' };
  if (!p.material.trim()) return { erro: 'Informe o material.' };
  const peso = Number(p.pesoKg.replace(/\./g, '').replace(',', '.') || 0);
  if (!Number.isFinite(peso) || peso < 0) return { erro: 'Peso inválido.' };
  const ini = p.inicio ? new Date(p.inicio) : null;
  if (!ini || Number.isNaN(ini.getTime())) return { erro: 'Informe a data e a hora de início do processo.' };
  const fim = p.fim ? new Date(p.fim) : null;
  if (fim && Number.isNaN(fim.getTime())) return { erro: 'Data/hora de fim inválida.' };
  if (fim && fim <= ini) return { erro: 'O fim do processo precisa ser depois do início.' };
  const limite = Date.now() + 5 * 60_000;
  if (ini.getTime() > limite || (fim && fim.getTime() > limite)) return { erro: 'Não é possível lançar horário no futuro.' };
  return {
    processo: {
      cliente: normalizarNomeCliente(p.cliente), numeroProcesso: p.numeroProcesso.trim(), cacamba: p.cacamba.trim(),
      material: normalizarMaterial(p.material), pesoKg: peso, rua: p.rua.trim(), condicao: p.condicao,
      inicio: ini.toISOString(), fim: fim ? fim.toISOString() : null,
    },
  };
}

/** Corpo completo da execução (o mesmo do PUT), com as mudanças pedidas. */
function corpoDe(e: ExecucaoMU, mudar: { operadores?: string[]; processos?: ProcessoMU[]; almocoMin?: number }) {
  const processos = (mudar.processos ?? e.processos).map(p => ({
    cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material,
    pesoKg: Number(p.pesoKg) || 0, rua: p.rua ?? '', condicao: (p.condicao as Condicao) ?? 'SECO',
    // Só manda o horário quando é próprio do processo (senão vale o da execução).
    ...(horarioProprio(p, e) ?? {}),
  }));
  return {
    tipo: e.tipo, inicio: e.inicio, fim: e.fim, almocoMin: mudar.almocoMin ?? e.almocoMin ?? 0,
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
  // Mesma conta do resumo (com a trava da noite): aberta mede até agora, sem almoço ainda.
  const execucaoMin = minutosLiquidos({ ...e, fim: new Date(fimMs).toISOString(), almocoMin: e.fim ? e.almocoMin || 0 : 0 }) ?? 0;
  const parada = paradaAberta(e);
  const [escolhendoParada, setEscolhendoParada] = useState(false);
  const hh = horaHomem(e);
  const prod = kgPorHH(e);

  const mostrarAviso = (msg: string) => { setAviso(msg); window.setTimeout(() => setAviso(a => (a === msg ? null : a)), 7000); };

  /** Manda a mudança. Master: vale na hora. Demais: motivo + pedido ao Master. */
  const enviar = async (mudar: { operadores?: string[]; processos?: ProcessoMU[]; almocoMin?: number }, oQue: string): Promise<boolean> => {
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
  const fecharPessoa = () => { setEditandoPessoa(null); setNovaPessoa(false); };

  const salvarPessoa = async (incluir = novaPessoa) => {
    const nome = pessoaNome.replace(/\s+/g, ' ').trim();
    if (nome.length < 2) { setErro('Informe o nome do colaborador.'); return; }
    const rot = rotuloComFuncao(nome, pessoaFuncao);
    const repetido = e.operadores.some((o, j) => (incluir || j !== editandoPessoa) && o.trim().toLowerCase() === rot.toLowerCase());
    if (repetido) { setErro(`${rot} já está na equipe.`); return; }
    if (incluir) {
      if (await enviar({ operadores: [...e.operadores, rot] }, `Incluir ${rot} na equipe`)) { fecharPessoa(); setPessoaNome(''); }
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
    const p = paraEdicao(e.processos[i], e);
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

  /** Hora final do processo (ex.: quando a prensa termina). */
  const fimAgoraProc = async (i: number) => {
    const p = e.processos[i];
    const h = horarioDoProcesso(p, e);
    const fim = new Date().toISOString();
    if (!window.confirm(`Lançar agora a hora final do processo #${p.numeroProcesso} (caçamba ${p.cacamba})?`)) return;
    await enviar({ processos: e.processos.map((x, j) => (j === i ? { ...x, inicio: h.inicio, fim } : x)) },
      `Hora final do processo #${p.numeroProcesso}: ${horaBR(fim)}`);
  };

  const removerProc = async (i: number) => {
    const p = e.processos[i];
    if (e.processos.length <= 1) { window.alert('A execução precisa de pelo menos 1 processo. Para apagar tudo, use "Excluir Execução".'); return; }
    if (!window.confirm(`Excluir o processo #${p.numeroProcesso} (caçamba ${p.cacamba}) desta execução?${master ? '' : '\n\nVai como pedido para o Master aprovar.'}`)) return;
    await enviar({ processos: e.processos.filter((_, j) => j !== i) }, `Excluir processo #${p.numeroProcesso}`);
  };

  // ---- Operação do dia (livre enquanto aberta) ----
  const operacao = async (
    corpo: { acao: 'finalizar'; fim?: string } | { acao: 'retomar' } | { acao: 'almoco'; almocoMin: number } | { acao: 'pausar'; motivo: string }, feito: string,
  ) => {
    setEnviando(true); setErro(null);
    try {
      await api.post(`/operations/monte-umidade/execucoes/${e.id}/operacao`, corpo);
      mostrarAviso(feito);
      await recarregar();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível salvar.';
      if (/foto ou grave 1 vídeo/i.test(msg)) avisarFaltaEvidencia();
      else setErro(msg);
    } finally {
      setEnviando(false);
    }
  };

  const lancarAlmoco = async () => {
    const v = window.prompt(`Almoço da equipe (em minutos). Hoje: ${e.almocoMin || 0} min.`, String(e.almocoMin || 60));
    if (v === null) return;
    const min = Math.round(Number(v.replace(',', '.')));
    if (!Number.isFinite(min) || min < 0) { window.alert('Informe os minutos de almoço (ex.: 60).'); return; }
    if (!e.fim || master) {
      if (e.fim) { await enviar({ almocoMin: min }, `Almoço: ${e.almocoMin || 0} → ${min} min`); return; }
      await operacao({ acao: 'almoco', almocoMin: min }, `Almoço de ${min} min lançado para a equipe.`);
    } else {
      await enviar({ almocoMin: min }, `Almoço: ${e.almocoMin || 0} → ${min} min`);
    }
  };

  /** Monte só finaliza com pelo menos 1 foto ou vídeo (pedido do Renan, dez/2026; o servidor confere também). */
  const exigeEvidencia = e.tipo === 'MONTE';
  const [faltaEvidencia, setFaltaEvidencia] = useState(false);
  const avisarFaltaEvidencia = () => {
    setFaltaEvidencia(true);
    window.setTimeout(() => midiasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  /** Master escolhe a hora de fim (ex.: apontador esqueceu de finalizar). Demais perfis finalizam agora. */
  const [fimMaster, setFimMaster] = useState(agoraCampo);
  const finalizar = async () => {
    if (exigeEvidencia) {
      try {
        const midias = await api.get<unknown[]>(`/operations/evidence?${new URLSearchParams({ midia: 'todas', rua: `MU-${e.id}` })}`);
        if (!midias.length) { avisarFaltaEvidencia(); return; }
      } catch { /* sem conexão: o servidor confere ao finalizar */ }
    }
    if (master) {
      if (!fimMaster) { setErro('Informe a hora de fim.'); return; }
      const quando = new Date(fimMaster);
      if (!window.confirm(`Finalizar esta execução com a hora de fim ${quando.toLocaleString('pt-BR')}?`)) return;
      setFaltaEvidencia(false);
      await operacao({ acao: 'finalizar', fim: quando.toISOString() }, 'Execução finalizada.');
      return;
    }
    if (!window.confirm('Finalizar esta execução agora? A hora de fim fica gravada como agora.')) return;
    setFaltaEvidencia(false);
    await operacao({ acao: 'finalizar' }, 'Execução finalizada.');
  };

  const [editandoPeso, setEditandoPeso] = useState(false);
  const [pesos, setPesos] = useState<string[]>([]);
  const abrirAlterar = () => {
    setPesos(e.processos.map(p => String(p.pesoKg ?? '')));
    setEditandoPeso(v => !v);
  };
  const salvarPesos = async () => {
    const novos = pesos.map(x => Number(x.replace(/\./g, '').replace(',', '.') || 0));
    if (novos.some(n => !Number.isFinite(n) || n < 0)) { setErro('Peso inválido.'); return; }
    if (novos.every((n, i) => n === e.processos[i].pesoKg)) { setEditandoPeso(false); return; }
    const oQue = e.processos.filter((p, i) => novos[i] !== p.pesoKg).map(p => `#${p.numeroProcesso}: ${kg(p.pesoKg)} → ${kg(novos[e.processos.indexOf(p)])} kg`).join(', ');
    if (await enviar({ processos: e.processos.map((p, i) => ({ ...p, pesoKg: novos[i] })) }, `Peso ${oQue}`)) setEditandoPeso(false);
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
        <div className="col-span-2 grid gap-2 md:col-span-4">
        <label><span className={rotulo}>Início do processo (dia e hora)</span>
          <input type="datetime-local" step={1} value={procForm.inicio} onChange={ev => setProc({ inicio: ev.target.value })} className={campo} />
        </label>
        <div><span className={rotulo}>Fim do processo (vazio = ainda em andamento)</span>
          <div className="flex gap-1.5">
            <input type="datetime-local" step={1} value={procForm.fim} onChange={ev => setProc({ fim: ev.target.value })} className={campo} />
            <button type="button" onClick={() => setProc({ fim: agoraCampo() })} title="Hora final = agora"
              className={`${HOVER_BOTAO} shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white`}>Agora</button>
            {procForm.fim && (
              <button type="button" onClick={() => setProc({ fim: '' })} title="Deixar sem hora final"
                className={`${HOVER_BOTAO} shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white`}>Limpar</button>
            )}
          </div>
        </div>
        </div>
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

  const unicos = (l: string[]) => [...new Set(l.filter(Boolean))];
  const clientes = unicos(e.processos.map(p => p.cliente));
  const materiais = unicos(e.processos.map(p => p.material));
  const condicoes = unicos(e.processos.map(p => rotuloCondicao(p.condicao)));
  const campos: { rotulo: string; valor: string; cor: string; largo?: boolean }[] = [
    { rotulo: e.processos.length > 1 ? `Processos (${e.processos.length})` : 'Processo', valor: e.processos.map(p => `#${p.numeroProcesso}`).join(' • ') || '—', cor: 'text-white', largo: true },
    { rotulo: 'Caçamba', valor: e.processos.map(p => p.cacamba).join(' • ') || '—', cor: 'text-amber-200', largo: true },
    { rotulo: 'Cliente', valor: clientes.join(' • ') || '—', cor: 'text-white', largo: true },
    { rotulo: 'Galpão', valor: e.galpao || 'não informado', cor: 'text-emerald-200' },
    { rotulo: 'Material', valor: materiais.join(' • ') || '—', cor: 'text-white' },
    { rotulo: 'Condição', valor: condicoes.join(' • ') || '—', cor: 'text-white' },
    { rotulo: 'Peso', valor: `${kg(pesoExecucao(e))} kg`, cor: 'text-white' },
    { rotulo: 'Almoço', valor: e.almocoMin ? `${e.almocoMin} min` : '—', cor: 'text-orange-200' },
  ];
  if (hh !== null) campos.push({ rotulo: 'HH', valor: num(hh, 2), cor: 'text-sky-200' });
  if (prod !== null) campos.push({ rotulo: 'kg/HH', valor: kg(prod), cor: 'text-sky-200' });

  // Portal no <body>: a tela cobre tudo, como o Centro de Operação da rua.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-slate-950 text-white">
      {/* Cabeçalho e barra de comando — os mesmos do Centro de Operação da rua */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-500/30 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 px-6 py-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onFechar}
            className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:border-emerald-400`}>
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/20">
            <Icone className="h-6 w-6 text-emerald-400" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black sm:text-2xl">Centro de Operação — {titulo}</h2>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-black text-emerald-300">
                {e.operadores.length} {e.fim ? 'na equipe' : 'ativo(s)'}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-black ${e.fim
                ? 'border-slate-500/40 bg-slate-700/60 text-slate-200' : parada ? 'border-amber-400/30 bg-amber-500/20 text-amber-300' : 'border-emerald-400/20 bg-emerald-500/15 text-emerald-300'}`}>
                {e.fim ? `${titulo.toUpperCase()} FINALIZADO` : parada ? 'OPERAÇÃO PAUSADA' : 'OPERAÇÃO EM EXECUÇÃO'}
              </span>
            </div>
            <div className="mt-2 space-y-1.5">
              <div className="flex flex-wrap gap-2">
                {campos.map(c => (
                  <div key={c.rotulo} className={`rounded-xl border border-slate-600 bg-slate-950/80 px-2.5 py-1 ${c.largo ? 'max-w-[22rem]' : ''}`}>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">{c.rotulo}</div>
                    <div className={`text-sm font-black leading-tight ${c.cor} ${c.largo ? 'truncate' : ''}`} title={c.valor}>{c.valor}</div>
                  </div>
                ))}
              </div>
              <p className="text-sm font-semibold text-slate-200">
                <span>Iniciada em {dataHora(e.inicio)}</span>
                {e.fim && <span className="ml-2 text-slate-300">• Finalizada em {diaLocal(e.fim) !== diaLocal(e.inicio) ? dataHora(e.fim) : horaBR(e.fim)}</span>}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-bold text-emerald-300">
            <Clock className="h-4 w-4" /> Execução: {hm(execucaoMin)}
          </div>
          <BotaoBarra cor="bg-sky-600 hover:bg-sky-500" onClick={() => setCamera(n => n + 1)}>
            <Camera className="h-4 w-4" /> Tirar Foto (Câmera)
          </BotaoBarra>
          <BotaoBarra cor="bg-sky-900 hover:bg-sky-800" onClick={() => midiasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <Images className="h-4 w-4" /> Ver Fotos e Vídeos
          </BotaoBarra>
          <BotaoBarra cor="bg-orange-600 hover:bg-orange-500" onClick={() => void lancarAlmoco()} disabled={enviando}>
            <UtensilsCrossed className="h-4 w-4" /> Lançar Almoço
          </BotaoBarra>
          <BotaoBarra cor="bg-violet-600 hover:bg-violet-500" onClick={() => onCorrigirTudo(e)}
            title={master ? 'Abre o formulário completo da execução' : 'Abre o formulário completo; a correção vai para o Master aprovar'}>
            <Pencil className="h-4 w-4" /> Corrigir processo
          </BotaoBarra>
          <BotaoBarra cor="bg-rose-700 hover:bg-rose-600" onClick={() => void onExcluir(e)}
            title={master ? 'Excluir esta execução' : 'Pedir ao Master a exclusão desta execução'}>
            <Trash2 className="h-4 w-4" /> Excluir Processo
          </BotaoBarra>
          {!e.fim && (parada ? (
            <BotaoBarra cor="bg-emerald-600 hover:bg-emerald-500" onClick={() => void operacao({ acao: 'retomar' }, 'Operação retomada.')} disabled={enviando}>
              <Play className="h-4 w-4" /> Retomar Operação
            </BotaoBarra>
          ) : (
            <BotaoBarra cor="bg-amber-500 hover:bg-amber-400 text-slate-950" onClick={() => setEscolhendoParada(v => !v)} disabled={enviando}>
              <PauseCircle className="h-4 w-4" /> Pausar Operação
            </BotaoBarra>
          ))}
          {!e.fim && master && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-slate-900 px-2 py-1 text-xs font-bold text-emerald-200" title="Hora de fim (só Master): use quando o apontador esqueceu de finalizar">
              Fim em
              <input type="datetime-local" step={1} value={fimMaster} onChange={ev => setFimMaster(ev.target.value)}
                onFocus={() => { if (!fimMaster) setFimMaster(agoraCampo()); }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white" />
            </label>
          )}
          {!e.fim && (
            <BotaoBarra cor="bg-emerald-700 hover:bg-emerald-600" onClick={() => void finalizar()} disabled={enviando}
              title={exigeEvidencia ? 'Precisa de pelo menos 1 foto ou vídeo para finalizar' : undefined}>
              <Flag className="h-4 w-4" /> Finalizar {titulo}
            </BotaoBarra>
          )}
          <BotaoBarra cor="bg-slate-800 hover:bg-slate-700" onClick={abrirAlterar}>
            <Edit3 className="h-4 w-4" /> {editandoPeso ? 'Fechar Edição' : 'Alterar / Editar'}
          </BotaoBarra>
          <BotaoBarra cor="border border-rose-500/40 bg-rose-600/20 text-rose-200 hover:bg-rose-600/30" onClick={onFechar}>
            <X className="h-4 w-4" /> Fechar Tela
          </BotaoBarra>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl flex-1 space-y-6 overflow-y-auto p-6">
        {escolhendoParada && !parada && !e.fim && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-950/40 p-4 text-sm text-amber-100">
            <span className="font-bold">Motivo da parada da equipe:</span>
            {MOTIVOS_PARADA_LOTE.map(t => (
              <button key={t.motivo} type="button" disabled={enviando}
                onClick={() => { setEscolhendoParada(false); void operacao({ acao: 'pausar', motivo: t.motivo }, `Equipe parada: ${t.rotulo}.`); }}
                className={`${HOVER_BOTAO} rounded-xl border border-amber-400/40 px-4 py-2.5 font-black text-amber-100 hover:bg-amber-500/20`}>
                {t.rotulo}
              </button>
            ))}
            <button type="button" onClick={() => setEscolhendoParada(false)}
              className={`${HOVER_BOTAO} ml-auto rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800`}>
              Cancelar
            </button>
          </div>
        )}
        {parada && !e.fim && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-bold text-amber-100">
            Equipe parada desde {horaBR(parada.inicio)} — {parada.motivo}. O tempo parado não conta como hora trabalhada. Clique em "Retomar Operação" para voltar.
          </p>
        )}
        {!master && e.fim && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-100">
            Execução finalizada: correção ou exclusão aqui vira pedido para o Master aprovar. Fotos e vídeos são livres.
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

        {/* Alterar / Editar: peso de cada processo, como na rua */}
        {editandoPeso && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-slate-900 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Package className="h-5 w-5 text-amber-400" />
              {e.processos.map((p, i) => (
                <label key={p.id ?? i} className="flex items-center gap-2 text-xs font-bold text-white">
                  Peso #{p.numeroProcesso}:
                  <input value={pesos[i] ?? ''} inputMode="decimal" onChange={ev => setPesos(l => l.map((x, j) => (j === i ? ev.target.value : x)))}
                    className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />
                </label>
              ))}
            </div>
            <button type="button" onClick={() => void salvarPesos()} disabled={enviando}
              className={`${HOVER_BOTAO} inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50`}>
              <Check className="h-4 w-4" /> Salvar Alteração
            </button>
          </div>
        )}

        {/* Adicionar Efetivo — igual ao da rua */}
        <form onSubmit={ev => { ev.preventDefault(); setEditandoPessoa(null); void salvarPessoa(true); }}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-500/25 bg-slate-900/90 p-4">
          <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
            <Truck className="h-4 w-4" /> <span>Adicionar Efetivo no {titulo}:</span>
          </div>
          <FuncaoSelect value={pessoaFuncao} onChange={f => { setPessoaFuncao(f); if (editandoPessoa !== null) setEditandoPessoa(null); }} className="w-52 !rounded-xl" />
          <input value={editandoPessoa === null ? pessoaNome : ''} onChange={ev => { setEditandoPessoa(null); setPessoaNome(ev.target.value); }}
            placeholder="Nome do colaborador..." list={LISTA_COLABORADORES_ID} autoComplete="off" aria-label="Nome do novo colaborador"
            className="min-w-[200px] flex-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none" />
          <button type="submit" disabled={enviando}
            className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-50`}>
            <UserPlus className="h-4 w-4" /> <span>+ Adicionar Colaborador</span>
          </button>
        </form>

        {/* Vários de uma vez: quem está hoje no galpão (toque para marcar). */}
        {!e.fim && (
          <SugestoesDoGalpao galpao={e.galpao} jaNaEquipe={e.operadores} disabled={enviando}
            onAdicionar={async nomes => {
              const novos = nomes.map(n => rotuloComFuncao(n, pessoaFuncao));
              const oQue = novos.length === 1 ? `Incluir ${novos[0]} na equipe` : `Incluir ${novos.length} pessoas na equipe: ${novos.join(', ')}`;
              if (await enviar({ operadores: [...e.operadores, ...novos] }, oQue)) atualizarColaboradoresHoje();
            }} />
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Equipe */}
          <div className={`space-y-3 rounded-2xl border p-5 ${e.fim ? 'border-slate-500/30 bg-slate-900/70' : parada ? 'border-amber-500/25 bg-slate-900/70' : 'border-emerald-500/25 bg-slate-900/70'}`}>
            <h4 className={`text-xs font-extrabold uppercase tracking-wider ${e.fim ? 'text-slate-200' : parada ? 'text-amber-400' : 'text-emerald-400'}`}>
              {e.fim ? '⚪ Equipe do processo' : parada ? `🟡 Em Pausa — ${parada.motivo}` : '🟢 Em Execução'} ({e.operadores.length})
            </h4>
            {e.operadores.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Nenhum colaborador. Adicione acima.</p>
            ) : (
              <div className="space-y-2.5">
                {e.operadores.map((o, i) => (
                  <div key={`${o}-${i}`} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${e.fim
                    ? 'border-slate-700 bg-slate-950/60' : parada ? 'border-amber-500/30 bg-amber-950/25' : 'border-emerald-500/30 bg-emerald-950/25'}`}>
                    {editandoPessoa === i ? editorPessoa : (
                      <>
                        <div>
                          <p className="text-sm font-black text-white">
                            {o.replace(/\s*\([^)]*\)\s*$/, '')}
                            <span className="ml-2 rounded-md border border-slate-700 px-1.5 py-0.5 text-xs font-bold text-slate-300">{funcaoDoNome(o)}</span>
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-emerald-300">{e.fim ? 'Trabalhou' : 'Tempo ativo'}: {hm(execucaoMin)}</p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            Entrou: {dataHora(e.inicio)}{e.fim && <> • saiu: {dataHora(e.fim)}</>}
                          </p>
                        </div>
                        {controlesPessoa(i)}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Processos (caçambas) */}
          <div className="space-y-3 rounded-2xl border border-amber-500/25 bg-slate-900/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">🟡 Processos (caçambas) ({e.processos.length})</h4>
              <button type="button" onClick={abrirNovoProc}
                className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-500`}>
                <PackagePlus className="h-4 w-4" /> Adicionar processo
              </button>
            </div>
            <div className="space-y-2.5">
              {e.processos.map((p, i) => (
                <div key={p.id ?? i}>
                  {editandoProc === i ? editorProcesso : (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4">
                      <div>
                        <p className="text-sm font-black text-white">#{p.numeroProcesso} <span className="font-bold text-slate-300">• {p.cliente}</span></p>
                        <p className="mt-0.5 text-xs font-bold text-amber-200">Caçamba {p.cacamba} • {kg(p.pesoKg)} kg</p>
                        <p className="mt-0.5 text-xs text-slate-400">{p.material} • {rotuloCondicao(p.condicao)}{p.rua ? ` • Rua ${p.rua}` : ''}</p>
                        {(() => {
                          const h = horarioDoProcesso(p, e);
                          return (
                            <p className="mt-1 text-xs font-bold text-slate-200">
                              <Clock className="mr-1 inline h-3.5 w-3.5 text-cyan-300" />
                              Início {dataHora(h.inicio)} • Fim {h.fim
                                ? (diaLocal(h.fim) !== diaLocal(h.inicio) ? dataHora(h.fim) : horaBR(h.fim))
                                : <span className="text-amber-300">em andamento</span>}
                            </p>
                          );
                        })()}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {!horarioDoProcesso(p, e).fim && (
                          <button type="button" onClick={() => void fimAgoraProc(i)} title="Lançar a hora final deste processo agora"
                            className={`${HOVER_BOTAO} inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-2 text-xs font-black text-white hover:bg-emerald-600`}>
                            <Flag className="h-3.5 w-3.5" /> Fim agora
                          </button>
                        )}
                        <button type="button" onClick={() => abrirEdicaoProc(i)} title="Editar processo (dados, início e fim)" aria-label={`Editar processo ${p.numeroProcesso}`}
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
            {e.observacao && <p className="text-xs text-slate-400">Obs.: {e.observacao}</p>}
          </div>
        </div>

        {faltaEvidencia && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-rose-500/70 bg-rose-950/60 p-4 text-rose-100">
            <Camera className="h-6 w-6 shrink-0 text-rose-300" />
            <div className="min-w-[220px] flex-1">
              <p className="text-base font-black">Falta a foto ou o vídeo para finalizar o Monte</p>
              <p className="text-sm">Tire pelo menos 1 foto ou grave 1 vídeo aqui embaixo. Depois clique de novo em "Finalizar {titulo}".</p>
            </div>
            <BotaoBarra cor="bg-sky-600 hover:bg-sky-500" onClick={() => setCamera(n => n + 1)}>
              <Camera className="h-4 w-4" /> Tirar Foto (Câmera)
            </BotaoBarra>
            <button type="button" onClick={() => setFaltaEvidencia(false)} aria-label="Fechar aviso" className="text-rose-300 hover:text-white"><X className="h-5 w-5" /></button>
          </div>
        )}

        {/* Fotos e vídeos */}
        <section ref={midiasRef} className="scroll-mt-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <MidiasEvidencia comFotos dono={{ processoId: null, rua: `MU-${e.id}` }} abrirCamera={camera}
            obrigatoria={exigeEvidencia && !e.fim ? 'obrigatório pelo menos 1 para finalizar o Monte.' : undefined} />
        </section>
      </div>
    </div>,
    document.body,
  );
};
