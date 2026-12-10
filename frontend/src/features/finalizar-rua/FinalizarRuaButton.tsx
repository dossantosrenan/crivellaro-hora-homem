/**
 * <FinalizarRuaButton /> — botão + janela de fechamento de rua (componente isolado).
 *
 * Não grava nada sozinho no processo: ao confirmar, chama `onConfirm(pesoKg)`,
 * que o pai liga ao `finalizeProcesso` já existente em useProcessSessions
 * (que para todas as horas, marca o processo como FINALIZADO e sincroniza
 * com o banco central). Depois disso a rua volta a aparecer como "Livre".
 * Também registra o fechamento na aba "Ruas Finalizadas" (ruaFinalizacaoService).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Flag, Gauge, Scale, ShieldCheck, Timer, Users, X } from 'lucide-react';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { ruaFinalizacaoService } from '../../services/ruaFinalizacaoService';
import { calcularPreviaFechamento, formatarMinutos, normalizarGalpao } from './fechamentoRuaEngine';

interface FinalizarRuaButtonProps {
  processo: ProcessoCacamba | null;
  alocacoes: AlocacaoOperador[];
  galpao?: string;
  /** Liga ao finalizeProcesso(processo.id, pesoKg, fimIso) existente. fimIso só vem do Master. */
  onConfirm: (pesoKg: number, fimIso?: string) => void;
  /** Master escolhe a hora do fim (processo que o apontador esqueceu aberto). */
  master?: boolean;
  className?: string;
}

export const FinalizarRuaButton: React.FC<FinalizarRuaButtonProps> = ({
  processo,
  alocacoes,
  galpao,
  onConfirm,
  master = false,
  className = '',
}) => {
  const [aberto, setAberto] = useState(false);
  if (!processo) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg ${className}`}
        title="Parar todas as horas, encerrar o processo e liberar a rua"
      >
        <Flag className="w-4 h-4" />
        <span>Finalizar Rua</span>
      </button>
      {aberto && (
        <JanelaFinalizarRua
          processo={processo}
          alocacoes={alocacoes}
          galpao={galpao}
          onConfirm={onConfirm}
          master={master}
          onFechar={() => setAberto(false)}
        />
      )}
    </>
  );
};

const JanelaFinalizarRua: React.FC<{
  processo: ProcessoCacamba;
  alocacoes: AlocacaoOperador[];
  galpao?: string;
  onConfirm: (pesoKg: number, fimIso?: string) => void;
  master: boolean;
  onFechar: () => void;
}> = ({ processo, alocacoes, galpao, onConfirm, master, onFechar }) => {
  const [peso, setPeso] = useState(processo.peso_kg > 0 ? String(processo.peso_kg) : '');
  const [ciente, setCiente] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  // Master: hora do fim (vazio = agora). Vale para quem ainda está trabalhando e para o processo.
  const [fimMaster, setFimMaster] = useState('');
  const fimEscolhidoMs = master && fimMaster ? new Date(fimMaster).getTime() : NaN;
  const usaFimEscolhido = Number.isFinite(fimEscolhidoMs);
  const erroFim = !usaFimEscolhido ? null
    : fimEscolhidoMs > Date.now() + 60_000 ? 'A hora do fim não pode ser no futuro.'
    : fimEscolhidoMs <= new Date(processo.criado_em).getTime() ? 'A hora do fim precisa ser depois da abertura do processo.'
    : null;

  // Relógio da prévia (atualiza a cada 30 s enquanto a janela estiver aberta)
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 30000);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !enviando && onFechar();
    window.addEventListener('keydown', esc);
    return () => { window.clearInterval(t); window.removeEventListener('keydown', esc); };
  }, [enviando, onFechar]);

  const previa = useMemo(
    () => calcularPreviaFechamento(processo, alocacoes, Number(peso.replace(',', '.')), usaFimEscolhido ? fimEscolhidoMs : agora),
    [processo, alocacoes, peso, agora, usaFimEscolhido, fimEscolhidoMs]
  );

  const temAlertas = previa.alertas.length > 0;
  const podeConfirmar =
    previa.podeFinalizar && (!temAlertas || ciente) && confirmado && !enviando && !erroFim;

  const confirmar = () => {
    if (!podeConfirmar) return;
    setEnviando(true);
    setErro(null);
    try {
      // 1) Fecha o processo pelo fluxo que já existe (para as horas + sincroniza).
      onConfirm(previa.pesoKg, usaFimEscolhido ? new Date(fimEscolhidoMs).toISOString() : undefined);
      // 2) Registra o fechamento na aba "Ruas Finalizadas".
      ruaFinalizacaoService.finalizarELimparRua({
        processoId: processo.numero_processo,
        galpao: normalizarGalpao(galpao),
        ruaCodigo: processo.rua,
        cacamba: processo.cacamba,
        cliente: processo.cliente_id,
        material: processo.material,
        pesoTotalKg: previa.pesoKg,
        duracaoRelogioMin: previa.duracaoRelogioMin,
        totalHHMinutos: previa.totalMinutosHH,
        colaboradores: previa.colaboradores.map(c => ({
          id: `${processo.id}:${c.chave}`,
          nome: c.nome,
          funcao: c.funcao,
          minutosTrabalhados: c.minutosLiquidos,
          horasFormatadas: formatarMinutos(c.minutosLiquidos),
          producaoKg: c.producaoKg,
        })),
      });
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao finalizar a rua.');
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-emerald-500/30 bg-slate-950 text-white shadow-2xl"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-gradient-to-r from-emerald-950 to-slate-950 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black">
              <Flag className="h-5 w-5 text-emerald-400" /> Finalizar Rua {processo.rua}
            </h2>
            <p className="mt-0.5 text-xs text-emerald-300">
              Processo #{processo.numero_processo} • {processo.cliente_id} • Caçamba {processo.cacamba} •{' '}
              {processo.material} • {processo.molhado ? 'Molhado' : 'Seco'}
            </p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Indicadores */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Indicador icone={Users} rotulo="Colaboradores" valor={String(previa.colaboradores.length)} />
            <Indicador icone={Timer} rotulo="Total HH" valor={formatarMinutos(previa.totalMinutosHH)} />
            <Indicador icone={Gauge} rotulo="Tempo de rua" valor={formatarMinutos(previa.duracaoRelogioMin)} />
            <Indicador icone={Scale} rotulo="Kg por HH" valor={previa.kgPorHH.toLocaleString('pt-BR')} />
          </div>

          {/* Tabela por colaborador */}
          {previa.colaboradores.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left">Colaborador</th>
                    <th className="px-3 py-2 text-right">Horas líquidas</th>
                    <th className="px-3 py-2 text-right">Sessões</th>
                    <th className="px-3 py-2 text-right">Produção (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {previa.colaboradores.map(c => (
                    <tr key={c.chave} className="border-t border-slate-800/70">
                      <td className="px-3 py-2">
                        <div className="font-bold">{c.nome}</div>
                        <div className="text-xs text-slate-500">
                          {c.funcao}
                          {c.sessoesAbertas > 0 && <span className="ml-1 text-emerald-400">• trabalhando agora</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-300">{formatarMinutos(c.minutosLiquidos)}</td>
                      <td className="px-3 py-2 text-right text-slate-300">{c.sessoes}</td>
                      <td className="px-3 py-2 text-right">{c.producaoKg.toLocaleString('pt-BR')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Peso final */}
          <label className="block">
            <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">
              Peso final da caçamba (kg) *
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={peso}
              onChange={e => setPeso(e.target.value)}
              placeholder="Ex: 4500"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-emerald-400"
            />
          </label>

          {master && (
            <label className="block">
              <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">
                Hora do fim (só Master) — deixe vazio para agora
              </span>
              <input
                type="datetime-local"
                step={1}
                value={fimMaster}
                onChange={e => setFimMaster(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-emerald-400"
              />
              <span className="mt-1 block text-xs text-slate-500">Use quando o apontador esqueceu o processo aberto: a hora de quem ainda está trabalhando para nesse horário.</span>
              {erroFim && <span className="mt-1 block text-xs font-bold text-rose-300">{erroFim}</span>}
            </label>
          )}

          {previa.bloqueios.length > 0 && (
            <Aviso cor="vermelho" icone={Ban} titulo="Falta resolver antes de finalizar">
              {previa.bloqueios.map(b => <li key={b}>{b}</li>)}
            </Aviso>
          )}

          {temAlertas && (
            <Aviso cor="amarelo" icone={AlertTriangle} titulo="Atenção — confira antes de confirmar">
              {previa.alertas.map((a, i) => <li key={i}>{a.mensagem}</li>)}
              <label className="mt-2 flex items-center gap-2 font-bold">
                <input type="checkbox" checked={ciente} onChange={e => setCiente(e.target.checked)} />
                Conferi e quero finalizar mesmo assim
              </label>
            </Aviso>
          )}

          {previa.podeFinalizar && (
            <Aviso cor="verde" icone={ShieldCheck} titulo="Ao confirmar, o sistema vai:">
              <li>Parar a hora de todos que ainda estão trabalhando, {usaFimEscolhido ? <>em <b>{new Date(fimEscolhidoMs).toLocaleString('pt-BR')}</b></> : 'no mesmo instante'};</li>
              <li>Encerrar o processo #{processo.numero_processo} com o peso informado;</li>
              <li>Salvar o fechamento na aba <b>Ruas Finalizadas</b>;</li>
              <li>Deixar a rua <b>{processo.rua}</b> <b>Livre</b> para um novo processo.</li>
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={confirmado}
                  onChange={e => setConfirmado(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                Confirmo que a Rua {processo.rua} terminou e pode ser liberada
              </label>
            </Aviso>
          )}

          {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
        </div>

        {/* Rodapé */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 px-5 py-3">
          {!podeConfirmar && !enviando && (
            <span className="mr-auto text-xs font-semibold text-amber-300">
              {!previa.podeFinalizar
                ? 'Resolva os itens em vermelho para liberar.'
                : temAlertas && !ciente
                ? 'Marque "Conferi e quero finalizar mesmo assim".'
                : 'Marque a confirmação de que a rua terminou.'}
            </span>
          )}
          <button type="button" onClick={onFechar} className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!podeConfirmar}
            onClick={confirmar}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCircle2 className="h-4 w-4" /> Confirmar e liberar rua
          </button>
        </div>
      </div>
    </div>
  );
};

const Indicador: React.FC<{ icone: React.ElementType; rotulo: string; valor: string }> = ({ icone: Icone, rotulo, valor }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
      <Icone className="h-3.5 w-3.5" /> {rotulo}
    </div>
    <div className="mt-1 text-lg font-black">{valor}</div>
  </div>
);

const CORES = {
  vermelho: 'border-rose-500/40 bg-rose-500/10 text-rose-100',
  amarelo: 'border-amber-500/40 bg-amber-500/10 text-amber-100',
  verde: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100',
} as const;

const Aviso: React.FC<{ cor: keyof typeof CORES; icone: React.ElementType; titulo: string; children: React.ReactNode }> = ({
  cor,
  icone: Icone,
  titulo,
  children,
}) => (
  <div className={`rounded-xl border p-3 text-xs ${CORES[cor]}`}>
    <div className="mb-1 flex items-center gap-1.5 font-black">
      <Icone className="h-4 w-4" /> {titulo}
    </div>
    <ul className="ml-5 list-disc space-y-0.5">{children}</ul>
  </div>
);
