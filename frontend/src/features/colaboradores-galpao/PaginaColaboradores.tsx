/**
 * <PaginaColaboradores /> — aba "Colaboradores" (pedido do Renan, dez/2026).
 *
 *  - Um cartão por galpão (do cadastro de galpões: G1–G4, Doca e os que vierem) com quantas
 *    pessoas estão lá agora. Clicar no cartão mostra a lista daquele galpão.
 *  - Cada pessoa: onde está (rua, Manual, Monte, Umidade ou no galpão sem processo), desde quando
 *    e as horas de hoje (por galpão, se passou por mais de um) contra a jornada de 8h48.
 *  - Marcar pessoas → "Transferir para G3": a hora para onde ela estava e continua no galpão novo
 *    no mesmo instante (sem perder hora homem).
 *  - "Colocar pessoas no G3": registra quem está trabalhando num galpão sem processo apontado.
 */
import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Loader2, Pause, Truck, UserPlus, Users, X } from 'lucide-react';
import { MontarEquipe } from '../montar-equipe/MontarEquipe';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { chaveColaborador } from '../colaboradores/identidadeColaborador';
import {
  atualizarColaboradoresHoje, horaCurta, horas, pararColaboradores, transferirColaboradores, useColaboradoresHoje,
  type PessoaHoje,
} from './useColaboradoresHoje';

const MOTIVOS_PARADA = ['Almoço', 'Fim de expediente', 'Parada técnica'];
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const PaginaColaboradores: React.FC<{ galpaoAtivo: string }> = ({ galpaoAtivo }) => {
  const { dados, erro } = useColaboradoresHoje();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [colocando, setColocando] = useState(false);
  const [montando, setMontando] = useState(false);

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
  const podemParar = selecionados.filter(p => p.presencaId);
  const jornadaMin = dados?.jornada.minutos ?? 528;

  const trocarGalpao = (g: string) => { setEscolhido(g); setMarcados([]); setColocando(false); };
  const alternar = (k: string) => setMarcados(m => (m.includes(k) ? m.filter(x => x !== k) : [...m, k]));

  const executar = async (acao: () => Promise<unknown>, ok: string) => {
    setEnviando(true); setFalha(null);
    try {
      await acao();
      setAviso(ok);
      window.setTimeout(() => setAviso(a => (a === ok ? null : a)), 6000);
      setMarcados([]);
      setColocando(false);
      atualizarColaboradoresHoje();
    } catch (e) {
      setFalha(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setEnviando(false);
    }
  };

  const transferir = (destino: string) => {
    const nomes = selecionados.map(p => p.nome);
    void executar(() => transferirColaboradores(nomes, destino),
      `${nomes.length === 1 ? nomes[0] : `${nomes.length} pessoas`} no ${destino} desde ${horaCurta(new Date().toISOString())}. A hora continua rodando.`);
  };

  const parar = (motivo: string) => {
    const nomes = podemParar.map(p => p.nome);
    void executar(() => pararColaboradores(nomes, motivo), `Hora parada (${motivo}): ${nomes.join(', ')}.`);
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
              <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMontando(true)}
                className="botao-principal !px-5 !py-3 !text-base">
                <Truck className="h-4 w-4" /> Montar equipe nas ruas
              </button>
              <button type="button" onClick={() => setColocando(c => !c)}
                className="botao-secundario">
                {colocando ? <X className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {colocando ? 'Fechar' : 'Colocar pessoas num galpão'}
              </button>
              </div>
            </div>

            {colocando && (
              <ColocarNoGalpao galpoes={galpoes} galpaoInicial={galpao}
                jaAqui={g => (porGalpao.get(g) ?? []).filter(p => p.situacao === 'TRABALHANDO').map(p => p.nome)}
                enviando={enviando}
                onConfirmar={(nomes, destino) => void executar(() => transferirColaboradores(nomes, destino),
                  `${nomes.length === 1 ? nomes[0] : `${nomes.length} pessoas`} no ${destino}. A hora está rodando.`)} />
            )}

            {pessoas.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">Ninguém lançado no {galpao} hoje.</p>
            ) : (
              <ul className="divide-y divide-slate-800">
                {pessoas.map(p => {
                  const on = marcados.includes(p.chave);
                  const outros = Object.entries(p.porGalpao).filter(([, m]) => m > 0);
                  return (
                    <li key={p.chave}>
                      <button type="button" onClick={() => alternar(p.chave)} aria-pressed={on}
                        className={`flex w-full flex-wrap items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors ${on ? 'bg-emerald-500/15' : 'hover:bg-slate-900'}`}>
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
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {montando && dados && (
        <MontarEquipe galpoes={galpoes} galpaoInicial={galpao} onFechar={() => setMontando(false)} />
      )}

      {/* Barra de ações: aparece só com alguém marcado. */}
      {selecionados.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-emerald-500/40 bg-[#06261C]/95 px-4 py-3 text-white shadow-2xl backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-black">{selecionados.length} marcado{selecionados.length > 1 ? 's' : ''}:</span>
            <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-200"><ArrowRightLeft className="h-4 w-4" /> Transferir para</span>
            {galpoes.filter(g => g !== galpao).map(g => (
              <button key={g} type="button" disabled={enviando} onClick={() => transferir(g)}
                className="botao-principal">{g}</button>
            ))}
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
            <p className="mx-auto mt-1 max-w-5xl text-xs text-slate-300">Parar vale só para quem está no galpão sem processo. Quem está numa rua para pelo Centro de Operação.</p>
          )}
        </div>
      )}
    </div>
  );
};

/** Busca no cadastro e marca várias pessoas para colocar no galpão (hora começa agora). */
const ColocarNoGalpao: React.FC<{
  galpoes: string[]; galpaoInicial: string; jaAqui: (galpao: string) => string[];
  enviando: boolean; onConfirmar: (nomes: string[], galpao: string) => void;
}> = ({ galpoes, galpaoInicial, jaAqui: quemEsta, enviando, onConfirmar }) => {
  const [galpao, setGalpao] = useState(galpaoInicial);
  const jaAqui = useMemo(() => quemEsta(galpao), [quemEsta, galpao]);
  const cadastro = useColaboradoresCadastrados();
  const [busca, setBusca] = useState('');
  const [marcados, setMarcados] = useState<string[]>([]);
  const aqui = useMemo(() => new Set(jaAqui.map(chaveColaborador)), [jaAqui]);
  const opcoes = useMemo(() => {
    const b = norm(busca);
    return cadastro
      .map(c => c.nome)
      .filter(n => !aqui.has(chaveColaborador(n)) && (!b || norm(n).includes(b)))
      .sort((a, z) => a.localeCompare(z, 'pt-BR'))
      .slice(0, 40);
  }, [cadastro, busca, aqui]);
  const digitadoNovo = busca.trim().length >= 2 && !cadastro.some(c => norm(c.nome) === norm(busca));
  const alternar = (n: string) => setMarcados(m => (m.includes(n) ? m.filter(x => x !== n) : [...m, n]));

  return (
    <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-slate-900/80 p-3">
      {/* Escolhe o galpão aqui mesmo (G1–G4, Doca e os que forem criados). */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-black text-emerald-300">Galpão:</span>
        {galpoes.map(g => (
          <button key={g} type="button" onClick={() => setGalpao(g)}
            className={g === galpao ? 'botao-principal' : 'botao-secundario'}>{g}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar colaborador..." autoFocus
          className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none" />
        {digitadoNovo && (
          <button type="button" onClick={() => { alternar(busca.replace(/\s+/g, ' ').trim()); setBusca(''); }}
            className="botao-secundario">
            + “{busca.trim()}”
          </button>
        )}
        <button type="button" disabled={enviando || marcados.length === 0} onClick={() => onConfirmar(marcados, galpao)}
          className="botao-principal">
          <UserPlus className="h-4 w-4" /> Colocar {marcados.length || ''} no {galpao}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[...marcados.filter(m => !opcoes.includes(m)), ...opcoes].map(n => {
          const on = marcados.includes(n);
          return (
            <button key={n} type="button" onClick={() => alternar(n)} aria-pressed={on}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-bold ${on
                ? 'border-emerald-400 bg-emerald-500/25 text-white' : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400'}`}>
              {on && <Check className="h-3.5 w-3.5 text-emerald-300" />}{n}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-400">Se a pessoa estiver com a hora rodando em outro lugar, ela é transferida (a hora não para).</p>
    </div>
  );
};
