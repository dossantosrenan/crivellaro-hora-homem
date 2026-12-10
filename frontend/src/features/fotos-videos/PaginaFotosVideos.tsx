/**
 * <PaginaFotosVideos /> — aba "Fotos e Vídeos" (pedido do Renan, dez/2026).
 *
 * Arquivo central de TODAS as fotos e vídeos tirados dentro dos processos (Rua, Manual, Monte,
 * Umidade), cada um com os dados do seu processo (nº, caçamba, cliente, material, peso, rua).
 * As fotos continuam sendo tiradas dentro de cada processo; aqui só se procura, vê (sem baixar)
 * e exclui para liberar espaço. Qualquer perfil pode excluir (decisão do Renan).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Film, Images, Loader2, Play, Search, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';
import { BotoesAbas, IdAba } from '../processo-abas/AbasProcessos';

type TipoProcesso = 'RUA' | 'MANUAL' | 'MONTE' | 'UMIDADE';

interface ProcessoResumo { numero: string; cacamba: string; cliente: string; material: string; pesoKg: number }

export interface MidiaCentral {
  id: string;
  midia: 'foto' | 'video';
  mimeType: string;
  bytes: number;
  categoria: string;
  observacao: string;
  localizacao: string;
  capturadaEm: string;
  tipo: TipoProcesso;
  processoId: string | null;
  rua: string;
  galpao: string | null;
  situacao: string;
  inicio: string | null;
  fim: string | null;
  processos: ProcessoResumo[];
}

interface Resposta {
  itens: MidiaCentral[];
  geral: { fotos: number; videos: number; bytes: number };
  contagem: Record<TipoProcesso, number>;
}

const ABA_PARA_TIPO: Partial<Record<IdAba, TipoProcesso>> = { ruas: 'RUA', manual: 'MANUAL', monte: 'MONTE', umidade: 'UMIDADE' };
const NOME_TIPO: Record<TipoProcesso, string> = { RUA: 'Rua', MANUAL: 'Manual', MONTE: 'Monte', UMIDADE: 'Umidade' };
const COR_TIPO: Record<TipoProcesso, string> = {
  RUA: 'bg-emerald-500/15 text-emerald-300',
  MANUAL: 'bg-amber-500/15 text-amber-300',
  MONTE: 'bg-cyan-500/15 text-cyan-300',
  UMIDADE: 'bg-sky-500/15 text-sky-300',
};
const POR_PAGINA = 60;

const arquivo = (id: string) => `/api/operations/evidence/${encodeURIComponent(id)}/arquivo`;

export const tamanho = (bytes: number) =>
  bytes >= 1024 * 1024 * 1024 ? `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
    : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const dataHora = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const peso = (kg: number) => `${kg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`;

/** Normaliza para buscar sem ligar para maiúsculas/acentos. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const PaginaFotosVideos: React.FC = () => {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState<IdAba | null>(null);
  const [midia, setMidia] = useState<'' | 'foto' | 'video'>('');
  const [numero, setNumero] = useState('');
  const [cacamba, setCacamba] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [vendo, setVendo] = useState<MidiaCentral | null>(null);
  const [confirmaId, setConfirmaId] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setDados(await api.get<Resposta>('/operations/midias'));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as fotos e vídeos.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { setLimite(POR_PAGINA); }, [aba, midia, numero, cacamba]);

  const tipo = aba ? ABA_PARA_TIPO[aba] : undefined;
  const filtrados = useMemo(() => {
    const n = norm(numero);
    const c = norm(cacamba);
    return (dados?.itens ?? []).filter(i =>
      (!tipo || i.tipo === tipo) &&
      (!midia || i.midia === midia) &&
      (!n || i.processos.some(p => norm(p.numero).includes(n))) &&
      (!c || i.processos.some(p => norm(p.cacamba).includes(c))));
  }, [dados, tipo, midia, numero, cacamba]);

  const somaFiltro = filtrados.reduce((s, i) => s + i.bytes, 0);
  const temFiltro = !!(tipo || midia || numero || cacamba);

  const excluir = async (m: MidiaCentral) => {
    setConfirmaId(null);
    setExcluindo(m.id);
    try {
      await api.del(`/operations/evidence/${encodeURIComponent(m.id)}`);
    } catch (e) {
      if (!(e instanceof Error && /não encontrada/i.test(e.message))) {
        setErro(e instanceof Error ? e.message : 'Não foi possível excluir.');
        setExcluindo(null);
        return;
      }
    }
    setDados(d => d && {
      ...d,
      itens: d.itens.filter(i => i.id !== m.id),
      geral: {
        fotos: d.geral.fotos - (m.midia === 'foto' ? 1 : 0),
        videos: d.geral.videos - (m.midia === 'video' ? 1 : 0),
        bytes: Math.max(0, d.geral.bytes - m.bytes),
      },
      contagem: { ...d.contagem, [m.tipo]: Math.max(0, d.contagem[m.tipo] - 1) },
    });
    if (vendo?.id === m.id) setVendo(null);
    setExcluindo(null);
  };

  const botaoExcluir = (m: MidiaCentral, grande = false) => confirmaId === m.id ? (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button type="button" onClick={() => excluir(m)}
        className={`rounded-lg bg-rose-600 font-black text-white hover:bg-rose-500 ${grande ? 'px-4 py-2 text-sm' : 'px-2.5 py-1.5 text-xs'}`}>
        Sim, excluir
      </button>
      <button type="button" onClick={() => setConfirmaId(null)}
        className={`rounded-lg bg-slate-800 font-bold text-slate-200 hover:bg-slate-700 ${grande ? 'px-4 py-2 text-sm' : 'px-2.5 py-1.5 text-xs'}`}>
        Não
      </button>
    </span>
  ) : (
    <button type="button" onClick={() => setConfirmaId(m.id)} disabled={excluindo === m.id}
      className={`inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 font-bold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50 ${grande ? 'px-4 py-2 text-sm' : 'px-2.5 py-1.5 text-xs'}`}>
      {excluindo === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      Excluir {m.midia === 'video' ? 'vídeo' : 'foto'}
    </button>
  );

  /** Dados do processo dono da mídia. Clicar no nº filtra por ele. */
  const dadosProcesso = (m: MidiaCentral) => (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-xs font-black ${COR_TIPO[m.tipo]}`}>{NOME_TIPO[m.tipo]}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.situacao === 'Finalizado' ? 'bg-slate-700 text-slate-200' : m.situacao === 'Em execução' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-800 text-slate-400'}`}>
          {m.situacao}
        </span>
        {m.rua && <span className="text-xs font-bold text-slate-300">Rua {m.rua}</span>}
        {m.galpao && <span className="text-xs text-slate-400">• {m.galpao}</span>}
      </div>
      {m.processos.length === 0 ? (
        <p className="text-xs text-slate-500">Sem nº de processo (foto tirada antes de abrir o processo).</p>
      ) : m.processos.map((p, i) => (
        <p key={`${p.numero}-${i}`} className="text-xs text-slate-300">
          <button type="button" onClick={() => { setNumero(p.numero); setVendo(null); }} title="Ver só as fotos/vídeos deste processo"
            className="font-black text-white underline decoration-emerald-400/60 underline-offset-2 hover:text-emerald-300">
            Nº {p.numero}
          </button>
          {' • '}Caçamba <b className="text-white">{p.cacamba || '—'}</b>
          {p.cliente && <> • {p.cliente}</>}
          {p.material && <> • {p.material}</>}
          {p.pesoKg > 0 && <> • {peso(p.pesoKg)}</>}
        </p>
      ))}
    </div>
  );

  const visiveis = filtrados.slice(0, limite);

  return (
    <div className="space-y-4">
      <CabecalhoPagina
        icone={Images}
        titulo="Fotos e Vídeos"
        descricao="Tudo o que foi fotografado ou filmado dentro dos processos, com o nº do processo e a caçamba. Clique para ver; exclua o que não precisa para liberar espaço."
      >
        {dados && (
          <div className="text-right text-sm">
            <p className="font-black text-white">{dados.geral.fotos} foto(s) • {dados.geral.videos} vídeo(s)</p>
            <p className="text-slate-300">Ocupam {tamanho(dados.geral.bytes)}</p>
          </div>
        )}
      </CabecalhoPagina>

      <BotoesAbas
        rotulo="Fotos e vídeos por processo"
        valor={aba}
        onEscolher={id => setAba(a => (a === id ? null : id))}
        contagem={dados ? { ruas: dados.contagem.RUA, manual: dados.contagem.MANUAL, monte: dados.contagem.MONTE, umidade: dados.contagem.UMIDADE } : undefined}
        abas={[
          { id: 'ruas', desc: 'Fotos e vídeos das ruas' },
          { id: 'manual', desc: 'Dos lançamentos manuais' },
          { id: 'monte', desc: 'Das execuções do monte' },
          { id: 'umidade', desc: 'Das execuções da umidade' },
        ]}
      />

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-700 bg-slate-950/90 p-3 shadow-xl">
        <label className="min-w-[150px] flex-1 text-xs font-bold uppercase text-slate-400">Nº do processo
          <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="Buscar nº"
              className="block w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-8 pr-2 text-sm text-white placeholder:text-slate-500" />
          </span>
        </label>
        <label className="min-w-[150px] flex-1 text-xs font-bold uppercase text-slate-400">Caçamba
          <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={cacamba} onChange={e => setCacamba(e.target.value)} placeholder="Buscar caçamba"
              className="block w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-8 pr-2 text-sm text-white placeholder:text-slate-500" />
          </span>
        </label>
        <label className="text-xs font-bold uppercase text-slate-400">Mostrar
          <select value={midia} onChange={e => setMidia(e.target.value as '' | 'foto' | 'video')}
            className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white">
            <option value="">Fotos e vídeos</option>
            <option value="foto">Só fotos</option>
            <option value="video">Só vídeos</option>
          </select>
        </label>
        {temFiltro && (
          <button type="button" onClick={() => { setAba(null); setMidia(''); setNumero(''); setCacamba(''); }}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm font-bold text-slate-200 hover:bg-slate-700">
            <X className="h-4 w-4" /> Limpar filtros
          </button>
        )}
      </div>

      {erro && <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{erro}</p>}

      {carregando ? (
        <p className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-sm font-semibold text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
        </p>
      ) : filtrados.length === 0 ? (
        <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-sm font-semibold text-slate-300">
          {temFiltro ? 'Nenhuma foto ou vídeo com esse filtro.' : 'Nenhuma foto ou vídeo ainda. Eles aparecem aqui assim que forem tirados dentro de um processo.'}
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-300">
            {filtrados.length} item(ns){temFiltro && <> • ocupam {tamanho(somaFiltro)}</>}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visiveis.map(m => (
              <div key={m.id} className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/90 shadow-lg transition-colors hover:border-emerald-400/60">
                <button type="button" onClick={() => setVendo(m)} aria-label={`Ver ${m.midia === 'video' ? 'vídeo' : 'foto'}`}
                  className="group relative block h-48 w-full bg-black">
                  {m.midia === 'video' ? (
                    <>
                      <video src={`${arquivo(m.id)}#t=0.5`} preload="metadata" muted playsInline className="h-full w-full object-contain" />
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-110">
                          <Play className="h-7 w-7" />
                        </span>
                      </span>
                    </>
                  ) : (
                    <img src={arquivo(m.id)} loading="lazy" alt={`Foto ${m.categoria}`} className="h-full w-full object-cover transition-opacity group-hover:opacity-90" />
                  )}
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white">
                    {m.midia === 'video' ? <Film className="h-3.5 w-3.5" /> : <Images className="h-3.5 w-3.5" />}
                    {m.midia === 'video' ? 'Vídeo' : 'Foto'} • {tamanho(m.bytes)}
                  </span>
                </button>
                <div className="space-y-2 p-3">
                  {dadosProcesso(m)}
                  <p className="text-xs text-slate-400">
                    <b className="text-sky-300">{m.categoria}</b> • {dataHora(m.capturadaEm)}
                  </p>
                  {m.observacao && <p className="truncate text-xs text-slate-400" title={m.observacao}>{m.observacao}</p>}
                  {botaoExcluir(m)}
                </div>
              </div>
            ))}
          </div>
          {filtrados.length > limite && (
            <div className="flex justify-center">
              <button type="button" onClick={() => setLimite(l => l + POR_PAGINA)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-bold text-slate-100 hover:bg-slate-700">
                Mostrar mais ({filtrados.length - limite} restante(s))
              </button>
            </div>
          )}
        </>
      )}

      {vendo && (
        <div className="fixed inset-0 z-[90] flex flex-col bg-black/95" role="dialog" aria-modal="true" onClick={() => { setVendo(null); setConfirmaId(null); }}>
          <div className="flex items-start justify-between gap-3 p-3 sm:p-4" onClick={e => e.stopPropagation()}>
            <div className="min-w-0 space-y-1">
              {dadosProcesso(vendo)}
              <p className="text-xs text-slate-400">
                <b className="text-sky-300">{vendo.categoria}</b> • {dataHora(vendo.capturadaEm)} • {tamanho(vendo.bytes)}
                {vendo.observacao && <> • {vendo.observacao}</>}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {botaoExcluir(vendo, true)}
              <button type="button" onClick={() => { setVendo(null); setConfirmaId(null); }} aria-label="Fechar"
                className="rounded-lg bg-slate-800 p-2 text-white hover:bg-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-2 sm:p-4" onClick={e => e.stopPropagation()}>
            {vendo.midia === 'video' ? (
              <video key={vendo.id} src={arquivo(vendo.id)} controls autoPlay playsInline className="max-h-full max-w-full" />
            ) : (
              <img src={arquivo(vendo.id)} alt={`Foto ${vendo.categoria}`} className="max-h-full max-w-full object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
