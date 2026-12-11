/**
 * <AcoesColaborador /> — "botões inteligentes" de uma pessoa na aba Colaboradores (Renan, 11/12/2026).
 *
 * Abre ao tocar no lápis da pessoa (ou "Editar / corrigir" na barra de baixo) e junta tudo o que
 * dá para fazer com ela, no mesmo padrão do Centro de Operação:
 *
 *  Agora (operação do dia, livre para todos, como no Centro):
 *    - Parar a hora com motivo (Almoço, Fim de expediente, Parada técnica);
 *    - Tirar da rua; Trocar de rua/galpão (escolhe galpão → rua; a hora continua na rua nova
 *      no mesmo instante).
 *  Entradas de hoje (correção de dado já lançado):
 *    - Lápis: corrigir nome, hora de entrada e de saída;
 *    - Lixeira: excluir a entrada (Monte/Umidade: tirar da equipe).
 *    Master: vale na hora. Demais perfis: vira pedido ao Master (mesma tela de aprovação de sempre).
 *
 * Componente isolado: usa os mesmos hooks/rotas que a Rua e o Monte/Umidade já usam
 * (useProcessSessions, /operations/solicitacoes) — nada do que está em produção foi refatorado.
 */
import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Loader2, LogOut, Pause, Pencil, Repeat, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import { useProcessSessions } from '../../hooks/useProcessSessions';
import { chaveColaborador } from '../colaboradores/identidadeColaborador';
import {
  atualizarColaboradoresHoje, horaCurta, horas, pararColaboradores,
  type PessoaHoje, type TrechoDia,
} from './useColaboradoresHoje';

export const MOTIVOS_PARADA = ['Almoço', 'Fim de expediente', 'Parada técnica'];
const MOTIVO_MASTER = 'Correção do Master na aba Colaboradores';

/** "2026-12-11" do instante, no horário de Brasília. */
const diaBR = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '');
const isoDe = (dia: string, hm: string) => new Date(`${dia}T${hm}:00-03:00`).toISOString();

/** Entrada aberta agora (a hora está rodando nela). */
export const entradaAberta = (p: PessoaHoje): TrechoDia | null => {
  const t = p.trechos[p.trechos.length - 1];
  return t && !t.fimReal && !t.cortadoNaNoite && p.situacao === 'TRABALHANDO' ? t : null;
};

export const AcoesColaborador: React.FC<{
  pessoa: PessoaHoje;
  master: boolean;
  jornadaMin: number;
  onFechar: () => void;
  onFeito: (msg: string) => void;
  /** Abre o "Mandar para outra rua" (galpão → rua) com esta pessoa. */
  onTrocarRua: () => void;
}> = ({ pessoa, master, jornadaMin, onFechar, onFeito, onTrocarRua }) => {
  const { alocacoes, stopOperatorSession, editarSessaoLocal, removerSessaoLocal } = useProcessSessions();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<number | null>(null);

  const aberta = entradaAberta(pessoa);
  const sessaoAberta = aberta?.ref?.tipo === 'SESSAO' ? alocacoes.find(a => a.id === aberta.ref!.id) ?? null : null;

  const rodar = async (f: () => Promise<string | null> | string | null) => {
    setEnviando(true); setErro(null);
    try {
      const msg = await f();
      if (msg) {
        // A rua sincroniza com o servidor em seguida: lê de novo já e mais uma vez logo depois.
        atualizarColaboradoresHoje();
        window.setTimeout(atualizarColaboradoresHoje, 3000);
        onFeito(msg);
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setEnviando(false);
    }
  };

  // ---------- Agora (operação do dia) ----------
  const parar = (motivo: string) => rodar(async () => {
    if (aberta?.ref?.tipo === 'PRESENCA') { await pararColaboradores([pessoa.nome], motivo); return `Hora de ${pessoa.nome} parada (${motivo}).`; }
    if (sessaoAberta) { stopOperatorSession(sessaoAberta.id, motivo, 'PAUSADO'); return `Hora de ${pessoa.nome} parada na ${aberta?.onde.split(' • ')[0]} (${motivo}).`; }
    throw new Error('Esta entrada ainda não chegou neste aparelho. Atualize a página e tente de novo.');
  });

  const tirarDaRua = () => rodar(() => {
    if (!sessaoAberta) throw new Error('Esta entrada ainda não chegou neste aparelho. Atualize a página e tente de novo.');
    if (!window.confirm(`Tirar ${pessoa.nome} da ${aberta?.onde.split(' • ')[0]}? A hora para agora.`)) return null;
    stopOperatorSession(sessaoAberta.id, 'Removido da equipe', 'FINALIZADO');
    return `${pessoa.nome} saiu da ${aberta?.onde.split(' • ')[0]}. Horas até agora ficam guardadas.`;
  });

  // ---------- Correção de dado lançado (Master aplica; demais = pedido) ----------
  const pedir = async (corpo: { tipo: string; alvoId: string; depois?: unknown }, motivo: string, oQue: string, aplicarLocal?: () => void) => {
    const r = await api.post<{ status: string; error?: string }>('/operations/solicitacoes', { ...corpo, motivo: master ? MOTIVO_MASTER : motivo });
    if (r.status === 'PENDENTE') return `Pedido enviado ao Master: ${oQue}. Só vale depois da aprovação.`;
    aplicarLocal?.();
    return `Feito: ${oQue}.`;
  };

  const salvarCorrecao = (t: TrechoDia, nome: string, entrada: string, saida: string, motivo: string) => rodar(async () => {
    if (!master && motivo.trim().length < 5) throw new Error('Escreva o motivo (mín. 5 letras). O Master lê antes de aprovar.');
    const dia = diaBR(t.inicioReal);
    const ini = entrada && entrada !== hhmm(t.inicioReal) ? isoDe(dia, entrada) : undefined;
    const fimAntes = t.fimReal ? hhmm(t.fimReal) : '';
    const fim = saida !== fimAntes ? (saida ? isoDe(dia, saida) : null) : undefined;
    const nomeMudou = nome.trim() && chaveColaborador(nome) !== chaveColaborador(pessoa.nome) ? nome.trim() : undefined;
    if (ini === undefined && fim === undefined && !nomeMudou) return 'Nada mudou.';
    const fimFinal = fim === undefined ? t.fimReal : fim;
    const iniFinal = ini ?? t.inicioReal;
    if (fimFinal && new Date(fimFinal) <= new Date(iniFinal)) throw new Error('A saída precisa ser depois da entrada.');
    const oQue = `corrigir ${nomeMudou ? 'nome/' : ''}hora de ${pessoa.nome} (${t.onde.split(' • ')[0]})`;
    if (t.ref?.tipo === 'SESSAO') {
      const s = alocacoes.find(a => a.id === t.ref!.id);
      // Mantém a função escrita no lançamento ao trocar o nome.
      const funcao = s?.operador_nome.match(/\s*\([^)]*\)\s*$/)?.[0] ?? '';
      const patch: Record<string, unknown> = {};
      if (nomeMudou) patch.operador_nome = `${nomeMudou}${funcao}`;
      if (ini !== undefined) patch.data_hora_inicio = ini;
      if (fim !== undefined) patch.data_hora_fim = fim;
      return pedir({ tipo: 'PROCESSO_CORRIGIR', alvoId: t.ref.processoId!, depois: { processo: {}, sessoes: [{ id: t.ref.id, patch }], excluir: [], novas: [] } },
        motivo, oQue, () => editarSessaoLocal(t.ref!.id, patch));
    }
    if (t.ref?.tipo === 'PRESENCA') {
      const depois: Record<string, unknown> = {};
      if (nomeMudou) depois.colaborador = nomeMudou;
      if (ini !== undefined) depois.inicio = ini;
      if (fim !== undefined) depois.fim = fim;
      return pedir({ tipo: 'PRESENCA_CORRIGIR', alvoId: t.ref.id, depois }, motivo, oQue);
    }
    throw new Error('Monte/Umidade: a hora é da equipe inteira. Corrija pelo Centro de Operação do Monte/Umidade.');
  });

  const excluir = (t: TrechoDia, motivo: string) => rodar(async () => {
    if (!master && motivo.trim().length < 5) throw new Error('Escreva o motivo (mín. 5 letras) antes de excluir.');
    const onde = t.onde.split(' • ')[0];
    if (t.ref?.tipo === 'EXECUCAO') {
      if (!window.confirm(`Tirar ${pessoa.nome} da equipe do ${onde}? As horas dele(a) nessa execução deixam de contar.${master ? '' : '\n\nVai como pedido para o Master aprovar.'}`)) return null;
      const dia = diaBR(t.inicioReal);
      const lista = await api.get<Array<Record<string, unknown> & { id: string; operadores: string[] }>>(`/operations/monte-umidade/execucoes?de=${dia}&ate=${dia}`);
      const e = lista.find(x => x.id === t.ref!.id);
      if (!e) throw new Error('Execução não encontrada.');
      const k = chaveColaborador(pessoa.nome);
      const operadores = e.operadores.filter(o => chaveColaborador(o) !== k);
      if (!operadores.length) throw new Error('É a única pessoa da equipe. Para apagar tudo, use "Excluir Execução" no Monte/Umidade.');
      return pedir({ tipo: 'MU_EDITAR', alvoId: e.id, depois: { ...e, operadores } }, motivo, `tirar ${pessoa.nome} da equipe do ${onde}`);
    }
    if (!window.confirm(`Excluir a entrada de ${pessoa.nome} (${onde}, ${hhmm(t.inicioReal)}${t.fimReal ? `–${hhmm(t.fimReal)}` : ''})? As horas dela deixam de contar.${master ? '' : '\n\nVai como pedido para o Master aprovar.'}`)) return null;
    if (t.ref?.tipo === 'SESSAO') {
      const id = t.ref.id;
      return pedir({ tipo: 'PROCESSO_CORRIGIR', alvoId: t.ref.processoId!, depois: { processo: {}, sessoes: [], excluir: [id], novas: [] } },
        motivo, `excluir a entrada de ${pessoa.nome} (${onde})`, () => removerSessaoLocal(id));
    }
    if (t.ref?.tipo === 'PRESENCA') return pedir({ tipo: 'PRESENCA_EXCLUIR', alvoId: t.ref.id }, motivo, `excluir a presença de ${pessoa.nome} no ${t.galpao}`);
    throw new Error('Entrada sem referência.');
  });

  const ondeAgora = aberta ? aberta.onde.split(' • ')[0] : null;

  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onFechar}>
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-emerald-500/30 bg-[#04140f] p-4 text-white shadow-2xl sm:rounded-3xl sm:p-5"
        onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onFechar} className="botao-secundario"><ArrowLeft className="h-4 w-4" /> Voltar</button>
          <div className="min-w-[180px] flex-1">
            <p className="text-lg font-black leading-tight">{pessoa.nome}</p>
            <p className="text-[13px] text-slate-300">
              {pessoa.galpao} • {pessoa.situacao === 'TRABALHANDO' ? `trabalhando em ${pessoa.onde} desde ${horaCurta(pessoa.desde)}` : `parado${pessoa.motivo ? `: ${pessoa.motivo}` : ''}`}
            </p>
          </div>
          <p className="font-mono text-lg font-black">{horas(pessoa.minutos)} <span className="text-xs font-semibold text-slate-400">de {horas(jornadaMin)}</span></p>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="botao-secundario !px-3"><X className="h-4 w-4" /></button>
        </div>

        {erro && <p className="mb-3 rounded-xl bg-rose-950/80 px-4 py-2.5 text-sm font-bold text-rose-200">{erro}</p>}

        {/* Agora */}
        <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-950/80 p-4">
          <h3 className="text-sm font-black uppercase tracking-wide text-emerald-300">Agora</h3>

          {(aberta?.ref?.tipo === 'SESSAO' || aberta?.ref?.tipo === 'PRESENCA') && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-sm font-bold text-amber-200"><Pause className="h-4 w-4" /> Parar hora:</span>
              {MOTIVOS_PARADA.map(m => (
                <button key={m} type="button" disabled={enviando} onClick={() => void parar(m)} className="botao-aviso">{m}</button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={enviando} onClick={onTrocarRua} className="botao-principal">
              <Repeat className="h-4 w-4" /> {aberta ? 'Trocar de rua / galpão' : 'Colocar numa rua'}
            </button>
            {aberta?.ref?.tipo === 'SESSAO' && (
              <button type="button" disabled={enviando} onClick={() => void tirarDaRua()} className="botao-aviso">
                <LogOut className="h-4 w-4" /> Tirar da {ondeAgora}
              </button>
            )}
          </div>

          {aberta && !aberta.ref && (
            <p className="text-[13px] text-slate-300">Na equipe da rua com Start: a hora conta desde o Start. Quando o apontador abrir o processo na aba Rua (nº, caçamba, cliente, peso), aparecem os botões de parar e corrigir. Para tirar daqui, use "Montar equipe" e toque no nome.</p>
          )}

          {aberta?.ref?.tipo === 'EXECUCAO' && (
            <p className="text-[13px] text-slate-300">No {ondeAgora} a hora é da equipe inteira: parar/almoço pelo Centro de Operação do {ondeAgora}. Aqui dá para trocar de rua ou tirar da equipe (lixeira abaixo).</p>
          )}
        </section>

        {/* Entradas de hoje */}
        <section className="mt-3 space-y-2 rounded-2xl border border-slate-700 bg-slate-950/80 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-black uppercase tracking-wide text-emerald-300">Entradas de hoje</h3>
            <p className="text-xs text-slate-400">{master ? 'Master: a correção vale na hora.' : 'Correção e exclusão vão como pedido ao Master.'}</p>
          </div>
          <ul className="space-y-2">
            {pessoa.trechos.map((t, i) => (
              <li key={`${t.ref?.id ?? i}-${i}`} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-[180px] flex-1">
                    <p className="text-sm font-black">{t.onde} <span className="text-xs font-semibold text-slate-400">• {t.galpao}</span></p>
                    <p className="text-[13px] text-slate-300">
                      Entrada {hhmm(t.inicioReal)}{diaBR(t.inicioReal) !== diaBR(new Date().toISOString()) ? ` (${new Date(t.inicioReal).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})` : ''}
                      {' • '}Saída {t.fim ? hhmm(t.fim) : <span className="font-bold text-emerald-300">rodando</span>}
                      {t.motivo ? ` • ${t.motivo}` : ''}
                    </p>
                    {t.cortadoNaNoite && (
                      <p className="text-xs font-bold text-amber-300">Ficou aberta de um dia para o outro: conta só até 16:13. Corrija a saída se precisar.</p>
                    )}
                  </div>
                  <span className="font-mono text-sm font-black">{horas(t.minutos)}</span>
                  {t.ref && t.ref.tipo !== 'EXECUCAO' && (
                    <button type="button" disabled={enviando} onClick={() => setEditando(e => (e === i ? null : i))}
                      title="Corrigir nome / hora de entrada e saída" className={editando === i ? 'botao-principal' : 'botao-secundario'}>
                      <Pencil className="h-4 w-4" /> Corrigir
                    </button>
                  )}
                  {t.ref && <button type="button" disabled={enviando} onClick={() => setEditando(e => (e === -1 - i ? null : -1 - i))}
                    title={t.ref?.tipo === 'EXECUCAO' ? 'Tirar da equipe' : 'Excluir entrada'} className="botao-aviso">
                    <Trash2 className="h-4 w-4" /> {t.ref?.tipo === 'EXECUCAO' ? 'Tirar da equipe' : 'Excluir'}
                  </button>}
                </div>
                {editando === i && (
                  <FormCorrigir trecho={t} nome={pessoa.nome} master={master} enviando={enviando}
                    onCancelar={() => setEditando(null)}
                    onSalvar={(n, e, s, m) => void salvarCorrecao(t, n, e, s, m)} />
                )}
                {editando === -1 - i && (
                  <FormExcluir master={master} enviando={enviando} rotulo={t.ref?.tipo === 'EXECUCAO' ? 'Tirar da equipe' : 'Excluir entrada'}
                    onCancelar={() => setEditando(null)} onConfirmar={m => void excluir(t, m)} />
                )}
              </li>
            ))}
          </ul>
        </section>
        {enviando && <p className="mt-2 flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Salvando...</p>}
      </div>
    </div>
  );
};

const campo = 'rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none';

const Motivo: React.FC<{ master: boolean; valor: string; onChange: (v: string) => void }> = ({ master, valor, onChange }) =>
  master ? null : (
    <label className="block w-full text-[13px] font-bold text-slate-300">Motivo (o Master lê antes de aprovar)
      <input value={valor} onChange={e => onChange(e.target.value)} placeholder="Ex.: esqueceu de parar no almoço" className={`${campo} mt-1 w-full`} />
    </label>
  );

const FormCorrigir: React.FC<{
  trecho: TrechoDia; nome: string; master: boolean; enviando: boolean;
  onCancelar: () => void; onSalvar: (nome: string, entrada: string, saida: string, motivo: string) => void;
}> = ({ trecho, nome: nomeAtual, master, enviando, onCancelar, onSalvar }) => {
  const [nome, setNome] = useState(nomeAtual);
  const [entrada, setEntrada] = useState(hhmm(trecho.inicioReal));
  const [saida, setSaida] = useState(trecho.fimReal ? hhmm(trecho.fimReal) : '');
  const [motivo, setMotivo] = useState('');
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-emerald-500/25 bg-slate-950/80 p-3">
      <label className="text-[13px] font-bold text-slate-300">Nome
        <input value={nome} onChange={e => setNome(e.target.value)} className={`${campo} mt-1 block w-56`} />
      </label>
      <label className="text-[13px] font-bold text-slate-300">Entrada
        <input type="time" value={entrada} onChange={e => setEntrada(e.target.value)} className={`${campo} mt-1 block`} />
      </label>
      <label className="text-[13px] font-bold text-slate-300">Saída <span className="font-normal text-slate-400">(vazio = rodando)</span>
        <input type="time" value={saida} onChange={e => setSaida(e.target.value)} className={`${campo} mt-1 block`} />
      </label>
      <Motivo master={master} valor={motivo} onChange={setMotivo} />
      <div className="flex gap-2">
        <button type="button" disabled={enviando || !entrada} onClick={() => onSalvar(nome, entrada, saida, motivo)} className="botao-principal">
          <Check className="h-4 w-4" /> {master ? 'Salvar' : 'Enviar ao Master'}
        </button>
        <button type="button" onClick={onCancelar} className="botao-secundario">Cancelar</button>
      </div>
    </div>
  );
};

const FormExcluir: React.FC<{
  master: boolean; enviando: boolean; rotulo: string; onCancelar: () => void; onConfirmar: (motivo: string) => void;
}> = ({ master, enviando, rotulo, onCancelar, onConfirmar }) => {
  const [motivo, setMotivo] = useState('');
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3">
      <Motivo master={master} valor={motivo} onChange={setMotivo} />
      <button type="button" disabled={enviando} onClick={() => onConfirmar(motivo)} className="botao-aviso">
        <Trash2 className="h-4 w-4" /> {master ? rotulo : `Pedir: ${rotulo.toLowerCase()}`}
      </button>
      <button type="button" onClick={onCancelar} className="botao-secundario">Cancelar</button>
    </div>
  );
};
