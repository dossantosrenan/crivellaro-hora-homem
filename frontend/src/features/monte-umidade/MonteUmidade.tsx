/**
 * <MonteUmidade tipo="MONTE" | "UMIDADE" /> — abas "Monte" e "Umidade" do Iniciar Processo
 * (o mesmo formulário para os dois; cada um tem as suas execuções).
 *
 * Uma EXECUÇÃO tem a equipe (nome + função), o horário (início, fim, almoço) e
 * VÁRIOS processos (caçambas) feitos nesse período. A tela mostra, por dia,
 * quantas caçambas e processos houve e quantas horas a equipe levou.
 *
 * Cliente, material e nome do colaborador aceitam texto livre; cliente e material
 * novos são cadastrados automaticamente ao lançar (aparecem para todos depois).
 * O Master edita e exclui qualquer execução na hora; os demais mandam o pedido para o Master aprovar.
 *
 * Botões inteligentes (dez/2026, iguais aos da Rua e do Manual): cada execução abre o
 * "Centro de Operação" (<CentroExecucaoMU />) com Tirar Foto, Corrigir execução, Excluir
 * Execução e lápis/lixeira por colaborador e por processo.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CalendarDays, ChevronDown, ChevronRight, Copy, Download, Droplets, Loader2, Mountain, PackagePlus, Pencil, RefreshCw, Save, Scale,
  SquareArrowOutUpRight, Trash2, UserPlus, Video, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { MidiasEvidencia } from '../evidencias/MidiasEvidencia';
import { normalizarNomeCliente } from '../clientes/clientes';
import { recarregarClientes, useTodosClientes } from '../clientes/useClientesCadastrados';
import { LISTA_COLABORADORES_ID } from '../colaboradores/ColaboradoresSugestoes';
import { SugestoesDoGalpao } from '../colaboradores-galpao/SugestoesDoGalpao';
import { FUNCAO_PADRAO, FUNCOES_OPERACIONAIS, GALPOES, funcaoDoNome, rotuloComFuncao } from '../funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { RUAS_PRODUCAO } from '../ruas/ruas';
import {
  CONDICOES, Condicao, ExecucaoMU, ProcessoMU, TipoMonteUmidade, diaLocal, horaHomem, kgPorHH, mesLocal, minutosLiquidos, pesoExecucao,
  qtdCacambas, qtdPessoas, resumirPor, resumoPorDia, rotuloCondicao, totais,
} from './monteUmidadeEngine';
import { normalizarMaterial, recarregarMateriais, useTodosMateriais } from './useMateriais';
import { CentroExecucaoMU, HOVER_BOTAO } from './CentroExecucaoMU';
import { CartoesStartParada } from '../start-parada/CartoesStartParada';
import { horarioProprio, paradaAberta } from './monteUmidadeEngine';
import { MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import { CartaoEmExecucao, GradeCartoes, ListaVazia } from '../em-execucao/CartaoEmExecucao';

const API = '/operations/monte-umidade/execucoes';
const API_CADASTROS = '/operations/cadastros-rapidos';
const TITULO: Record<TipoMonteUmidade, string> = { MONTE: 'Monte', UMIDADE: 'Umidade' };

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-400';
const rotulo = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-400';

const p2 = (n: number) => String(n).padStart(2, '0');
const hojeISO = () => diaLocal(new Date().toISOString());
const mesAtual = () => hojeISO().slice(0, 7);
const agoraHMS = () => new Date().toTimeString().slice(0, 8);
const horaLocal = (iso: string) => new Date(iso).toTimeString().slice(0, 8);
const diaBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const diaSemana = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const kg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hm = (min: number) => `${Math.floor(min / 60)}h ${p2(Math.round(min % 60))}m`;
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const pct = (n: number) => `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const comSegundos = (h: string) => (h.length === 5 ? `${h}:00` : h);

interface PessoaForm { nome: string; funcao: string; }
interface ProcessoForm {
  cliente: string; numeroProcesso: string; cacamba: string; material: string; pesoKg: string; rua: string; condicao: Condicao;
  /** Horário próprio do processo (vem do Centro de Operação); mantido ao corrigir a execução. */
  horario?: { inicio: string; fim: string | null } | null;
}
interface Formulario {
  tipo: TipoMonteUmidade;
  equipe: PessoaForm[];
  dataInicio: string; horaInicio: string; dataFim: string; horaFim: string; almocoMin: string;
  galpao: string; observacao: string;
  processos: ProcessoForm[];
}

const processoVazio = (): ProcessoForm => ({ cliente: '', numeroProcesso: '', cacamba: '', material: 'PAPELÃO', pesoKg: '', rua: '', condicao: 'SECO' });
const pessoaVazia = (): PessoaForm => ({ nome: '', funcao: FUNCAO_PADRAO });

const vazio = (tipo: TipoMonteUmidade, galpao?: string): Formulario => ({
  tipo, equipe: [pessoaVazia()],
  dataInicio: hojeISO(), horaInicio: agoraHMS(), dataFim: '', horaFim: '', almocoMin: '0',
  galpao: galpao && (GALPOES as readonly string[]).includes(galpao) ? galpao : '', observacao: '',
  processos: [processoVazio()],
});

/** "João (Tratorista)" → { nome: "João", funcao: "Tratorista" }. */
function pessoaDoRotulo(r: string): PessoaForm {
  const funcao = funcaoDoNome(r);
  const nome = funcao === FUNCAO_PADRAO ? r : r.replace(/\s*\([^)]*\)\s*$/, '');
  return { nome, funcao };
}

function paraFormulario(e: ExecucaoMU): Formulario {
  return {
    tipo: e.tipo === 'UMIDADE' ? 'UMIDADE' : 'MONTE',
    equipe: e.operadores.length ? e.operadores.map(pessoaDoRotulo) : [pessoaVazia()],
    dataInicio: diaLocal(e.inicio), horaInicio: horaLocal(e.inicio),
    dataFim: e.fim ? diaLocal(e.fim) : '', horaFim: e.fim ? horaLocal(e.fim) : '',
    almocoMin: String(e.almocoMin ?? 0), galpao: e.galpao ?? '', observacao: e.observacao ?? '',
    processos: e.processos.length ? e.processos.map(p => ({
      cliente: p.cliente, numeroProcesso: p.numeroProcesso, cacamba: p.cacamba, material: p.material,
      pesoKg: String(p.pesoKg), rua: p.rua ?? '', condicao: (p.condicao as Condicao) ?? 'SECO',
      horario: horarioProprio(p, e),
    })) : [processoVazio()],
  };
}

const processoPreenchido = (p: ProcessoForm) => !!(p.cliente.trim() || p.numeroProcesso.trim() || p.cacamba.trim() || p.pesoKg.trim());

function montarCorpo(f: Formulario): { corpo?: Record<string, unknown> & { processos: ProcessoMU[] }; erro?: string } {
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
  const operadores = f.equipe.filter(p => p.nome.trim()).map(p => rotuloComFuncao(p.nome.replace(/\s+/g, ' ').trim(), p.funcao));
  // Execução em aberto (Start em lote) pode ficar sem equipe/caçamba por enquanto.
  if (!operadores.length && fim) return { erro: 'Informe pelo menos um colaborador na equipe.' };

  const linhas = f.processos.filter(processoPreenchido);
  if (!linhas.length && fim) return { erro: 'Adicione pelo menos um processo (caçamba).' };
  if (!linhas.length && !operadores.length) return { erro: 'Informe a equipe ou pelo menos um processo.' };
  const processos: ProcessoMU[] = [];
  for (const [i, p] of linhas.entries()) {
    const n = `Processo ${i + 1}`;
    if (p.cliente.trim().length < 2) return { erro: `${n}: informe o cliente.` };
    if (!p.numeroProcesso.trim()) return { erro: `${n}: informe o nº do processo.` };
    if (!p.cacamba.trim()) return { erro: `${n}: informe a caçamba.` };
    if (!p.material.trim()) return { erro: `${n}: informe o material.` };
    const peso = Number(p.pesoKg.replace(/\./g, '').replace(',', '.') || 0);
    if (!Number.isFinite(peso) || peso < 0) return { erro: `${n}: peso inválido.` };
    processos.push({
      cliente: normalizarNomeCliente(p.cliente), numeroProcesso: p.numeroProcesso.trim(), cacamba: p.cacamba.trim(),
      material: normalizarMaterial(p.material), pesoKg: peso, rua: p.rua.trim(), condicao: p.condicao,
      ...(p.horario ?? {}),
    });
  }
  return {
    corpo: {
      tipo: f.tipo, inicio: inicio.toISOString(), fim: fim ? fim.toISOString() : null, almocoMin: almoco,
      operadores, galpao: f.galpao || null, observacao: f.observacao.trim() || null, processos,
    },
  };
}

/**
 * modo (pedido do Renan, dez/2026 — "Iniciar só lança"):
 *  - lancar:      Start/Parada e formulário (tela Iniciar Processo). Sem a lista.
 *  - execucao:    só as execuções abertas, em cartões; clicar abre o Centro de Operação (tela Em Execução).
 *  - finalizados: só as execuções terminadas do mês, em tabela (tela Ruas Finalizadas).
 * Corrigir (lápis) abre o formulário também em Em Execução e Ruas Finalizadas.
 */
export type ModoMU = 'lancar' | 'execucao' | 'finalizados';

interface Props { tipo: TipoMonteUmidade; usuario: string; perfil: string; galpaoPadrao?: string; modo?: ModoMU }

/** Execuções abertas podem ter começado no mês passado: lê os últimos 62 dias. */
const janelaAbertas = () => {
  const d = new Date(); d.setDate(d.getDate() - 62);
  const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
  return { de: diaLocal(d.toISOString()), ate: diaLocal(amanha.toISOString()) };
};

export const MonteUmidade: React.FC<Props> = ({ tipo, usuario, perfil, galpaoPadrao, modo = 'lancar' }) => {
  const master = perfil === 'Master';
  const titulo = TITULO[tipo];
  const Icone = tipo === 'MONTE' ? Mountain : Droplets;
  const LISTA_CLIENTES = `${tipo}-clientes`;
  const LISTA_MATERIAIS = `${tipo}-materiais`;
  const LISTA_RUAS = `${tipo}-ruas`;
  const clientes = useTodosClientes();
  const materiais = useTodosMateriais();

  const [mes, setMes] = useState(mesAtual);
  const [execucoes, setExecucoes] = useState<ExecucaoMU[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [form, setForm] = useState<Formulario>(() => vazio(tipo, galpaoPadrao));
  const [editando, setEditando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [centroId, setCentroId] = useState<string | null>(null);
  const centro = centroId ? execucoes.find(x => x.id === centroId) ?? null : null;

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      if (modo === 'finalizados') {
        const lista = await api.get<ExecucaoMU[]>(`${API}?mes=${mes}&tipo=${tipo}`);
        setExecucoes(lista.filter(e => mesLocal(e.inicio) === mes));
      } else {
        const { de, ate } = janelaAbertas();
        setExecucoes(await api.get<ExecucaoMU[]>(`${API}?de=${de}&ate=${ate}&tipo=${tipo}`));
      }
      setErroLista(null);
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : 'Não foi possível carregar as execuções.');
    } finally {
      setCarregando(false);
    }
  }, [mes, tipo, modo]);

  useEffect(() => { carregar(); }, [carregar]);

  const set = <K extends keyof Formulario>(k: K, v: Formulario[K]) => setForm(f => ({ ...f, [k]: v }));
  const setPessoa = (i: number, p: Partial<PessoaForm>) => setForm(f => ({ ...f, equipe: f.equipe.map((x, j) => (j === i ? { ...x, ...p } : x)) }));
  const setProcesso = (i: number, p: Partial<ProcessoForm>) => setForm(f => ({ ...f, processos: f.processos.map((x, j) => (j === i ? { ...x, ...p } : x)) }));
  // Qualquer perfil corrige ou exclui qualquer execução; quem não é Master manda para aprovação (decisão do Renan, dez/2026).
  const podeEditar = (_e: ExecucaoMU) => true;
  /** Pedido ao Master. Devolve null (cancelado), 'PENDENTE' (aguarda aprovação) ou o status já aplicado. */
  const pedirAoMaster = async (tipo: 'MU_EDITAR' | 'MU_EXCLUIR', alvoId: string, depois?: unknown): Promise<string | null> => {
    const motivo = window.prompt(tipo === 'MU_EDITAR' ? 'Motivo da correção (o Master vai ler antes de aprovar):' : 'Motivo da exclusão (o Master vai ler antes de aprovar):', '');
    if (motivo === null) return null;
    if (motivo.trim().length < 5) { window.alert('Motivo muito curto (mín. 5 letras). Nada foi enviado.'); return null; }
    const r = await api.post<{ status: string }>('/operations/solicitacoes', { tipo, alvoId, motivo: motivo.trim(), depois });
    return r?.status ?? 'PENDENTE';
  };

  const cancelar = () => { setEditando(null); setForm(vazio(tipo, galpaoPadrao)); setErro(null); };

  /** Cliente e material digitados que não estão na lista entram no cadastro (para todos). */
  const cadastrarNovos = (processos: ProcessoMU[]) => {
    const conhecidosC = new Set(clientes.map(normalizarNomeCliente));
    const conhecidosM = new Set(materiais.map(normalizarMaterial));
    const novosC = [...new Set(processos.map(p => p.cliente).filter(c => !conhecidosC.has(normalizarNomeCliente(c))))];
    const novosM = [...new Set(processos.map(p => p.material).filter(m => !conhecidosM.has(normalizarMaterial(m))))];
    Promise.all(novosC.map(nome => api.post(`${API_CADASTROS}/clientes`, { nome }).catch(() => undefined)))
      .then(() => novosC.length && recarregarClientes());
    Promise.all(novosM.map(nome => api.post(`${API_CADASTROS}/materiais`, { nome }).catch(() => undefined)))
      .then(() => novosM.length && recarregarMateriais());
  };

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const { corpo, erro: erroForm } = montarCorpo(form);
    if (!corpo) { setErro(erroForm ?? 'Confira os dados.'); return; }
    // Monte só finaliza com foto ou vídeo: lança em aberto e finaliza no Centro de Operação (o servidor confere também).
    if (!editando && corpo.tipo === 'MONTE' && corpo.fim) {
      setErro('Para finalizar o Monte é preciso pelo menos 1 foto ou 1 vídeo. Deixe a hora de fim vazia, lance, abra o Centro de Operação, tire a foto ou grave o vídeo e clique em "Finalizar Monte".');
      return;
    }
    setSalvando(true); setErro(null);
    try {
      if (editando && !master) {
        const st = await pedirAoMaster('MU_EDITAR', editando, corpo);
        if (!st) return;
        setAviso(st === 'PENDENTE' ? 'Correção enviada para o Master aprovar. Ela só vale depois da aprovação.' : 'Execução atualizada.');
        window.setTimeout(() => setAviso(null), 6000);
        cancelar();
        if (st !== 'PENDENTE') await carregar();
        return;
      }
      if (editando) await api.put(`${API}/${editando}`, corpo);
      else await api.post(API, corpo);
      cadastrarNovos(corpo.processos);
      setAviso(editando
        ? (corpo.tipo !== tipo ? `Execução movida para ${TITULO[corpo.tipo as TipoMonteUmidade]}.` : 'Execução atualizada.')
        : `Execução lançada com ${corpo.processos.length} processo(s).`);
      window.setTimeout(() => setAviso(null), 5000);
      cancelar();
      await carregar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  const editar = (e: ExecucaoMU) => {
    setCentroId(null);
    setEditando(e.id); setForm(paraFormulario(e)); setErro(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const excluir = async (e: ExecucaoMU) => {
    if (!master) {
      if (!window.confirm(`Pedir ao Master a exclusão da execução de ${diaBR(e.inicio)} ${horaBR(e.inicio)}? Ela só é apagada se o Master aprovar.`)) return;
      try {
        const st = await pedirAoMaster('MU_EXCLUIR', e.id);
        if (st === 'PENDENTE') {
          setAviso('Pedido de exclusão enviado para o Master aprovar.');
          window.setTimeout(() => setAviso(null), 6000);
          if (centroId === e.id) window.alert('Pedido de exclusão enviado para o Master aprovar. A execução só some depois da aprovação.');
        } else if (st) {
          if (centroId === e.id) setCentroId(null);
          await carregar();
        }
      } catch (err) {
        setErro(err instanceof Error ? err.message : 'Não foi possível enviar o pedido.');
      }
      return;
    }
    if (!window.confirm(`Excluir a execução de ${diaBR(e.inicio)} ${horaBR(e.inicio)} com ${e.processos.length} processo(s)?`)) return;
    try {
      await api.del(`${API}/${e.id}`);
      if (editando === e.id) cancelar();
      if (centroId === e.id) setCentroId(null);
      await carregar();
    } catch (err) {
      setErroLista(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  };

  /** Start em lote: abre N execuções agora (equipe e caçambas entram depois, no Centro de Operação). */
  const startEmLote = async (_ids: string[], quantidade: number) => {
    const g = galpaoPadrao && (GALPOES as readonly string[]).includes(galpaoPadrao) ? galpaoPadrao : null;
    const inicio = new Date().toISOString();
    try {
      const criadas: ExecucaoMU[] = [];
      for (let i = 0; i < quantidade; i++) {
        criadas.push(await api.post<ExecucaoMU>(API, { tipo, inicio, fim: null, almocoMin: 0, operadores: [], galpao: g, observacao: null, processos: [] }));
      }
      setMes(mesAtual());
      await carregar();
      setAviso(`Start dado em ${quantidade} equipe(s) às ${horaBR(inicio)}. Abra cada uma para lançar a equipe e as caçambas.`);
      window.setTimeout(() => setAviso(null), 8000);
      if (criadas.length === 1) setCentroId(criadas[0].id);
    } catch (err) {
      setErroLista(err instanceof Error ? err.message : 'Não foi possível dar o start.');
    }
  };

  /** Parada em lote: mesma regra da rua (a equipe fica parada até "Retomar Operação"). */
  const pararEmLote = async (ids: string[], motivo: string) => {
    const erros: string[] = [];
    for (const id of ids) {
      try { await api.post(`${API}/${id}/operacao`, { acao: 'pausar', motivo }); }
      catch (err) { erros.push(err instanceof Error ? err.message : 'falha'); }
    }
    await carregar();
    if (erros.length) setErroLista(`Algumas não pararam: ${erros.join(' | ')}`);
    else { setAviso(`Parada (${motivo}) lançada em ${ids.length} equipe(s).`); window.setTimeout(() => setAviso(null), 6000); }
  };

  const alternar = (id: string) => setAbertas(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });


  const preenchidos = form.processos.filter(processoPreenchido);
  const pesoForm = preenchidos.reduce((s, p) => s + (Number(p.pesoKg.replace(/\./g, '').replace(',', '.')) || 0), 0);

  const abertasLista = execucoes.filter(x => !x.fim);
  const finalizadas = execucoes.filter(x => !!x.fim);

  const th = 'px-2 py-2 font-bold';
  const td = 'px-2 py-1.5';

  return (
    <section className="rounded-2xl border border-cyan-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5 space-y-5">
      <datalist id={LISTA_CLIENTES}>{clientes.map(c => <option key={c} value={c} />)}</datalist>
      <datalist id={LISTA_MATERIAIS}>{materiais.map(m => <option key={m} value={m} />)}</datalist>
      <datalist id={LISTA_RUAS}>{RUAS_PRODUCAO.map(r => <option key={r} value={r} />)}</datalist>

      <div>
        <h2 className="flex items-center gap-2 text-lg font-black">
          <Icone className="h-5 w-5 text-cyan-400" /> {titulo}
        </h2>
        <p className="text-sm text-slate-400">
          {modo === 'execucao'
            ? 'Equipes trabalhando agora. Toque numa para abrir o Centro de Operação (equipe, caçambas, almoço, parada, fotos e finalizar).'
            : modo === 'finalizados'
            ? 'Execuções já finalizadas no mês. Abra para ver tudo, corrigir (vai para o Master aprovar) ou ver fotos.'
            : 'Lance uma execução por equipe: quem trabalhou, o horário e os processos (caçambas). Hora-homem = tempo líquido (sem almoço e paradas) × pessoas.'}
        </p>
        {modo === 'lancar' && (
          <p className="mt-1 text-sm font-semibold text-cyan-200/90">
            O que já foi lançado fica em <strong>Em Execução</strong> (rodando) e em <strong>Ruas Finalizadas</strong> (terminado).
          </p>
        )}
      </div>

      {modo === 'lancar' && <CartoesStartParada
        plural="equipes"
        startPorQuantidade
        itens={execucoes.filter(x => !x.fim).map(x => {
          const parada = paradaAberta(x);
          return {
            id: x.id,
            rotulo: `${diaBR(x.inicio)} ${horaBR(x.inicio).slice(0, 5)}`,
            sub: parada ? `Parada: ${parada.motivo}` : (x.operadores.length ? x.operadores.map(o => o.replace(/\s*\([^)]*\)\s*$/, '')).join(', ') : 'sem equipe ainda'),
            podeStart: false,
            podeParar: !parada,
          };
        })}
        onStart={startEmLote}
        onParar={pararEmLote}
      />}
      {aviso && !editando && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">{aviso}</p>}

      {(modo === 'lancar' || editando) && <form onSubmit={salvar} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-cyan-200">{editando ? (master ? 'Editar execução' : 'Corrigir execução (vai para aprovação do Master)') : 'Nova execução'}</h3>
          {editando && (
            <button type="button" onClick={cancelar} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-800">
              <X className="h-3.5 w-3.5" /> Cancelar edição
            </button>
          )}
        </div>

        {editando && (
          <div>
            <label className={rotulo}>Processo (mude para mover a execução de aba)</label>
            <div className="grid grid-cols-2 gap-1 md:w-1/2">
              {(['MONTE', 'UMIDADE'] as TipoMonteUmidade[]).map(x => (
                <button key={x} type="button" onClick={() => set('tipo', x)}
                  className={`${HOVER_BOTAO} rounded-lg border px-2 py-2 text-xs font-bold ${form.tipo === x
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-slate-700 bg-slate-950 text-slate-400'}`}>
                  {TITULO[x]}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 1. Equipe */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wide text-cyan-300">
              1. Equipe ({form.equipe.filter(p => p.nome.trim()).length})
            </h4>
            <button type="button" onClick={() => set('equipe', [...form.equipe, pessoaVazia()])}
              className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black hover:bg-emerald-500`}>
              <UserPlus className="h-4 w-4" /> Adicionar colaborador
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {form.equipe.map((p, i) => (
              <div key={i} className="flex gap-1">
                <input list={LISTA_COLABORADORES_ID} value={p.nome} onChange={e => setPessoa(i, { nome: e.target.value })}
                  placeholder="Nome (busque ou digite)" className={campo} />
                <FuncaoSelect value={p.funcao} onChange={f => setPessoa(i, { funcao: f })} className="w-44 shrink-0 !rounded-lg" />
                {form.equipe.length > 1 && (
                  <button type="button" title="Remover" onClick={() => set('equipe', form.equipe.filter((_, j) => j !== i))}
                    className="shrink-0 rounded-lg border border-slate-700 px-2 text-slate-400 hover:border-rose-400 hover:text-rose-300">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Funções: {FUNCOES_OPERACIONAIS.join(', ')}. Se o nome não aparecer na lista, digite normalmente.</p>
          {/* Vários de uma vez: quem está hoje no galpão (toque para marcar). */}
          <div className="mt-2">
            <SugestoesDoGalpao galpao={form.galpao || galpaoPadrao} jaNaEquipe={form.equipe.map(p => p.nome).filter(Boolean)}
              onAdicionar={nomes => setForm(f => {
                const preenchidos = f.equipe.filter(p => p.nome.trim());
                return { ...f, equipe: [...preenchidos, ...nomes.map(nome => ({ ...pessoaVazia(), nome }))] };
              })} />
          </div>
        </div>

        {/* 2. Horário */}
        <div>
          <h4 className="mb-2 text-xs font-black uppercase tracking-wide text-cyan-300">2. Horário da execução</h4>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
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
                  className="shrink-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs font-bold text-slate-300 hover:border-cyan-400">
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
              <div className="grid grid-cols-4 gap-1">
                {GALPOES.map(g => (
                  <button key={g} type="button" title={form.galpao === g ? 'Clique de novo para tirar o galpão' : `Galpão ${g}`}
                    onClick={() => set('galpao', form.galpao === g ? '' : g)}
                    className={`${HOVER_BOTAO} rounded-lg border px-1 py-2 text-xs font-black ${form.galpao === g
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-cyan-400/60 hover:bg-slate-900 hover:text-white'}`}>
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <div className="col-span-2">
              <label className={rotulo}>Observação</label>
              <input value={form.observacao} onChange={e => set('observacao', e.target.value)} placeholder="Opcional" className={campo} />
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">Sem hora de fim, a execução fica em aberto e pode ser completada depois. Data de fim vazia = mesmo dia do início.</p>
        </div>

        {/* 3. Processos */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wide text-cyan-300">
              3. Processos desta execução ({preenchidos.length} processo(s) · {qtdCacambas(preenchidos)} caçamba(s) · {kg(pesoForm)} kg)
            </h4>
            <button type="button" onClick={() => set('processos', [...form.processos, processoVazio()])}
              className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-black hover:bg-emerald-500`}>
              <PackagePlus className="h-4 w-4" /> Adicionar processo
            </button>
          </div>
          <div className="space-y-2">
            {form.processos.map((p, i) => (
              <div key={i} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-slate-400">Processo {i + 1}</span>
                  <div className="flex gap-1">
                    <button type="button" title="Duplicar (mesmo cliente e material)"
                      onClick={() => setForm(f => ({ ...f, processos: [...f.processos.slice(0, i + 1), { ...p, numeroProcesso: '', cacamba: '', pesoKg: '' }, ...f.processos.slice(i + 1)] }))}
                      className="rounded-md border border-slate-700 p-1 text-slate-400 hover:border-cyan-400 hover:text-cyan-200">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {form.processos.length > 1 && (
                      <button type="button" title="Remover processo" onClick={() => set('processos', form.processos.filter((_, j) => j !== i))}
                        className="rounded-md border border-slate-700 p-1 text-slate-400 hover:border-rose-400 hover:text-rose-300">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
                  <div className="col-span-2">
                    <label className={rotulo}>Cliente</label>
                    <input list={LISTA_CLIENTES} value={p.cliente} onChange={e => setProcesso(i, { cliente: e.target.value })} placeholder="Busque ou digite" className={campo} />
                  </div>
                  <div>
                    <label className={rotulo}>Nº processo</label>
                    <input value={p.numeroProcesso} onChange={e => setProcesso(i, { numeroProcesso: e.target.value })} inputMode="numeric" placeholder="215669" className={campo} />
                  </div>
                  <div>
                    <label className={rotulo}>Caçamba</label>
                    <input value={p.cacamba} onChange={e => setProcesso(i, { cacamba: e.target.value })} placeholder="023" className={campo} />
                  </div>
                  <div className="col-span-2 xl:col-span-1">
                    <label className={rotulo}>Material</label>
                    <input list={LISTA_MATERIAIS} value={p.material} onChange={e => setProcesso(i, { material: e.target.value })} placeholder="Busque ou digite" className={campo} />
                    <div className="mt-1 flex flex-wrap gap-1">
                      {MATERIAIS_DESTAQUE.map(m => (
                        <button key={m} type="button" onClick={() => setProcesso(i, { material: m })}
                          className={`${HOVER_BOTAO} rounded-md border px-1.5 py-0.5 text-xs font-bold ${normalizarMaterial(p.material) === m
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-cyan-400/60 hover:text-white'}`}>
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={rotulo}>Peso (kg)</label>
                    <input value={p.pesoKg} onChange={e => setProcesso(i, { pesoKg: e.target.value })} inputMode="decimal" placeholder="4250" className={campo} />
                  </div>
                  <div>
                    <label className={rotulo}>Rua</label>
                    <input list={LISTA_RUAS} value={p.rua} onChange={e => setProcesso(i, { rua: e.target.value })} placeholder="2.02/01" className={campo} />
                  </div>
                  <div className="col-span-2 md:col-span-4 xl:col-span-7">
                    <label className={rotulo}>Condição</label>
                    <div className="grid grid-cols-3 gap-1 md:w-1/2">
                      {CONDICOES.map(c => (
                        <button key={c.id} type="button" onClick={() => setProcesso(i, { condicao: c.id })}
                          className={`${HOVER_BOTAO} rounded-lg border px-2 py-1.5 text-xs font-bold ${p.condicao === c.id
                            ? (c.id === 'SECO' ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                              : c.id === 'UMIDO' ? 'border-sky-400 bg-sky-500/15 text-sky-200' : 'border-cyan-400 bg-cyan-500/20 text-cyan-200')
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-cyan-400/60 hover:bg-slate-900 hover:text-white'}`}>
                          {c.rotulo}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Não achou o cliente ou o material? Digite o nome: ao lançar, ele entra no cadastro e passa a aparecer para todos.
          </p>
        </div>

        {erro && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{erro}</p>}
        {aviso && <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">{aviso}</p>}

        <div className="flex justify-end">
          <button type="submit" disabled={salvando}
            className={`${HOVER_BOTAO} inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-60`}>
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editando ? (master ? 'Salvar alterações' : 'Enviar correção para o Master') : 'Lançar execução'}
          </button>
        </div>
      </form>}

      {modo === 'execucao' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-white">{titulo} em execução ({abertasLista.length})</h3>
            <button type="button" onClick={carregar} className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-white`}>
              <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} /> Atualizar
            </button>
          </div>
          {erroLista && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm font-bold text-rose-200">{erroLista}</p>}
          {carregando && !execucoes.length ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
          ) : !abertasLista.length ? (
            <ListaVazia texto={`Nenhuma equipe de ${titulo} em execução agora. Para começar, use Iniciar Processo → ${titulo}.`} />
          ) : (
            <GradeCartoes>
              {abertasLista.map(e => {
                const parada = paradaAberta(e);
                return (
                  <CartaoEmExecucao
                    key={e.id}
                    titulo={`${titulo} · ${diaBR(e.inicio)}`}
                    subtitulo={`Início ${horaBR(e.inicio)}${e.galpao ? ` · ${e.galpao}` : ''}`}
                    situacao={parada ? 'pausado' : 'execucao'}
                    seloExtra={parada?.motivo}
                    linhas={[
                      e.operadores.length ? `Equipe: ${e.operadores.map(o => o.replace(/\s*\([^)]*\)\s*$/, '')).join(', ')}` : 'Sem equipe ainda',
                      `${e.processos.length} processo(s) · ${qtdCacambas(e.processos)} caçamba(s) · ${kg(pesoExecucao(e))} kg`,
                    ]}
                    onClick={() => setCentroId(e.id)}
                  />
                );
              })}
            </GradeCartoes>
          )}
        </div>
      )}

      {modo === 'finalizados' && (
        <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label className={rotulo}>Mês/ano</label>
          <input type="month" value={mes} onChange={e => e.target.value && setMes(e.target.value)} className={`${campo} w-40`} />
        </div>
        <p className="flex-1 text-xs text-slate-500">
          Indicadores, gráficos e Excel: BI Executivo → {titulo}.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className={`${HOVER_BOTAO} inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800`}>
            <RefreshCw className={`h-3.5 w-3.5 ${carregando ? 'animate-spin' : ''}`} /> Atualizar
          </button>
        </div>
      </div>

      {erroLista && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{erroLista}</p>}

      {/* Execuções */}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full min-w-[1000px] text-left text-xs">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
            <tr>{['', 'Data', 'Início', 'Fim', 'Equipe', 'Processos', 'Caçambas', 'Peso (kg)', 'Almoço', 'Tempo líquido', 'HH', 'kg/HH', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {carregando && !execucoes.length ? (
              <tr><td colSpan={13} className="px-2 py-6 text-center text-slate-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></td></tr>
            ) : !finalizadas.length ? (
              <tr><td colSpan={13} className="px-2 py-6 text-center text-slate-500">Nenhuma execução finalizada neste mês.</td></tr>
            ) : finalizadas.map(e => {
              const min = minutosLiquidos(e); const hh = horaHomem(e); const prod = kgPorHH(e); const aberta = abertas.has(e.id);
              return (
                <React.Fragment key={e.id}>
                  <tr className={editando === e.id ? 'bg-cyan-500/10' : 'hover:bg-slate-900/60'}>
                    <td className={td}>
                      <button type="button" onClick={() => alternar(e.id)} title={aberta ? 'Esconder processos, fotos e vídeos' : 'Ver processos, fotos e vídeos'} className="text-slate-400 hover:text-white">
                        {aberta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                    </td>
                    <td className={`${td} font-semibold text-white`}>
                      <button type="button" onClick={() => setCentroId(e.id)} title="Abrir o Centro de Operação desta execução"
                        className="font-black text-cyan-300 underline-offset-2 hover:text-cyan-100 hover:underline">
                        {diaBR(e.inicio)}
                      </button>
                    </td>
                    <td className={td}>{horaBR(e.inicio)}</td>
                    <td className={`${td} whitespace-nowrap`}>{e.fim ? `${diaLocal(e.fim) !== diaLocal(e.inicio) ? `${diaBR(e.fim)} ` : ''}${horaBR(e.fim)}` : <span className="text-amber-300">{paradaAberta(e) ? `parada (${paradaAberta(e)!.motivo})` : 'em aberto'}</span>}</td>
                    <td className={td}>{e.operadores.join(' / ') || '—'}</td>
                    <td className={`${td} font-bold`}>{e.processos.length}</td>
                    <td className={td}>{qtdCacambas(e.processos)}</td>
                    <td className={`${td} font-bold`}>{kg(pesoExecucao(e))}</td>
                    <td className={td}>{e.almocoMin ? `${e.almocoMin} min` : '—'}</td>
                    <td className={td}>{min === null ? '—' : hm(min)}</td>
                    <td className={td}>{hh === null ? '—' : num(hh, 2)}</td>
                    <td className={td}>{prod === null ? '—' : kg(prod)}</td>
                    <td className={td}>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" title="Abrir o Centro de Operação (Tirar Foto, Corrigir, Excluir, lápis e lixeira por colaborador e processo)"
                          onClick={() => setCentroId(e.id)}
                          className={`${HOVER_BOTAO} inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-black text-white hover:bg-cyan-500`}>
                          <SquareArrowOutUpRight className="h-3.5 w-3.5" /> Abrir
                        </button>
                        <button type="button" title="Fotos e vídeos de evidência" onClick={() => alternar(e.id)}
                          className={`${HOVER_BOTAO} rounded-lg bg-sky-900 p-2 text-sky-100 hover:bg-sky-800`}>
                          <Video className="h-4 w-4" />
                        </button>
                        {podeEditar(e) && (
                          <button type="button" title={master ? 'Corrigir execução' : 'Corrigir execução (vai para o Master aprovar)'} onClick={() => editar(e)}
                            className={`${HOVER_BOTAO} rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white`}>
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {(
                          <button type="button" title={master ? 'Excluir execução' : 'Pedir exclusão ao Master'} onClick={() => excluir(e)}
                            className={`${HOVER_BOTAO} rounded-lg bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900 hover:text-white`}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {aberta && (
                    <tr className="bg-slate-900/50">
                      <td />
                      <td colSpan={12} className="px-2 py-2">
                        <table className="w-full text-left text-xs">
                          <thead className="text-xs uppercase text-slate-500">
                            <tr>{['Cliente', 'Processo', 'Caçamba', 'Material', 'Peso (kg)', 'Rua', 'Condição'].map(h => <th key={h} className="px-2 py-1">{h}</th>)}</tr>
                          </thead>
                          <tbody>
                            {e.processos.map((p, i) => (
                              <tr key={p.id ?? i}>
                                <td className="px-2 py-1 text-white">{p.cliente}</td><td className="px-2 py-1">{p.numeroProcesso}</td>
                                <td className="px-2 py-1">{p.cacamba}</td><td className="px-2 py-1">{p.material}</td>
                                <td className="px-2 py-1 font-bold">{kg(p.pesoKg)}</td><td className="px-2 py-1">{p.rua || '—'}</td>
                                <td className="px-2 py-1">{rotuloCondicao(p.condicao)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {e.observacao && <p className="mt-1 px-2 text-xs text-slate-400">Obs.: {e.observacao}</p>}
                        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                          <MidiasEvidencia comFotos dono={{ processoId: null, rua: `MU-${e.id}` }} />
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

        </>
      )}

      {centro && (
        <CentroExecucaoMU
          execucao={centro}
          master={master}
          listaClientes={LISTA_CLIENTES}
          listaMateriais={LISTA_MATERIAIS}
          listaRuas={LISTA_RUAS}
          onFechar={() => setCentroId(null)}
          onCorrigirTudo={editar}
          onExcluir={excluir}
          recarregar={carregar}
        />
      )}
    </section>
  );
};
