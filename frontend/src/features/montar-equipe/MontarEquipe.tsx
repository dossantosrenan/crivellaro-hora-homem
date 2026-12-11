/**
 * <MontarEquipe /> — "Montar equipe" (pedido do Renan, dez/2026): o jeito rápido de colocar
 * todo mundo nas ruas no começo do dia.
 *
 *   1. Galpão  →  2. Rua (com Start ou processo em execução)  →  3. Toca nos nomes (1 toque = entrou).
 *   Start só nas ruas que vão ter operadores (Renan, 11/12/2026): essas vêm primeiro, em destaque.
 *
 *  - Rua só com Start (sem processo ainda): a equipe fica guardada; quando o processo for aberto
 *    na rua, cada um entra contando desde o Start (equipeStart.ts).
 *  - Rua com processo em execução: entra na hora, contando desde o Start da rua (mesma regra do
 *    Centro de Operação: inicioPeloStart).
 *  - Tocar em quem já está em outra rua = mudar de rua (transferência, a hora não para).
 * Parar, pausar e finalizar continuam dentro das abas Rua / Manual / Monte / Umidade.
 * Componente isolado: usa os hooks que já existem (useProcessSessions, useRuasStart), sem mudar o banco.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, Pencil, Play, Search, Truck, Users, X } from 'lucide-react';
import { useProcessSessions } from '../../hooks/useProcessSessions';
import { useRuasStart } from '../start-ruas/useRuasStart';
import { inicioDaEntrada, horaCurta } from '../start-ruas/inicioPeloStart';
import { chaveColaborador } from '../colaboradores/identidadeColaborador';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { FuncaoSelect } from '../funcoes/FuncaoSelect';
import { FUNCAO_PADRAO, rotuloComFuncao } from '../funcoes/funcoesOperacionais';
import { normalizarRua, RUAS_PRODUCAO } from '../ruas/ruas';
import { atualizarColaboradoresHoje, transferirColaboradores, useColaboradoresHoje } from '../colaboradores-galpao/useColaboradoresHoje';
import { lerEquipesStart, salvarEquipeStart } from './equipeStart';

interface RuaAlvo {
  chave: string;
  rua: string;
  /** Start ainda sem processo: a equipe fica guardada. */
  startId: string | null;
  startEm: string | null;
  processoId: string | null;
  numero: string | null;
  /** Rua em uso em outro galpão (não dá para escolher aqui). */
  outroGalpao: string | null;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const semFuncao = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, '').trim();

export const MontarEquipe: React.FC<{
  galpoes: string[]; galpaoInicial: string; onFechar: () => void;
  /**
   * "Mandar para outra rua" (aba Colaboradores): estas pessoas já estão trabalhando. Escolhe o
   * galpão e a rua e leva todas de uma vez; a hora não para (fecha onde estavam e continua já).
   */
  levar?: string[];
  onLevado?: (msg: string) => void;
  /**
   * Dentro da própria aba Colaboradores (sem janela): o galpão vem do cartão tocado na aba, e a
   * tela segue sozinha galpão → rua → colaboradores. Tocar em quem já está na rua abre o lápis.
   */
  embutido?: boolean;
  onEditarPessoa?: (nome: string) => void;
}> = ({
  galpoes, galpaoInicial, onFechar, levar, onLevado, embutido, onEditarPessoa,
}) => {
  const { processos, alocacoes, addOperatorToProcess, createProcesso, isReady } = useProcessSessions();
  const { starts, iniciar, vincular } = useRuasStart();
  const { dados } = useColaboradoresHoje();
  const cadastro = useColaboradoresCadastrados();
  const [galpao, setGalpao] = useState(galpaoInicial);
  const [ruaSel, setRuaSel] = useState<string | null>(null);
  const [funcao, setFuncao] = useState<string>(FUNCAO_PADRAO);
  const [busca, setBusca] = useState('');
  const [equipesStart, setEquipesStart] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [iniciando, setIniciando] = useState(false);
  /** Botão inteligente "Start nas ruas": ruas marcadas para receber o Start de uma vez. */
  const [modoStart, setModoStart] = useState(false);
  const [marcadas, setMarcadas] = useState<string[]>([]);

  useEffect(() => { lerEquipesStart().then(setEquipesStart).catch(() => undefined); }, []);
  // Embutido: o galpão é o cartão tocado na aba.
  useEffect(() => { if (embutido) { setGalpao(galpaoInicial); setRuaSel(null); setMarcadas([]); } }, [embutido, galpaoInicial]);

  // TODAS as ruas (12 ruas x 2 posições): livres, com Start ou com processo em execução.
  const ruas = useMemo<RuaAlvo[]>(() => {
    const startDoProc = new Map(starts.filter(s => s.processo_id).map(s => [s.processo_id as string, s.iniciado_em]));
    const procPorRua = new Map(processos.filter(p => p.status !== 'FINALIZADO').map(p => [normalizarRua(p.rua), p]));
    const startPorRua = new Map(starts.filter(s => s.status === 'ABERTO').map(s => [normalizarRua(s.rua), s]));
    return RUAS_PRODUCAO.map(r => {
      const rua = normalizarRua(r);
      const p = procPorRua.get(rua);
      if (p) {
        const fora = p.galpao && p.galpao !== galpao ? p.galpao : null;
        return { chave: `p:${p.id}`, rua, startId: null, startEm: startDoProc.get(p.id) ?? null, processoId: p.id, numero: p.numero_processo, outroGalpao: fora };
      }
      const s = startPorRua.get(rua);
      if (s) {
        const fora = s.galpao && s.galpao !== galpao ? s.galpao : null;
        return { chave: `s:${s.id}`, rua, startId: s.id, startEm: s.iniciado_em, processoId: null, numero: null, outroGalpao: fora };
      }
      return { chave: `l:${rua}`, rua, startId: null, startEm: null, processoId: null, numero: null, outroGalpao: null };
    });
  }, [processos, starts, galpao]);

  const alvo = ruas.find(r => r.chave === ruaSel) ?? null;
  // Escolheu a rua: rola direto para a lista de colaboradores (passo 3).
  const passo3 = useRef<HTMLElement | null>(null);
  useEffect(() => { if (ruaSel) passo3.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [ruaSel]);
  const ruasComStart = ruas.filter(r => (r.startId || r.processoId) && !r.outroGalpao);
  const ruasSemStart = ruas.filter(r => !((r.startId || r.processoId) && !r.outroGalpao));

  /** Quem está em cada rua agora (ativos no processo + equipe guardada do start). */
  const equipeDe = useCallback((r: RuaAlvo): string[] => {
    if (r.startId) return equipesStart[r.startId] ?? [];
    return alocacoes.filter(a => a.processo_id === r.processoId && a.status === 'ATIVO').map(a => a.operador_nome);
  }, [alocacoes, equipesStart]);

  const ondeEsta = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of ruas) for (const n of equipeDe(r)) m.set(chaveColaborador(n), r.chave);
    return m;
  }, [ruas, equipeDe]);

  // Nomes para tocar (Renan, 11/12/2026): TODOS os colaboradores cadastrados aparecem.
  // No topo, quem está hoje no galpão / esteve nos últimos dias / já está numa rua; depois todos
  // os cadastrados em ordem alfabética. A busca filtra as duas listas.
  const { primeiros: candidatosTopo, todos: candidatosTodos } = useMemo(() => {
    const b = norm(busca);
    const vistos = new Set<string>();
    const pega = (lista: string[]) => {
      const out: string[] = [];
      for (const n of lista) {
        const k = chaveColaborador(n);
        if (!k || vistos.has(k) || (b && !norm(n).includes(b))) continue;
        vistos.add(k);
        out.push(semFuncao(n));
      }
      return out;
    };
    const topo: string[] = [];
    for (const p of dados?.pessoas ?? []) if (p.galpao === galpao) topo.push(p.nome);
    for (const r of dados?.recentes ?? []) if (r.galpao === galpao) topo.push(r.nome);
    for (const r of ruas) for (const n of equipeDe(r)) topo.push(n);
    const primeiros = pega(topo).sort((a, z) => a.localeCompare(z, 'pt-BR'));
    const resto = [...cadastro.map(c => c.nome), ...(dados?.pessoas ?? []).map(p => p.nome), ...(dados?.recentes ?? []).map(r => r.nome)];
    const todos = pega(resto).sort((a, z) => a.localeCompare(z, 'pt-BR'));
    return { primeiros, todos };
  }, [busca, cadastro, dados, galpao, ruas, equipeDe]);
  const candidatos = useMemo(() => [...candidatosTopo, ...candidatosTodos], [candidatosTopo, candidatosTodos]);

  // Toques rápidos: grava um de cada vez, na ordem (o último toque é o que vale no servidor).
  const fila = useRef(Promise.resolve());
  const gravarStart = (startId: string, nomes: string[]) => {
    setEquipesStart(prev => ({ ...prev, [startId]: nomes }));
    fila.current = fila.current.then(() => salvarEquipeStart(startId, nomes))
      .then(() => setErro(null))
      .catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível salvar a equipe.'));
    return fila.current;
  };

  /** 1 toque: entra na rua escolhida (sai da outra, se estava em outra). Tocar de novo tira (só rua com Start). */
  const tocar = async (nome: string) => {
    if (!alvo) return;
    const k = chaveColaborador(nome);
    const atual = ondeEsta.get(k);
    if (atual === alvo.chave) {
      if (alvo.startId) await gravarStart(alvo.startId, equipeDe(alvo).filter(n => chaveColaborador(n) !== k));
      return; // em processo aberto, tirar/parar é no Centro de Operação
    }
    // Estava guardado em outra rua com Start: sai de lá.
    const outra = ruas.find(r => r.chave === atual && r.startId);
    if (outra?.startId) await gravarStart(outra.startId, equipeDe(outra).filter(n => chaveColaborador(n) !== k));
    const rotulo = rotuloComFuncao(nome, funcao);
    if (alvo.processoId) {
      const inicio = inicioDaEntrada(alvo.processoId, rotulo, alocacoes, alvo.startEm, new Date().toISOString()).inicio;
      addOperatorToProcess(alvo.processoId, alvo.rua, rotulo, 0, true, inicio);
      window.setTimeout(atualizarColaboradoresHoje, 2500);
      return;
    }
    // Rua com Start (ou livre: o 1º colaborador dá o Start): a rua já entra EM EXECUÇÃO com a equipe
    // contando desde o Start. Nº, caçamba, cliente, material e peso o apontador preenche depois no
    // Centro de Operação da rua (aba Rua).
    if (iniciando) return;
    setIniciando(true);
    try {
      let start = alvo.startId ? { id: alvo.startId, iniciado_em: alvo.startEm as string } : null;
      if (!start) {
        const r = await iniciar([alvo.rua], galpao);
        const novo = r.criados[0];
        if (!novo) { setErro(`A rua ${alvo.rua} acabou de ser usada em outro aparelho. Escolha de novo.`); return; }
        start = { id: novo.id, iniciado_em: novo.iniciado_em };
      }
      const id = abrirRuaSemDados(start, [...equipeDe(alvo), rotulo]);
      setRuaSel(`p:${id}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível dar o Start na rua.');
    } finally {
      setIniciando(false);
    }
  };

  const darStart = async () => {
    if (!marcadas.length || iniciando) return;
    setIniciando(true); setErro(null);
    try {
      const r = await iniciar(marcadas, galpao);
      if (r.ignoradas?.length) setErro(`Já tinham Start ou processo: ${r.ignoradas.join(', ')}.`);
      setModoStart(false); setMarcadas([]);
      // Uma rua só: já abre para tocar nos colaboradores.
      if (r.criados.length === 1) setRuaSel(`s:${r.criados[0].id}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível dar o Start.');
    } finally {
      setIniciando(false);
    }
  };

  /** Abre o processo da rua com Start, ainda sem os dados (ficam para o Centro de Operação), e põe a equipe. */
  const abrirRuaSemDados = (start: { id: string; iniciado_em: string }, nomes: string[], desdeAgora = false) => {
    if (!alvo) throw new Error('Escolha a rua.');
    const novo = createProcesso({
      numero_processo: '', cliente_id: '', cacamba: '', material: '', peso_kg: 0,
      rua: alvo.rua, molhado: false, galpao,
    }, start.iniciado_em);
    vincular(start.id, novo.id);
    const agora = new Date().toISOString();
    const vistos = new Set<string>();
    for (const n of nomes) {
      const k = chaveColaborador(n);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      const inicio = desdeAgora ? agora : inicioDaEntrada(novo.id, n, alocacoes, start.iniciado_em, agora).inicio;
      addOperatorToProcess(novo.id, alvo.rua, n, 0, true, inicio);
    }
    window.setTimeout(atualizarColaboradoresHoje, 2500);
    return novo.id;
  };

  /**
   * Leva as pessoas marcadas para a rua escolhida sem perder hora:
   *  1) servidor fecha onde estavam (rua: TRANSFERIDO; galpão) e a hora continua no galpão da rua já;
   *  2) entram na rua agora (rua com Start/livre: a rua já abre em execução, dados depois).
   */
  const levarTodos = async () => {
    if (!alvo || !levar?.length || iniciando) return;
    setIniciando(true); setErro(null);
    try {
      const rotulos = levar.map(n => {
        const k = chaveColaborador(n);
        const aberta = alocacoes.find(a => a.status === 'ATIVO' && chaveColaborador(a.operador_nome) === k);
        return aberta?.operador_nome ?? rotuloComFuncao(n, funcao);
      });
      const chaves = new Set(rotulos.map(chaveColaborador));
      // Sai das equipes guardadas de outras ruas com Start.
      for (const r of ruas) {
        if (!r.startId || r.chave === alvo.chave) continue;
        const eq = equipeDe(r);
        if (eq.some(n => chaves.has(chaveColaborador(n)))) await gravarStart(r.startId, eq.filter(n => !chaves.has(chaveColaborador(n))));
      }
      await transferirColaboradores(levar, galpao);
      const agora = new Date().toISOString();
      if (alvo.processoId) {
        for (const r of rotulos) addOperatorToProcess(alvo.processoId, alvo.rua, r, 0, true, agora);
      } else {
        let start = alvo.startId ? { id: alvo.startId, iniciado_em: alvo.startEm as string } : null;
        if (!start) {
          const r = await iniciar([alvo.rua], galpao);
          const novo = r.criados[0];
          if (!novo) { setErro(`A rua ${alvo.rua} acabou de ser usada em outro aparelho. Escolha de novo.`); return; }
          start = { id: novo.id, iniciado_em: novo.iniciado_em };
        }
        // Quem já estava guardado no Start entra desde o Start; quem foi levado agora, desde agora.
        const eq = alvo.startId ? equipeDe(alvo).filter(n => !chaves.has(chaveColaborador(n))) : [];
        const id = abrirRuaSemDados(start, eq);
        for (const r of rotulos) addOperatorToProcess(id, alvo.rua, r, 0, true, agora);
      }
      window.setTimeout(atualizarColaboradoresHoje, 2500);
      atualizarColaboradoresHoje();
      const quem = levar.length === 1 ? semFuncao(levar[0]) : `${levar.length} pessoas`;
      onLevado?.(`${quem} na Rua ${alvo.rua} (${galpao}) desde ${horaCurta(agora)}. A hora não parou.`);
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível levar para a rua.');
    } finally {
      setIniciando(false);
    }
  };

  const fechar = () => { atualizarColaboradoresHoje(); onFechar(); };
  const equipeAlvo = alvo ? equipeDe(alvo) : [];

  return (
    <div className={embutido ? '' : 'fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6'}>
      <div className={embutido
        ? 'space-y-4 rounded-2xl border border-slate-700 bg-slate-950/90 p-4 text-white'
        : 'w-full max-w-5xl space-y-4 rounded-2xl border border-emerald-500/30 bg-slate-950 p-4 text-white shadow-2xl sm:p-5'}>
        {!embutido && <>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={fechar} className="botao-secundario"><ArrowLeft className="h-4 w-4" /> Voltar</button>
            <h2 className="flex items-center gap-2 text-xl font-black"><Users className="h-6 w-6 text-emerald-300" /> {levar ? 'Mandar para outra rua' : 'Montar equipe'}</h2>
          </div>
          {!levar && (
            <button type="button" onClick={fechar} className="botao-principal">
              <Check className="h-4 w-4" /> Pronto
            </button>
          )}
        </div>

        {/* 1. Galpão */}
        <section className="space-y-2">
          <p className="text-sm font-black text-emerald-300">1. Galpão</p>
          <div className="flex flex-wrap gap-2">
            {galpoes.map(g => (
              <button key={g} type="button" onClick={() => { setGalpao(g); setRuaSel(null); }}
                className={`rounded-xl border px-5 py-3 text-base font-black ${g === galpao ? 'border-emerald-400 bg-emerald-500/25' : 'border-slate-700 bg-slate-900 hover:border-emerald-500/60'}`}>
                {g}
              </button>
            ))}
          </div>
        </section>
        </>}

        {/* 2. Rua */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black text-emerald-300">{embutido ? `Ruas do ${galpao}` : '2. Rua'}</p>
            {/* Botão inteligente de Start: marca as ruas que vão ter operador e dá o Start de uma vez. */}
            {!levar && (modoStart ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!marcadas.length || iniciando} onClick={() => void darStart()} className="botao-principal">
                  {iniciando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Dar Start {marcadas.length ? `em ${marcadas.length} rua${marcadas.length > 1 ? 's' : ''}` : ''}
                </button>
                <button type="button" onClick={() => { setModoStart(false); setMarcadas([]); }} className="botao-secundario">Cancelar</button>
              </div>
            ) : (
              <button type="button" onClick={() => { setModoStart(true); setRuaSel(null); }} className="botao-principal">
                <Play className="h-4 w-4" /> Start nas ruas
              </button>
            ))}
          </div>
          {!isReady ? (
            <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando ruas...</p>
          ) : (
            <>
              {/* Start só nas ruas que vão ter operadores (Renan): elas vêm primeiro, em destaque. */}
              {[
                { titulo: 'Com Start / em execução', lista: ruasComStart },
                { titulo: 'Livres', lista: ruasSemStart },
              ].filter(g => g.lista.length > 0).map(g => (
              <div key={g.titulo} className="space-y-1.5">
              <p className="text-[13px] font-bold text-slate-300">{g.titulo}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {g.lista.map(r => {
                const qtd = equipeDe(r).length;
                const on = r.chave === ruaSel;
                const sub = r.outroGalpao ? `em uso no ${r.outroGalpao}` : r.numero ? `nº ${r.numero}` : r.processoId ? 'Em execução • falta nº' : r.startEm ? `Start ${horaCurta(r.startEm)}` : 'Livre';
                return (
                  <button key={r.chave} type="button"
                    disabled={!!r.outroGalpao || (modoStart && (!!r.startId || !!r.processoId))}
                    onClick={() => (modoStart ? setMarcadas(m => (m.includes(r.rua) ? m.filter(x => x !== r.rua) : [...m, r.rua])) : setRuaSel(r.chave))}
                    className={`rounded-xl border px-3 py-3 text-left disabled:opacity-40 ${modoStart && marcadas.includes(r.rua) ? 'border-sky-300 bg-sky-500/25 ring-2 ring-sky-300/40' : on ? 'border-[#22c55e] bg-[#22c55e]/25' : r.processoId || r.startId ? 'border-emerald-700 bg-slate-900 hover:border-[#22c55e]' : 'border-slate-700 bg-slate-900/60 hover:border-[#22c55e]'}`}>
                    <span className="block text-base font-black">{r.rua}</span>
                    <span className={`block text-[13px] ${r.processoId ? 'text-emerald-300' : r.startId ? 'text-sky-300' : 'text-slate-400'}`}>
                      {modoStart && !r.startId && !r.processoId && !r.outroGalpao ? (marcadas.includes(r.rua) ? '☑ Start' : '☐ Marcar') : sub}
                    </span>
                    {qtd > 0 && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[13px] font-bold text-emerald-300"><Users className="h-3.5 w-3.5" /> {qtd}</span>
                    )}
                  </button>
                );
              })}
              </div>
              </div>
              ))}
            </>
          )}
        </section>

        {/* 3. Levar quem foi marcado na aba Colaboradores */}
        {levar && (
          <section ref={passo3} className="space-y-3 rounded-2xl border border-emerald-500/25 bg-slate-900/70 p-4">
            <p className="text-sm font-black text-emerald-300">3. Quem vai</p>
            <div className="flex flex-wrap gap-1.5">
              {levar.map(n => (
                <span key={n} className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-500/25 px-4 py-2.5 text-[15px] font-bold">
                  <Check className="h-3.5 w-3.5 text-emerald-300" /> {semFuncao(n)}
                </span>
              ))}
            </div>
            <button type="button" disabled={!alvo || iniciando} onClick={() => void levarTodos()} className="botao-principal !px-5 !py-3 !text-base">
              {iniciando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
              {alvo ? `Levar ${levar.length === 1 ? semFuncao(levar[0]) : `${levar.length} pessoas`} para a Rua ${alvo.rua}` : 'Escolha a rua acima'}
            </button>
            <p className="text-[13px] text-slate-400">A hora para onde estavam e continua na rua nova no mesmo instante. Rua livre ganha o Start agora; os dados do processo (nº, caçamba, cliente, peso) o apontador coloca depois na aba Rua.</p>
          </section>
        )}

        {/* 3. Colaboradores */}
        {alvo && !levar && (
          <section ref={passo3} className="space-y-3 rounded-2xl border border-emerald-500/25 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-black text-emerald-300">
                {embutido ? '' : '3. '}Colaboradores da Rua {alvo.rua}
                {alvo.startEm && <span className="ml-2 inline-flex items-center gap-1 font-bold text-sky-300"><Play className="h-3.5 w-3.5" /> horas desde o Start {horaCurta(alvo.startEm)}</span>}
              </p>
              <FuncaoSelect value={funcao} onChange={setFuncao} className="w-52 !rounded-xl" />
            </div>

            {/* Quem já está nesta rua */}
            <div className="flex flex-wrap gap-1.5">
              {equipeAlvo.length === 0 ? (
                <span className="text-[13px] text-slate-400">Ninguém ainda. Toque nos nomes abaixo.</span>
              ) : equipeAlvo.map(n => {
                // Rua só com Start: tocar tira. Rua em execução: tocar abre o lápis (parar, corrigir, trocar...).
                const editar = !alvo.startId && onEditarPessoa;
                return (
                  <button key={n} type="button" disabled={!alvo.startId && !editar}
                    onClick={() => (alvo.startId ? void tocar(semFuncao(n)) : onEditarPessoa?.(semFuncao(n)))}
                    title={alvo.startId ? 'Tirar desta rua' : editar ? 'Editar, parar, trocar de rua, corrigir' : 'Para parar ou tirar, use o Centro de Operação'}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-500/25 px-4 py-2.5 text-[15px] font-bold hover:bg-emerald-500/35 disabled:cursor-default">
                    <Check className="h-3.5 w-3.5 text-emerald-300" /> {n}
                    {alvo.startId ? <X className="h-3.5 w-3.5 text-slate-300" /> : editar ? <Pencil className="h-3.5 w-3.5 text-slate-200" /> : null}
                  </button>
                );
              })}
            </div>
            {!alvo.startId && !alvo.processoId && (
              <p className="text-[13px] text-slate-400">Rua livre: o 1º colaborador tocado dá o Start.</p>
            )}
            {alvo.processoId && (
              <p className="text-[13px] text-slate-400">{alvo.numero ? `Processo nº ${alvo.numero} em execução.` : "Em execução • falta nº do processo (aba Rua)."}</p>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar colaborador (nome)..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm focus:border-emerald-400 focus:outline-none" />
            </div>

            {[
              { titulo: `Hoje / últimos dias no ${galpao}`, lista: candidatosTopo },
              { titulo: `Todos os colaboradores cadastrados (${candidatosTodos.length})`, lista: candidatosTodos },
            ].filter(g => g.lista.length > 0).map(g => (
            <div key={g.titulo} className="space-y-1.5">
            <p className="text-[13px] font-bold text-slate-300">{g.titulo}</p>
            <div className="flex flex-wrap gap-1.5">
              {g.lista.filter(n => ondeEsta.get(chaveColaborador(n)) !== alvo.chave).map(n => {
                const outra = ruas.find(r => r.chave === ondeEsta.get(chaveColaborador(n)));
                return (
                  <button key={n} type="button" disabled={iniciando} onClick={() => void tocar(n)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-4 py-2.5 text-[15px] font-bold text-slate-100 hover:border-emerald-400 hover:bg-emerald-500/10">
                    {n}
                    {outra && <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-amber-300"><Truck className="h-3 w-3" /> {outra.rua}</span>}
                  </button>
                );
              })}
            </div>
            </div>
            ))}
            <div className="flex flex-wrap gap-1.5">
              {candidatos.length === 0 && <span className="text-[13px] text-slate-400">Ninguém encontrado. Use a busca.</span>}
            </div>
          </section>
        )}

        {erro && <p className="rounded-xl bg-rose-950/80 px-4 py-2.5 text-sm font-bold text-rose-200">{erro}</p>}
      </div>
    </div>
  );
};
