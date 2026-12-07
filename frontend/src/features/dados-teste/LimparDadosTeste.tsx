/**
 * <LimparDadosTeste /> — painel do Master para apagar os testes.
 * Apaga no banco central (rota /api/dados-teste) e a cópia deste navegador.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Loader2, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { limparTestesLocais, PREFIXO_TESTE } from './dadosTeste';

interface ResumoServidor {
  processos: number;
  sessoes: number;
  evidencias: number;
  lista: { id: string; numeroProcesso: string; rua: string }[];
}

export const LimparDadosTeste: React.FC = () => {
  const [servidor, setServidor] = useState<ResumoServidor | null>(null);
  const [local, setLocal] = useState(() => limparTestesLocais(localStorage, false));
  const [confirmacao, setConfirmacao] = useState('');
  const [estado, setEstado] = useState<'ocioso' | 'carregando' | 'apagando' | 'feito'>('carregando');
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setEstado('carregando');
    setErro(null);
    try {
      setServidor(await api.get<ResumoServidor>('/dados-teste'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível consultar o banco.');
    }
    setLocal(limparTestesLocais(localStorage, false));
    setEstado('ocioso');
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const total = (servidor?.processos ?? 0) + local.processos + local.ruasFinalizadas;

  const apagar = async () => {
    if (confirmacao.trim().toUpperCase() !== 'APAGAR') return;
    setEstado('apagando');
    setErro(null);
    try {
      await api.del('/dados-teste');
      limparTestesLocais(localStorage, true);
      setEstado('feito');
      // Recarrega para todas as telas lerem os dados limpos.
      window.setTimeout(() => window.location.reload(), 1500);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao apagar.');
      setEstado('ocioso');
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-violet-500/30 bg-slate-950/80 p-5 text-white">
      <h3 className="flex items-center gap-2 text-sm font-black">
        <FlaskConical className="h-5 w-5 text-violet-400" /> Dados de teste
      </h3>
      <p className="mt-1 text-xs text-slate-300">
        Para testar sem sujar o banco, crie processos com o <b>Nº Processo começando com "{PREFIXO_TESTE}"</b>
        {' '}(ex.: <span className="font-mono">TESTE-01</span>). Depois apague todos aqui, de uma vez. Dados reais nunca são tocados.
      </p>

      {estado === 'carregando' ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Consultando...</p>
      ) : estado === 'feito' ? (
        <p className="mt-3 text-xs font-bold text-emerald-300">Dados de teste apagados. Recarregando a tela...</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <Caixa rotulo="Processos no banco" valor={servidor?.processos ?? '—'} />
            <Caixa rotulo="Sessões no banco" valor={servidor?.sessoes ?? '—'} />
            <Caixa rotulo="Fotos no banco" valor={servidor?.evidencias ?? '—'} />
            <Caixa rotulo="Cópias neste aparelho" valor={local.processos + local.ruasFinalizadas} />
          </div>

          {servidor && servidor.lista.length > 0 && (
            <p className="mt-2 text-[11px] text-slate-400">
              {servidor.lista.map(p => `${p.numeroProcesso} (rua ${p.rua})`).join(' • ')}
            </p>
          )}

          {total > 0 ? (
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <label className="text-xs">
                Digite <b>APAGAR</b> para confirmar
                <input
                  value={confirmacao}
                  onChange={e => setConfirmacao(e.target.value)}
                  className="mt-1 block w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-sm outline-none focus:border-violet-400"
                />
              </label>
              <button
                type="button"
                disabled={confirmacao.trim().toUpperCase() !== 'APAGAR' || estado === 'apagando'}
                onClick={apagar}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-black hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {estado === 'apagando' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Apagar todos os testes
              </button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-emerald-300">Nenhum dado de teste encontrado.</p>
          )}
          <p className="mt-3 text-[11px] text-slate-500">
            Se você testou em outro computador ou tablet, abra esta tela nele também e clique em apagar,
            para limpar a cópia guardada naquele aparelho.
          </p>
        </>
      )}
      {erro && <p className="mt-2 text-xs text-rose-300">{erro}</p>}
    </section>
  );
};

const Caixa: React.FC<{ rotulo: string; valor: number | string }> = ({ rotulo, valor }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
    <div className="text-[10px] uppercase tracking-wide text-slate-400">{rotulo}</div>
    <div className="text-base font-black">{valor}</div>
  </div>
);
