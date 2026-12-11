/**
 * <PaginaColaboradores /> — aba "Colaboradores" (pedido do Renan, dez/2026).
 *
 *  - Um cartão por galpão (do cadastro de galpões: G1–G4, Doca e os que vierem) com quantas
 *    pessoas estão lá agora. Clicar no cartão mostra a lista daquele galpão.
 *  - Cada pessoa: onde está (rua, Manual, Monte, Umidade ou no galpão sem processo), desde quando
 *    e as horas de hoje (por galpão, se passou por mais de um) contra a jornada de 8h48.
 *  - Caminho do apontador (Renan, 11/12/2026): Start na rua → galpão → rua (24) → colaboradores →
 *    depois a aba Rua com nº, caçamba, cliente e peso. "Montar equipe nas ruas" é o botão principal.
 *  - Marcar pessoas → "Mandar para outra rua": escolhe galpão e rua; a hora para onde estava e
 *    continua na rua nova no mesmo instante (sem perder hora homem). Sem "jogar no galpão" sem rua.
 *  - Lápis em cada pessoa → <AcoesColaborador />: parar com motivo, tirar/trocar de rua,
 *    transferir, corrigir hora de entrada/saída e excluir entrada (Master na hora; demais = pedido).
 */
import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Loader2, Pause, Pencil, Truck, Users } from 'lucide-react';
import { useProcessSessions } from '../../hooks/useProcessSessions';
import { AcoesColaborador, MOTIVOS_PARADA, entradaAberta } from './AcoesColaborador';
import { MontarEquipe } from '../montar-equipe/MontarEquipe';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';
import {
  atualizarColaboradoresHoje, horaCurta, horas, pararColaboradores, useColaboradoresHoje,
  type PessoaHoje,
} from './useColaboradoresHoje';


export const PaginaColaboradores: React.FC<{ galpaoAtivo: string; perfil?: string }> = ({ galpaoAtivo, perfil }) => {
  const { dados, erro } = useColaboradoresHoje();
  const { alocacoes, stopOperatorSession } = useProcessSessions();
  const [acoesDe, setAcoesDe] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [montando, setMontando] = useState(false);
  /** "Mandar para outra rua": quem vai (abre o Montar equipe no modo levar). */
  const [levando, setLevando] = useState<string[] | null>(null);

  const galpoes = dados?.galpoes ?? [];
  const galpao = escolhido ?? (galpoes.includes(galpaoAtivo) ? galpaoAtivo : galpoes[0] ?? galpaoAtivo);

  const porGalpao = useMemo(() => {
    const m = new Map<string, PessoaHoje[]>();
    for (const p of dados?.pessoas ?? []) m.set(p.galpao, [...(m.get(p.galpao) ?? []), p]);
    return m;
  }, [dados]);

  const pessoas = useMemo(() => {
    const l = porGalpao.get(galpao) ?? [];
    // Trabalhando primeiro; depois os parados.
    return [...l].sort((a, b) => (a.situacao === b.situacao ? a.nome.localeCompare(b.nome, 'pt-BR') : a.situacao === 'TRABALHANDO' ? -1 : 1));
  }, [porGalpao, galpao]);

  const selecionados = pessoas.filter(p => marcados.includes(p.chave));
  // Parar vale para quem está com a hora rodando no galpão ou numa rua/manual (Monte/Umidade: pela equipe).
  const podemParar = selecionados.filter(p => p.presencaId || entradaAberta(p)?.ref?.tipo === 'SESSAO');
  const pessoaAcoes = acoesDe ? (dados?.pessoas ?? []).find(p => p.chave === acoesDe) ?? null : null;
  const jornadaMin = dados?.jornada.minutos ?? 528;

  const trocarGalpao = (g: string) => { setEscolhido(g); setMarcados([]); };
  const alternar = (k: string) => setMarcados(m => (m.includes(k) ? m.filter(x => x !== k) : [...m, k]));

  const executar = async (acao: () => Promise<unknown>, ok: string) => {
    setEnviando(true); setFalha(null);
    try {
      await acao();
      setAviso(ok);
      window.setTimeout(() => setAviso(a => (a === ok ? null : a)), 6000);
      setMarcados([]);
      atualizarColaboradoresHoje();
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setEnviando(false);
    }
  };

  const parar = (motivo: string) => {
    const nomes = podemParar.map(p => p.nome);
    const noGalpao = podemParar.filter(p => p.presencaId).map(p => p.nome);
    void executar(async () => {
      for (const p of podemParar) {
        const t = entradaAberta(p);
        if (t?.ref?.tipo === 'SESSAO' && alocacoes.some(a => a.id === t.ref!.id)) stopOperatorSession(t.ref.id, motivo, 'PAUSADO');
      }
      if (noGalpao.length) await pararColaboradores(noGalpao, motivo);
      // A rua sincroniza em seguida: lê de novo daqui a pouco.
      window.setTimeout(atualizarColaboradoresHoje, 3000);
    }, `Hora parada (${motivo}): ${nomes.join(', ')}.`);
  };

  return (
    <div className="space-y-4 pb-24">
      <CabecalhoPagina icone={Users} titulo="Colaboradores"
        descricao={`Quantas pessoas há hoje em cada galpão. Jornada ${dados?.jornada.inicio ?? '06:25'}–${dados?.jornada.fim ?? '16:13'} (${horas(jornadaMin)} + 1h de almoço).`} />

      {erro && !dados && <p className="rounded-xl bg-rose-950/70 px-4 py-3 text-sm font-bold text-rose-200">{erro}</p>}
      {!dados && !erro && (
        <p className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>
      )}

      {dados && (
        <>
          {/* O caminho do apontador (Renan): Start → galpão → rua → colaboradores → aba Rua. */}
          <div className="rounded-2xl border border-emerald-500/40 bg-[#06261C]/95 p-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-slate-200">
                {['Start na rua', 'Galpão', 'Rua (24)', 'Colaboradores', 'Aba Rua: nº, caçamba, cliente, peso'].map((t, i) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#22c55e] text-[13px] font-black text-slate-950">{i + 1}</span>
                    {t}{i < 4 && <span className="text-slate-500">›</span>}
                  </li>
                ))}
              </ol>
              <button type="button" onClick={() => setMontando(true)} className="botao-principal !px-6 !py-3.5 !text-base">
                <Truck className="h-5 w-5" /> Montar equipe nas ruas
              </button>
            </div>
            <p className="mt-2 text-[13px] text-slate-300">Rua livre ganha o Start no 1º colaborador tocado; as horas de todos contam desde o Start.</p>
          </div>

          {/* Um cartão por galpão: pessoas trabalhando agora (+ paradas). */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {galpoes.map(g => {
              const l = porGalpao.get(g) ?? [];
              const trabalhando = l.filter(p => p.situacao === 'TRABALHANDO').length;
              const parados = l.length - trabalhando;
              const ativo = g === galpao;
              return (
                <button key={g} type="button" onClick={() => trocarGalpao(g)}
                  className={`rounded-2xl border px-4 py-3 text-left transition-colors ${ativo
                    ? 'border-emerald-400 bg-emerald-500/20 text-white'
                    : 'border-slate-700 bg-slate-950/90 text-slate-200 hover:border-emerald-500/60 hover:bg-slate-900'}`}>
                  <p className="text-sm font-black">{g}</p>
                  <p className="text-3xl font-black leading-tight">{trabalhando}</p>
                  <p className="text-xs font-semibold text-slate-400">
                    trabalhando{parados > 0 ? ` • ${parados} parado${parados > 1 ? 's' : ''}` : ''}
                  </p>
                </button>
              );
            })}
          </div>

          {aviso && <p className="rounded-xl bg-emerald-950/80 px-4 py-2.5 text-sm font-bold text-emerald-200">{aviso}</p>}
          {falha && <p className="rounded-xl bg-rose-950/80 px-4 py-2.5 text-sm font-bold text-rose-200">{falha}</p>}

          <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-950/90 p-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black">{galpao} — {pessoas.length} pessoa{pessoas.length === 1 ? '' : 's'} hoje</h2>
              <button type="button" onClick={() => setMontando(true)} className="botao-principal">
                <Truck className="h-4 w-4" /> Montar equipe
              </button>
            </div>

            {pessoas.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">Ninguém lançado no {galpao} hoje.</p>
            ) : (
              <ul className="divide-y divide-slate-800">
                {pessoas.map(p => {
                  const on = marcados.includes(p.chave);
                  const outros = Object.entries(p.porGalpao).filter(([, m]) => m > 0);
                  return (
                    <li key={p.chave} className="flex items-center gap-2">
                      <button type="button" onClick={() => alternar(p.chave)} aria-pressed={on}
                        className={`flex min-w-0 flex-1 flex-wrap items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors ${on ? 'bg-emerald-500/15' : 'hover:bg-slate-900'}`}>
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${on ? 'border-emerald-400 bg-emerald-500 text-white' : 'border-slate-600'}`}>
                          {on && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span className="min-w-[160px] flex-1">
                          <span className="block text-sm font-black">{p.nome}</span>
                          <span className="block text-[13px] text-slate-400">
                            {p.onde} • {p.situacao === 'TRABALHANDO' ? `desde ${horaCurta(p.desde)}` : `parado${p.motivo ? `: ${p.motivo}` : ''} às ${horaCurta(p.desde)}`}
                          </span>
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${p.situacao === 'TRABALHANDO' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                          {p.situacao === 'TRABALHANDO' ? 'Trabalhando' : 'Parado'}
                        </span>
                        <span className="w-32 text-right">
                          <span className="block font-mono text-sm font-black">{horas(p.minutos)} <span className="text-xs font-semibold text-slate-500">de {horas(jornadaMin)}</span></span>
                          {outros.length > 1 && (
                            <span className="block text-xs text-slate-400">{outros.map(([g, m]) => `${g} ${horas(m)}`).join(' • ')}</span>
                          )}
                        </span>
                      </button>
                      <button type="button" onClick={() => setAcoesDe(p.chave)} title="Editar, corrigir hora, parar, trocar de rua, excluir"
                        aria-label={`Ações de ${p.nome}`} className="botao-secundario shrink-0">
                        <Pencil className="h-4 w-4" /> <span className="hidden sm:inline">Editar</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {pessoaAcoes && dados && (
        <AcoesColaborador pessoa={pessoaAcoes} master={perfil === 'Master'} jornadaMin={jornadaMin}
          onFechar={() => setAcoesDe(null)}
          onTrocarRua={() => { setLevando([pessoaAcoes.nome]); setAcoesDe(null); }}
          onFeito={msg => { setAcoesDe(null); setMarcados([]); setAviso(msg); window.setTimeout(() => setAviso(a => (a === msg ? null : a)), 7000); }} />
      )}

      {montando && dados && (
        <MontarEquipe galpoes={galpoes} galpaoInicial={galpao} onFechar={() => setMontando(false)} />
      )}

      {levando && dados && (
        <MontarEquipe galpoes={galpoes} galpaoInicial={galpao} levar={levando}
          onFechar={() => setLevando(null)}
          onLevado={msg => { setMarcados([]); setAviso(msg); window.setTimeout(() => setAviso(a => (a === msg ? null : a)), 7000); }} />
      )}

      {/* Barra de ações: aparece só com alguém marcado. */}
      {selecionados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-emerald-500/40 bg-[#06261C]/95 px-4 py-3 text-white shadow-2xl backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-black">{selecionados.length} marcado{selecionados.length > 1 ? 's' : ''}:</span>
            {selecionados.length === 1 && (
              <button type="button" onClick={() => setAcoesDe(selecionados[0].chave)} className="botao-secundario">
                <Pencil className="h-4 w-4" /> Editar / corrigir
              </button>
            )}
            <button type="button" disabled={enviando} onClick={() => setLevando(selecionados.map(p => p.nome))} className="botao-principal">
              <ArrowRightLeft className="h-4 w-4" /> Mandar para outra rua
            </button>
            {podemParar.length > 0 && (
              <>
                <span className="ml-2 inline-flex items-center gap-1 text-sm font-bold text-amber-200"><Pause className="h-4 w-4" /> Parar</span>
                {MOTIVOS_PARADA.map(m => (
                  <button key={m} type="button" disabled={enviando} onClick={() => parar(m)}
                    className="botao-aviso">{m}</button>
                ))}
              </>
            )}
            <button type="button" onClick={() => setMarcados([])} className="botao-secundario ml-auto">
              Cancelar
            </button>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
          </div>
          {podemParar.length < selecionados.length && podemParar.length > 0 && (
            <p className="mx-auto mt-1 max-w-5xl text-xs text-slate-300">No Monte/Umidade a hora é da equipe: pare pelo Centro de Operação do Monte/Umidade.</p>
          )}
        </div>
      )}
    </div>
  );
};
