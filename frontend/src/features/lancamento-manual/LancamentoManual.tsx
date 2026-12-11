/**
 * <LancamentoManual /> — 5 posições editáveis para lançar à mão processos que
 * não puderam ser apontados ao vivo (projeto piloto / apontador único).
 *
 * - O rascunho de cada posição é salvo no aparelho E no servidor enquanto é
 *   preenchido (aparece igual em qualquer computador/tablet e não se perde).
 * - Fotos podem ser tiradas durante o rascunho; no lançamento viram do processo.
 * - "Finalizar e lançar" grava no banco central um processo FINALIZADO com as
 *   horas de cada colaborador — entra no BI, Ruas Finalizadas e hora-homem.
 * - Rua de vários dias: cada colaborador tem o DIA de entrada (e de saída) e a hora
 *   com segundos. Quem volta outro dia ganha outra linha ("Continuar em outro dia").
 *   Quem ainda está trabalhando fica sem saída: o processo é lançado ABERTO na rua
 *   e continua no Centro de Operação até ser finalizado (no mesmo dia ou em outro).
 * - Depois de lançar, a posição fica livre para o próximo.
 *
 * Componente isolado: não altera a tela de processos ao vivo.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, CalendarPlus, Camera, CheckCircle2, ClipboardEdit, Clock, Cloud, CloudOff, Copy, Edit3, Flag, Images, Loader2, Pencil,
  PauseCircle, Play, Plus, Send, Trash2, UserPlus, UtensilsCrossed, X,
} from 'lucide-react';
import { LiveCameraModal } from '../patio-overview/LiveCameraModal';
import { api } from '../../api/client';
import { CLIENTES_OFICIAIS, MATERIAIS_DESTAQUE } from '../../services/sessionAllocationEngine';
import { MOTIVOS_PARADA_CATALOGO } from '../patio-overview/motivosParadaCatalog';
import { FUNCAO_PADRAO, FUNCOES_OPERACIONAIS, GALPOES } from '../funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { LISTA_COLABORADORES_ID, useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { nomeDoCadastro } from '../colaboradores/identidadeColaborador';
import { SugestoesDoGalpao } from '../colaboradores-galpao/SugestoesDoGalpao';
import { RUAS_PRODUCAO } from '../ruas/ruas';
import {
  ColaboradorManual, FotoManual, mesclarRascunhos, montarLancamento, RascunhoManual, rascunhoTemConteudo, rascunhoVazio,
  SLOTS_MANUAIS, SlotManual, adicionarParadaEquipe, aplicarParaEquipe, MOTIVO_ALMOCO, operacaoPausada, retomarOperacao,
  tempoExecucaoMin, continuarEmOutroDia, diaBR, diaEntrada, HORA,
} from './lancamentoManualEngine';
import { EVENTO_PROCESSO_LANCADO } from '../../hooks/useProcessSessions';
import { FichaManualModal } from './FichaManualModal';
import { FotosManual, guardarImagemManual } from './FotosManual';
import { MidiasEvidencia } from '../evidencias/MidiasEvidencia';
import { CartoesStartParada } from '../start-parada/CartoesStartParada';
import { CartaoEmExecucao, GradeCartoes, ListaVazia } from '../em-execucao/CartaoEmExecucao';

const API_RASCUNHOS = '/operations/lancamento-manual/rascunhos';
type RespostaServidor = Record<string, { rascunho?: RascunhoManual; limpoEm?: string; salvoPor?: string }>;

const CHAVE = '@crivellaro:lancamento_manual_v1';
type Rascunhos = Partial<Record<SlotManual, RascunhoManual>>;

const hojeISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const agoraHHMM = () => new Date().toTimeString().slice(0, 5);
const dataHoraSeg = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const CHAVE_ALMOCO = '@crivellaro:almoco_padrao_v1'; // mesmo horário padrão do "Lançar Almoço" do Centro de Operação
function almocoPadrao(): { inicio: string; fim: string } {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_ALMOCO) ?? 'null');
    if (v?.inicio && v?.fim) return v;
  } catch { /* usa o padrão */ }
  return { inicio: '11:00', fim: '12:00' };
}
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

function ler(): Rascunhos {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? '{}') ?? {}; } catch { return {}; }
}
function gravar(r: Rascunhos) {
  try { localStorage.setItem(CHAVE, JSON.stringify(r)); } catch { /* sem armazenamento */ }
}

const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none focus:border-amber-400';
const rotulo = 'mb-1 block text-xs font-bold uppercase tracking-wide text-slate-400';

/**
 * modo "lancar" (Iniciar Processo): as 5 posições e os cartões Start/Parada.
 * modo "execucao" (Em Execução): só as posições que estão sendo lançadas; tocar abre a posição
 * com os mesmos botões de sempre. Os processos do Manual já lançados abertos aparecem logo abaixo
 * (na tela Em Execução), no Centro de Operação da rua.
 */
export const LancamentoManual: React.FC<{ galpaoPadrao?: string; modo?: 'lancar' | 'execucao' }> = ({ galpaoPadrao, modo = 'lancar' }) => {
  const [rascunhos, setRascunhos] = useState<Rascunhos>(ler);
  const [aberto, setAberto] = useState<SlotManual | null>(null);
  /** Posição cuja ficha (somente leitura) está aberta. */
  const [ficha, setFicha] = useState<SlotManual | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [nuvem, setNuvem] = useState<'carregando' | 'ok' | 'offline'>('carregando');
  const [salvoNuvemEm, setSalvoNuvemEm] = useState<Date | null>(null);
  const timers = useRef<Partial<Record<SlotManual, number>>>({});
  const abertoRef = useRef<SlotManual | null>(null);
  abertoRef.current = aberto;

  /** Envia o rascunho ao servidor 1,2 s depois da última digitação. */
  const enviarServidor = useCallback((slot: SlotManual, r: RascunhoManual) => {
    window.clearTimeout(timers.current[slot]);
    timers.current[slot] = window.setTimeout(() => {
      api.put(`${API_RASCUNHOS}/${slot}`, { rascunho: r })
        .then(() => { setNuvem('ok'); setSalvoNuvemEm(new Date()); })
        .catch(() => setNuvem('offline'));
    }, 1200);
  }, []);

  /** Lê os rascunhos do servidor e junta com os deste aparelho (vale o mais recente). */
  const sincronizar = useCallback(async () => {
    try {
      const servidor = await api.get<RespostaServidor>(API_RASCUNHOS);
      const m = mesclarRascunhos(ler(), servidor);
      // Posições só abertas, sem nada digitado, voltam a ficar livres.
      for (const slot of SLOTS_MANUAIS) {
        if (slot !== abertoRef.current && m.rascunhos[slot] && !rascunhoTemConteudo(m.rascunhos[slot])) {
          delete m.rascunhos[slot];
          if (servidor[String(slot)]?.rascunho) api.del(`${API_RASCUNHOS}/${slot}`).catch(() => undefined);
        }
      }
      gravar(m.rascunhos);
      setRascunhos(m.rascunhos);
      m.enviar.filter(slot => m.rascunhos[slot]).forEach(slot => enviarServidor(slot, m.rascunhos[slot]!));
      setNuvem('ok');
    } catch {
      setNuvem('offline');
    }
  }, [enviarServidor]);

  useEffect(() => { sincronizar(); }, [sincronizar]);
  // Com nenhuma posição aberta, atualiza a cada minuto (mostra o que outro aparelho fez).
  useEffect(() => {
    if (aberto !== null) return;
    const t = window.setInterval(sincronizar, 60000);
    return () => window.clearInterval(t);
  }, [aberto, sincronizar]);

  const salvar = (slot: SlotManual, r: RascunhoManual | null) => {
    const marcado = r ? { ...r, atualizadoEm: new Date().toISOString() } : null;
    setRascunhos(atual => {
      const novo = { ...atual };
      if (marcado) novo[slot] = marcado;
      else delete novo[slot];
      gravar(novo);
      return novo;
    });
    if (marcado) enviarServidor(slot, marcado);
    else window.clearTimeout(timers.current[slot]);
  };

  /** Limpa a posição: apaga o rascunho (aqui e no servidor) e as fotos que não foram lançadas. */
  const limpar = (slot: SlotManual) => {
    const fotos = [...(rascunhos[slot]?.fotos ?? []), ...(rascunhos[slot]?.videos ?? [])];
    salvar(slot, null);
    fotos.forEach(f => api.del(`/operations/evidence/${encodeURIComponent(f.id)}`).catch(() => undefined));
    api.del(`${API_RASCUNHOS}/${slot}`).catch(() => undefined);
  };

  const abrir = (slot: SlotManual) => {
    if (!rascunhos[slot]) {
      const g = /G[1-4]/i.exec(galpaoPadrao ?? '')?.[0]?.toUpperCase() ?? '';
      salvar(slot, { ...rascunhoVazio(slot, hojeISO()), galpao: g });
    }
    setAviso(null);
    setAberto(slot);
  };

  const fechar = () => {
    setAberto(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Fechar/Voltar: se nada foi digitado, a posição volta a ficar Livre. */
  const fecharEditor = () => {
    if (aberto && !rascunhoTemConteudo(rascunhos[aberto])) limpar(aberto);
    fechar();
  };

  return (
    <section className="rounded-2xl border border-amber-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black">
            <ClipboardEdit className="h-5 w-5 text-amber-400" /> {modo === 'execucao' ? 'Manual — posições em lançamento' : 'Lançamento manual (5 posições editáveis)'}
          </h2>
          {modo === 'execucao' ? (
            <p className="text-sm text-slate-400">Posições do Manual que estão sendo preenchidas agora. Toque numa para continuar (equipe, paradas, fotos e lançar).</p>
          ) : (
          <p className="text-sm text-slate-400">
            Para processos que não deu para apontar na hora. Toque numa posição livre, preencha a caçamba e a equipe (entrada, paradas e saída). Sem saída, o processo fica aberto na rua.
          </p>
          )}
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${
          nuvem === 'offline' ? 'border-rose-500/40 text-rose-300' : 'border-emerald-500/40 text-emerald-300'
        }`}>
          {nuvem === 'offline' ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}
          {nuvem === 'carregando' ? 'Conectando...' : nuvem === 'offline'
            ? 'Sem conexão — salvo só neste aparelho'
            : `Rascunhos salvos no servidor${salvoNuvemEm ? ` às ${salvoNuvemEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}`}
        </span>
      </div>

      {aviso && (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-200">
          <CheckCircle2 className="h-4 w-4" /> {aviso}
        </p>
      )}

      {modo === 'execucao' ? (
        <div className="mt-4">
          {SLOTS_MANUAIS.filter(slot => rascunhoTemConteudo(rascunhos[slot])).length === 0 ? (
            <ListaVazia texto="Nenhuma posição do Manual sendo lançada agora." />
          ) : (
            <GradeCartoes>
              {SLOTS_MANUAIS.filter(slot => rascunhoTemConteudo(rascunhos[slot])).map(slot => {
                const r = rascunhos[slot]!;
                return (
                  <CartaoEmExecucao
                    key={slot}
                    titulo={`MANUAL ${slot}`}
                    subtitulo={[r.numeroProcesso && `#${r.numeroProcesso}`, r.rua && `Rua ${r.rua}`].filter(Boolean).join(' · ') || undefined}
                    situacao={operacaoPausada(r) ? 'pausado' : 'rascunho'}
                    linhas={[
                      r.cacamba && `Caçamba ${r.cacamba}`,
                      `${r.colaboradores.length} colaborador(es) · ${(r.fotos ?? []).length} foto(s)`,
                      r.startEm && `Start às ${r.startEm.slice(0, 5)}`,
                      `Salvo às ${new Date(r.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
                    ]}
                    acao="Continuar lançamento"
                    onClick={() => abrir(slot)}
                  />
                );
              })}
            </GradeCartoes>
          )}
        </div>
      ) : (<>
      <div className="mt-4">
        <CartoesStartParada
          plural="posições"
          itens={SLOTS_MANUAIS.map(slot => {
            const r = rascunhos[slot];
            const trabalhando = !!r && r.colaboradores.some(c => HORA.test(c.inicio) && !c.fim.trim());
            const pausada = !!r && operacaoPausada(r);
            return {
              id: String(slot),
              rotulo: `MANUAL ${slot}`,
              sub: !r || !rascunhoTemConteudo(r) ? 'Livre' : pausada ? 'Pausada' : r.startEm ? `Start às ${r.startEm.slice(0, 5)}` : `${r.colaboradores.length} colaborador(es)`,
              podeStart: !rascunhoTemConteudo(r) || (!!r && r.colaboradores.length === 0 && !r.startEm),
              podeParar: trabalhando && !pausada,
            };
          })}
          onStart={ids => {
            const hora = new Date().toTimeString().slice(0, 8);
            const g = galpaoPadrao && (GALPOES as readonly string[]).includes(galpaoPadrao) ? galpaoPadrao : '';
            for (const id of ids) {
              const slot = Number(id) as SlotManual;
              const atual = rascunhos[slot] ?? { ...rascunhoVazio(slot, hojeISO()), galpao: g };
              salvar(slot, { ...atual, data: atual.data || hojeISO(), startEm: hora });
            }
            setAviso(`Start dado em ${ids.length} posição(ões) às ${hora}. O 1º colaborador de cada uma entra nessa hora.`);
            window.setTimeout(() => setAviso(null), 8000);
          }}
          onParar={(ids, motivo) => {
            const hora = new Date().toTimeString().slice(0, 8);
            let pessoas = 0;
            for (const id of ids) {
              const slot = Number(id) as SlotManual;
              const atual = rascunhos[slot];
              if (!atual) continue;
              const { rascunho, afetados } = adicionarParadaEquipe(atual, { motivo: motivo === 'Almoço' ? MOTIVO_ALMOCO : motivo, inicio: hora, fim: '', data: hojeISO() });
              pessoas += afetados;
              salvar(slot, rascunho);
            }
            setAviso(`Parada (${motivo}) às ${hora} em ${ids.length} posição(ões), ${pessoas} pessoa(s). Volte com "Retomar Operação" em cada uma.`);
            window.setTimeout(() => setAviso(null), 8000);
          }}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {SLOTS_MANUAIS.map(slot => {
          const r = rascunhos[slot];
          const emEdicao = rascunhoTemConteudo(r);
          return (
            <button
              key={slot}
              type="button"
              onClick={() => (emEdicao ? setFicha(slot) : abrir(slot))}
              className={`rounded-xl border p-4 text-left transition-all ${
                emEdicao ? 'border-amber-400/60 bg-amber-500/10 hover:bg-amber-500/15' : 'border-slate-700 bg-slate-900/60 hover:border-amber-400/50'
              }`}
            >
              <div className="text-sm font-black">MANUAL {slot}</div>
              {r && emEdicao ? (
                <div className="mt-1 space-y-0.5 text-xs text-amber-100">
                  <div className="font-bold">Em edição{r.numeroProcesso ? ` • #${r.numeroProcesso}` : ''}{r.rua ? ` • Rua ${r.rua}` : ''}</div>
                  {r.cacamba && <div className="text-xs font-black text-amber-200">Caçamba {r.cacamba}</div>}
                  <div>{r.colaboradores.length} colaborador(es) • {(r.fotos ?? []).length} foto(s)</div>
                  <div className="font-bold text-amber-300">Toque para ver os dados</div>
                  <div className="text-amber-200/70">salvo às {new Date(r.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-400">Livre — toque para lançar um processo</div>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-slate-500">O rascunho é salvo sozinho no servidor — continue de qualquer computador ou tablet. Processos já lançados: veja em Em Execução e em Ruas Finalizadas → Manual.</p>
      </>)}

      {ficha && rascunhos[ficha] && (
        <FichaManualModal
          rascunho={rascunhos[ficha]!}
          onFechar={() => setFicha(null)}
          onAbrir={() => { const s = ficha; setFicha(null); abrir(s); }}
        />
      )}

      {aberto && rascunhos[aberto] && (
        <EditorManual
          rascunho={rascunhos[aberto]!}
          onChange={r => salvar(aberto, r)}
          onFechar={fecharEditor}
          onLimpar={() => { limpar(aberto); fechar(); }}
          onLancado={msg => { salvar(aberto, null); fechar(); setAviso(msg); }}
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
  const [cameraAberta, setCameraAberta] = useState(false);
  const [fotoMsg, setFotoMsg] = useState<string | null>(null);
  const [fotosEnviando, setFotosEnviando] = useState(0);
  // Sempre a versão mais recente do rascunho (as fotos terminam de enviar depois).
  const atual = useRef(r);
  atual.current = r;
  const fotos = r.fotos ?? [];

  const tirarFoto = async (dataUrl: string, _ts: string, local: string, categoria: string, observacao: string) => {
    const id = novoId();
    setFotosEnviando(n => n + 1);
    setFotoMsg(null);
    try {
      await api.post('/operations/evidence', {
        id,
        processoId: null, // ainda não existe: é ligada ao processo no lançamento
        rua: atual.current.rua || `MANUAL ${atual.current.slot}`,
        categoria,
        observacao,
        dataUrl,
        localizacao: local,
        capturadaEm: new Date().toISOString(),
      });
      guardarImagemManual(id, dataUrl);
      const meta: FotoManual = { id, categoria, observacao, capturadaEm: new Date().toISOString() };
      onChange({ ...atual.current, fotos: [...(atual.current.fotos ?? []), meta] });
    } catch (e) {
      setFotoMsg(e instanceof Error ? `Foto não salva: ${e.message}` : 'Foto não salva. Tente de novo.');
    } finally {
      setFotosEnviando(n => n - 1);
    }
  };

  const removerFoto = (id: string) => {
    onChange({ ...atual.current, fotos: (atual.current.fotos ?? []).filter(f => f.id !== id) });
    api.del(`/operations/evidence/${encodeURIComponent(id)}`).catch(() => undefined);
  };

  const [acao, setAcao] = useState<null | 'pausa' | 'almoco' | 'editarTudo'>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const topoDadosRef = useRef<HTMLDivElement>(null);
  const fotosRef = useRef<HTMLDivElement>(null);

  // Relógio da barra (Execução).
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const pausada = operacaoPausada(r);
  const execucaoMin = tempoExecucaoMin(r, agora);

  const set = <K extends keyof RascunhoManual>(k: K, v: RascunhoManual[K]) => onChange({ ...r, [k]: v });
  // Nomes da aba Colaboradores: o digitado vira a grafia do cadastro (não cria pessoa duplicada).
  const cadastrados = useColaboradoresCadastrados();
  const nomesCadastrados = useMemo(() => cadastrados.map(c => c.nome), [cadastrados]);
  const setColab = (id: string, patch: Partial<ColaboradorManual>) =>
    set('colaboradores', r.colaboradores.map(c => (c.id === id ? { ...c, ...patch } : c)));

  const previa = useMemo(() => montarLancamento(r), [r]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !enviando && !cameraAberta && !acao && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [enviando, cameraAberta, acao, onFechar]);

  const lancarParadaEquipe = (parada: { motivo: string; inicio: string; fim: string }) => {
    // Pausa sem fim = operação parada AGORA (hoje). Almoço/parada com fim: vale o dia de cada colaborador.
    const { rascunho, afetados } = adicionarParadaEquipe(atual.current, parada.fim ? parada : { ...parada, data: hojeISO() }, novoId);
    onChange(rascunho);
    setAcao(null);
    setAviso(afetados > 0
      ? `${parada.motivo} lançado para ${afetados} colaborador(es)${parada.fim ? ` (${parada.inicio}–${parada.fim})` : ` a partir das ${parada.inicio}`}.`
      : 'Ninguém recebeu a parada: confira se a equipe tem horário de início (ou se já tinha essa parada).');
  };

  const retomar = () => {
    const h = agoraHHMM();
    onChange(retomarOperacao(atual.current, h, hojeISO()));
    setAviso(`Operação retomada às ${h}.`);
  };

  const irParaDados = () => {
    topoDadosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    topoDadosRef.current?.querySelector<HTMLInputElement>('input:not([type=date])')?.focus();
  };

  const adicionarColaborador = (copiarDe?: ColaboradorManual) => {
    // Novo colaborador entra no mesmo dia do último da lista (ou na data do processo).
    const ultimo = r.colaboradores[r.colaboradores.length - 1];
    const dia = ultimo?.dataInicio;
    set('colaboradores', [
      ...r.colaboradores,
      copiarDe
        ? { ...copiarDe, id: novoId(), nome: '', paradas: copiarDe.paradas.map(p => ({ ...p, id: novoId() })) }
        // Posição com Start em lote: o 1º colaborador entra na hora do start.
        : { id: novoId(), nome: '', funcao: FUNCAO_PADRAO, inicio: r.colaboradores.length === 0 && r.startEm ? r.startEm : '', fim: '', paradas: [], ...(dia ? { dataInicio: dia } : {}) },
    ]);
  };

  /** Vários de uma vez (chips do galpão): entram com a mesma entrada do último da lista (ou do start). */
  const adicionarVarios = (nomes: string[]) => {
    const vazios = r.colaboradores.filter(c => !c.nome.trim());
    const preenchidos = r.colaboradores.filter(c => c.nome.trim());
    const ultimo = preenchidos[preenchidos.length - 1];
    const inicio = ultimo?.inicio || r.startEm || vazios[0]?.inicio || '';
    const dia = ultimo?.dataInicio;
    set('colaboradores', [
      ...preenchidos,
      ...nomes.map(nome => ({ id: novoId(), nome, funcao: FUNCAO_PADRAO, inicio, fim: '', paradas: [], ...(dia ? { dataInicio: dia } : {}) })),
    ]);
  };

  const continuarOutroDia = (c: ColaboradorManual) => {
    onChange(continuarEmOutroDia(atual.current, c.id, hojeISO(), novoId));
    setAviso(`${c.nome || 'Colaborador'}: nova linha para ${diaBR(hojeISO())}. Informe a hora de entrada de hoje (saída vazia = ainda trabalhando).`);
  };

  const lancar = async () => {
    const resultado = montarLancamento(r);
    if (!resultado.processo) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      await api.post('/operations/lancamento-manual', {
        processo: resultado.processo,
        sessoes: resultado.sessoes,
        evidencias: [...(r.fotos ?? []), ...(r.videos ?? [])].map(f => f.id),
        slot: String(r.slot),
      });
      const aberto = resultado.processo.status !== 'FINALIZADO';
      if (aberto) {
        // Já aparece no Centro de Operação da rua, sem recarregar a página.
        window.dispatchEvent(new CustomEvent(EVENTO_PROCESSO_LANCADO, {
          detail: {
            processo: { ...resultado.processo },
            alocacoes: resultado.sessoes.map(s => ({
              ...s, processo_id: resultado.processo!.id, rua: resultado.processo!.rua, desconto_almoco_min: 0,
              motivo_parada: s.motivo_parada ?? undefined,
            })),
          },
        }));
      }
      onLancado(
        `Processo #${resultado.processo.numero_processo} lançado na rua ${resultado.processo.rua}: ` +
        `${resultado.porColaborador.length} colaborador(es), ${hm(resultado.totalMinutos)} de HH` +
        `${(r.fotos ?? []).length ? `, ${(r.fotos ?? []).length} foto(s)` : ''}` +
        (aberto ? '. O processo continua ABERTO na rua — acompanhe e finalize pelo Centro de Operação.' : '.')
      );
    } catch (e) {
      setErroEnvio(e instanceof Error ? e.message : 'Falha ao lançar. Os dados continuam salvos no rascunho.');
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6">
      <div className="w-full max-w-5xl rounded-2xl border border-amber-500/40 bg-slate-950 text-white shadow-2xl">
        <div className="sticky top-0 z-10 rounded-t-2xl border-b border-slate-800 bg-slate-900 px-5 py-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-black">
              <button type="button" onClick={onFechar}
                className="mr-1 inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800">
                <ArrowLeft className="h-4 w-4" /> Voltar
              </button>
              <ClipboardEdit className="h-5 w-5 text-amber-400" /> Lançamento manual — MANUAL {r.slot}
              <span className="text-xs font-normal text-slate-400">(salva sozinho enquanto você digita)</span>
              {pausada && (
                <span className="rounded-full border border-amber-400/30 bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-300">OPERAÇÃO PAUSADA</span>
              )}
            </h3>
            <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-slate-400 hover:text-white" aria-label="Fechar">
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Botões inteligentes — os mesmos do Centro de Operação */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-emerald-300">
              <Clock className="h-4 w-4" /> Execução: {hm(execucaoMin)}
            </div>
            <BotaoBarra cor="bg-sky-600 hover:bg-sky-500" onClick={() => setCameraAberta(true)}>
              <Camera className="h-4 w-4" /> Tirar Foto (Câmera)
            </BotaoBarra>
            {fotos.length > 0 && (
              <BotaoBarra cor="bg-sky-900 hover:bg-sky-800" onClick={() => fotosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                <Images className="h-4 w-4" /> Ver Fotos ({fotos.length})
              </BotaoBarra>
            )}
            {pausada ? (
              <BotaoBarra cor="bg-emerald-600 hover:bg-emerald-500" onClick={retomar}>
                <Play className="h-4 w-4" /> Retomar Operação
              </BotaoBarra>
            ) : (
              <BotaoBarra cor="bg-amber-500 hover:bg-amber-400 text-slate-950" onClick={() => setAcao('pausa')} disabled={r.colaboradores.length === 0}>
                <PauseCircle className="h-4 w-4" /> Pausar Operação
              </BotaoBarra>
            )}
            <BotaoBarra cor="bg-orange-600 hover:bg-orange-500" onClick={() => setAcao('almoco')} disabled={r.colaboradores.length === 0}>
              <UtensilsCrossed className="h-4 w-4" /> Lançar Almoço
            </BotaoBarra>
            <BotaoBarra cor="bg-violet-600 hover:bg-violet-500" onClick={() => setAcao('editarTudo')} disabled={r.colaboradores.length === 0}>
              <Pencil className="h-4 w-4" /> Editar Tudo
            </BotaoBarra>
            <BotaoBarra cor="bg-rose-600 hover:bg-rose-500" onClick={() => setConfirmaLimpar(true)}>
              <Trash2 className="h-4 w-4" /> Excluir
            </BotaoBarra>
            <BotaoBarra cor="bg-emerald-700 hover:bg-emerald-600" onClick={lancar} disabled={previa.erros.length > 0 || enviando || fotosEnviando > 0}
              title={previa.erros.length > 0 ? 'Complete os dados (veja a Conferência) para finalizar.' : 'Lança o processo'}>
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
              {previa.processo && previa.processo.status !== 'FINALIZADO' ? 'Lançar (rua continua aberta)' : 'Finalizar Rua'}
            </BotaoBarra>
            <BotaoBarra cor="bg-slate-800 hover:bg-slate-700" onClick={irParaDados}>
              <Edit3 className="h-4 w-4" /> Alterar / Editar
            </BotaoBarra>
            <BotaoBarra cor="border border-rose-500/40 bg-rose-600/20 text-rose-200 hover:bg-rose-600/30" onClick={onFechar}>
              <X className="h-4 w-4" /> Fechar Tela
            </BotaoBarra>
          </div>
          {confirmaLimpar && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-rose-300">Excluir este rascunho (dados e fotos não lançados)?</span>
              <button type="button" onClick={onLimpar} className="rounded-lg bg-rose-600 px-3 py-1 font-bold">Sim, excluir</button>
              <button type="button" onClick={() => setConfirmaLimpar(false)} className="rounded-lg bg-slate-800 px-3 py-1 font-bold">Não</button>
            </p>
          )}
          {aviso && (
            <p className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-100">
              <span>{aviso}</span>
              <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso" className="text-sky-300 hover:text-white"><X className="h-3.5 w-3.5" /></button>
            </p>
          )}
        </div>

        <div className="space-y-5 p-5">
          {/* Dados do processo */}
          <div ref={topoDadosRef} className="scroll-mt-40">
            <h4 className="mb-2 text-xs font-black uppercase tracking-wide text-amber-300">1. Dados do processo</h4>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label><span className={rotulo}>Data de início do processo</span>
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
              <h4 className="text-xs font-black uppercase tracking-wide text-amber-300">2. Colaboradores, horários e paradas</h4>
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
            {/* Vários de uma vez: quem está hoje no galpão (toque para marcar). */}
            <div className="mb-3">
              <SugestoesDoGalpao galpao={r.galpao} jaNaEquipe={r.colaboradores.map(c => c.nome).filter(Boolean)}
                onAdicionar={adicionarVarios} />
            </div>
            <div className="space-y-3">
              {r.colaboradores.map((c, idx) => {
                const calc = previa.porColaborador.find(p => p.id === c.id);
                return (
                  <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.3fr_1fr_0.9fr_0.75fr_0.75fr_0.9fr_auto]">
                      <label className="col-span-2 md:col-span-1"><span className={rotulo}>Colaborador {idx + 1}</span>
                        <input className={campo} list={LISTA_COLABORADORES_ID} value={c.nome} placeholder="Escolha da lista ou digite"
                          onChange={e => setColab(c.id, { nome: e.target.value })}
                          onBlur={e => {
                            const oficial = nomeDoCadastro(e.target.value, nomesCadastrados);
                            if (oficial && oficial !== e.target.value) setColab(c.id, { nome: oficial });
                          }} />
                        {c.nome.trim().length >= 2 && nomesCadastrados.length > 0 && (
                          nomeDoCadastro(c.nome, nomesCadastrados)
                            ? <span className="mt-0.5 block text-xs font-bold text-emerald-400">✓ cadastrado</span>
                            : <span className="mt-0.5 block text-xs font-bold text-amber-300">não está no cadastro (digitado à mão)</span>
                        )}
                      </label>
                      <label><span className={rotulo}>Função</span>
                        <FuncaoSelect value={c.funcao || FUNCAO_PADRAO} onChange={f => setColab(c.id, { funcao: f })} className="w-full" />
                      </label>
                      <label><span className={rotulo}>Dia da entrada</span>
                        <input type="date" className={campo} value={diaEntrada(r, c)} max={hojeISO()}
                          onChange={e => setColab(c.id, { dataInicio: e.target.value || undefined })} />
                      </label>
                      <label><span className={rotulo}>Entrada (h:m:s)</span>
                        <input type="time" step={1} className={campo} value={c.inicio} onChange={e => setColab(c.id, { inicio: e.target.value })} />
                      </label>
                      <label><span className={rotulo}>Saída (h:m:s)</span>
                        <input type="time" step={1} className={campo} value={c.fim} onChange={e => setColab(c.id, { fim: e.target.value })} />
                      </label>
                      <label><span className={rotulo} title="Só se saiu em outro dia (ex.: virou a noite)">Dia da saída</span>
                        <input type="date" className={campo} value={c.dataFim ?? ''} max={hojeISO()} title="Vazio = mesmo dia da entrada"
                          onChange={e => setColab(c.id, { dataFim: e.target.value || undefined })} />
                      </label>
                      <div className="flex items-end gap-1">
                        <button type="button" title="Continuar em outro dia: a mesma pessoa volta para esta rua hoje" onClick={() => continuarOutroDia(c)}
                          className="rounded-lg border border-sky-500/40 p-2 text-sky-300 hover:bg-sky-500/10"><CalendarPlus className="h-4 w-4" /></button>
                        <button type="button" title="Novo colaborador com os mesmos horários e paradas" onClick={() => adicionarColaborador(c)}
                          className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800"><Copy className="h-4 w-4" /></button>
                        <button type="button" title="Remover colaborador" onClick={() => set('colaboradores', r.colaboradores.filter(x => x.id !== c.id))}
                          className="rounded-lg border border-rose-500/40 p-2 text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>

                    <div className="mt-2 space-y-1.5">
                      {c.paradas.map(p => (
                        <div key={p.id} className="grid grid-cols-2 items-end gap-2 rounded-lg bg-slate-950/60 px-2 py-1.5 md:grid-cols-[1fr_auto_auto_auto_auto_auto]">
                          <select className={campo} value={p.motivo}
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, motivo: e.target.value } : x)) })}>
                            <option value="">Motivo da parada...</option>
                            {MOTIVOS_PARADA_CATALOGO.map(cat => (
                              <optgroup key={cat.categoria} label={cat.categoria}>
                                {cat.motivos.map(m => <option key={m} value={m}>{m}</option>)}
                              </optgroup>
                            ))}
                          </select>
                          <label><span className={rotulo}>Dia que parou</span>
                          <input type="date" className={`${campo} w-36`} value={p.data || diaEntrada(r, c)} aria-label="Dia da parada" title="Dia da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, data: e.target.value || undefined } : x)) })} />
                          </label>
                          <label><span className={rotulo}>Parou (h:m:s)</span>
                          <input type="time" step={1} className={`${campo} w-32`} value={p.inicio} aria-label="Início da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, inicio: e.target.value } : x)) })} />
                          </label>
                          <label><span className={rotulo}>Dia do retorno</span>
                          <input type="date" className={`${campo} w-36`} value={p.dataFim || p.data || diaEntrada(r, c)} aria-label="Dia do retorno" title="Dia em que voltou da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, dataFim: e.target.value || undefined } : x)) })} />
                          </label>
                          <label><span className={rotulo}>Voltou (h:m:s)</span>
                          <input type="time" step={1} className={`${campo} w-32`} value={p.fim} aria-label="Fim da parada"
                            onChange={e => setColab(c.id, { paradas: c.paradas.map(x => (x.id === p.id ? { ...x, fim: e.target.value } : x)) })} />
                          </label>
                          <button type="button" aria-label="Remover parada" onClick={() => setColab(c.id, { paradas: c.paradas.filter(x => x.id !== p.id) })}
                            className="rounded-md p-1.5 text-rose-300 hover:bg-rose-500/10"><X className="h-4 w-4" /></button>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button type="button"
                          onClick={() => setColab(c.id, { paradas: [...c.paradas, { id: novoId(), motivo: '', inicio: '', fim: '' }] })}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/10">
                          <Plus className="h-3.5 w-3.5" /> Adicionar parada (almoço, parada técnica...)
                        </button>
                        {calc && (
                          <span className="text-xs text-slate-300">
                            <span className="mr-2 text-slate-400">
                              Entrou {dataHoraSeg(calc.inicioIso)}{calc.fimIso ? ` • saiu ${dataHoraSeg(calc.fimIso)}` : ''}
                            </span>
                            {calc.aberto && (
                              <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-black ${calc.pausado ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                                {calc.pausado ? 'EM PAUSA AGORA' : 'TRABALHANDO AGORA'}
                              </span>
                            )}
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

          {/* Fotos */}
          <div ref={fotosRef} className="scroll-mt-40">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black uppercase tracking-wide text-amber-300">3. Fotos e vídeos (CDR, balança, caçamba)</h4>
              <button type="button" onClick={() => setCameraAberta(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold hover:bg-sky-500">
                <Camera className="h-4 w-4" /> Tirar foto (câmera)
              </button>
            </div>
            <FotosManual fotos={fotos} enviando={fotosEnviando} onExcluir={removerFoto} />
            {fotoMsg && <p className="mt-1 text-xs font-bold text-rose-300">{fotoMsg}</p>}
            <div className="mt-3 border-t border-slate-800 pt-3">
              <MidiasEvidencia
                dono={{ processoId: null, rua: r.rua || `MANUAL ${r.slot}` }}
                videos={(r.videos ?? []).map(v => ({ ...v, tipo: 'video' as const }))}
                onAdicionado={m => onChange({ ...atual.current, videos: [...(atual.current.videos ?? []), { id: m.id, categoria: m.categoria, observacao: m.observacao, capturadaEm: m.capturadaEm }] })}
                onExcluido={id => onChange({ ...atual.current, videos: (atual.current.videos ?? []).filter(v => v.id !== id) })}
              />
            </div>
          </div>

          {/* Conferência */}
          <div>
            <h4 className="mb-2 text-xs font-black uppercase tracking-wide text-amber-300">4. Conferência</h4>
            {previa.erros.length > 0 ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100">
                <div className="mb-1 flex items-center gap-1.5 font-black"><AlertTriangle className="h-4 w-4" /> Falta completar para lançar:</div>
                <ul className="ml-5 list-disc space-y-0.5">{previa.erros.map(e => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                <div className="mb-1 flex items-center gap-1.5 font-black"><CheckCircle2 className="h-4 w-4" /> Pronto para lançar</div>
                Processo <b>#{previa.processo?.numero_processo}</b> • Rua <b>{previa.processo?.rua}</b> • {previa.processo?.cliente_id} •{' '}
                início {dataHoraSeg(previa.processo!.criado_em)}{' '}
                {previa.processo!.finalizado_em
                  ? <>• fim {dataHoraSeg(previa.processo!.finalizado_em)}</>
                  : <b className="text-amber-200">• continua ABERTO na rua (tem gente sem saída)</b>}
                {previa.dias.length > 1 && (
                  <div className="mt-1 text-sky-200">Rua trabalhada em {previa.dias.length} dias: {previa.dias.map(diaBR).join(', ')}</div>
                )}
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
            <button type="button" onClick={lancar} disabled={previa.erros.length > 0 || enviando || fotosEnviando > 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {previa.processo && previa.processo.status !== 'FINALIZADO' ? 'Lançar e continuar na rua' : 'Finalizar e lançar'}
            </button>
          </div>
        </div>
      </div>
      {(acao === 'pausa' || acao === 'almoco') && (
        <ParadaEquipeModal
          tipo={acao}
          onCancelar={() => setAcao(null)}
          onConfirmar={lancarParadaEquipe}
        />
      )}
      {acao === 'editarTudo' && (
        <EditarTudoModal
          onCancelar={() => setAcao(null)}
          onConfirmar={v => {
            onChange(aplicarParaEquipe(atual.current, v));
            setAcao(null);
            setAviso(`Horários aplicados para os ${atual.current.colaboradores.length} colaborador(es).`);
          }}
        />
      )}
      <LiveCameraModal
        isOpen={cameraAberta}
        rua={r.rua || `MANUAL ${r.slot}`}
        onCapture={(dataUrl, ts, local, categoria, observacao) => { tirarFoto(dataUrl, ts, local, categoria, observacao); }}
        onClose={() => setCameraAberta(false)}
      />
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

const BotaoBarra: React.FC<{ cor: string; onClick: () => void; disabled?: boolean; title?: string; children: React.ReactNode }> = (
  { cor, onClick, disabled, title, children }
) => (
  <button type="button" onClick={onClick} disabled={disabled} title={title}
    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40 ${cor}`}>
    {children}
  </button>
);

const JanelaPequena: React.FC<{ titulo: React.ReactNode; onCancelar: () => void; children: React.ReactNode }> = ({ titulo, onCancelar, children }) => (
  <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" onClick={onCancelar}>
    <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-5 text-white shadow-2xl" onClick={e => e.stopPropagation()}>
      <div className="mb-3 flex items-center justify-between">
        <h4 className="flex items-center gap-2 text-sm font-black">{titulo}</h4>
        <button type="button" onClick={onCancelar} aria-label="Fechar" className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
      </div>
      {children}
    </div>
  </div>
);

/** "Pausar Operação" e "Lançar Almoço": a mesma parada para toda a equipe. */
const ParadaEquipeModal: React.FC<{
  tipo: 'pausa' | 'almoco';
  onCancelar: () => void;
  onConfirmar: (p: { motivo: string; inicio: string; fim: string }) => void;
}> = ({ tipo, onCancelar, onConfirmar }) => {
  const almoco = tipo === 'almoco';
  const padrao = almoco ? almocoPadrao() : { inicio: agoraHHMM(), fim: '' };
  const [motivo, setMotivo] = useState(almoco ? MOTIVO_ALMOCO : '');
  const [inicio, setInicio] = useState(padrao.inicio);
  const [fim, setFim] = useState(padrao.fim);
  const valido = !!motivo && /^\d{2}:\d{2}$/.test(inicio) && (!almoco || /^\d{2}:\d{2}$/.test(fim));
  return (
    <JanelaPequena onCancelar={onCancelar}
      titulo={almoco ? <><UtensilsCrossed className="h-4 w-4 text-orange-400" /> Lançar Almoço da equipe</> : <><PauseCircle className="h-4 w-4 text-amber-400" /> Pausar Operação (equipe toda)</>}>
      <div className="space-y-3">
        {!almoco && (
          <label className="block"><span className={rotulo}>Motivo da parada</span>
            <select className={campo} value={motivo} onChange={e => setMotivo(e.target.value)}>
              <option value="">Escolha o motivo...</option>
              {MOTIVOS_PARADA_CATALOGO.map(cat => (
                <optgroup key={cat.categoria} label={cat.categoria}>
                  {cat.motivos.map(m => <option key={m} value={m}>{m}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label><span className={rotulo}>Início</span>
            <input type="time" className={campo} value={inicio} onChange={e => setInicio(e.target.value)} />
          </label>
          <label><span className={rotulo}>Fim {almoco ? '' : '(vazio = pausada agora)'}</span>
            <input type="time" className={campo} value={fim} onChange={e => setFim(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-slate-400">
          {almoco
            ? 'O almoço é lançado para todos os colaboradores com horário de início e não conta como hora trabalhada.'
            : 'Sem fim, a operação fica pausada até você clicar em "Retomar Operação".'}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancelar} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold">Cancelar</button>
          <button type="button" disabled={!valido} onClick={() => onConfirmar({ motivo, inicio, fim })}
            className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 disabled:opacity-40">
            {almoco ? 'Lançar almoço' : fim ? 'Lançar parada' : 'Pausar agora'}
          </button>
        </div>
      </div>
    </JanelaPequena>
  );
};

/** "Editar Tudo": mesmo início/fim/função para toda a equipe. */
const EditarTudoModal: React.FC<{
  onCancelar: () => void;
  onConfirmar: (v: { inicio?: string; fim?: string; funcao?: string }) => void;
}> = ({ onCancelar, onConfirmar }) => {
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [funcao, setFuncao] = useState('');
  return (
    <JanelaPequena onCancelar={onCancelar} titulo={<><Pencil className="h-4 w-4 text-violet-400" /> Editar Tudo — equipe inteira</>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label><span className={rotulo}>Início de todos</span>
            <input type="time" className={campo} value={inicio} onChange={e => setInicio(e.target.value)} />
          </label>
          <label><span className={rotulo}>Fim de todos</span>
            <input type="time" className={campo} value={fim} onChange={e => setFim(e.target.value)} />
          </label>
        </div>
        <label className="block"><span className={rotulo}>Função de todos (opcional)</span>
          <select className={campo} value={funcao} onChange={e => setFuncao(e.target.value)}>
            <option value="">Não mudar</option>
            {FUNCOES_OPERACIONAIS.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <p className="text-xs text-slate-400">Campo vazio não é alterado. Paradas de cada colaborador continuam como estão.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancelar} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold">Cancelar</button>
          <button type="button" disabled={!inicio && !fim && !funcao} onClick={() => onConfirmar({ inicio, fim, funcao })}
            className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-black disabled:opacity-40">Aplicar para todos</button>
        </div>
      </div>
    </JanelaPequena>
  );
};
