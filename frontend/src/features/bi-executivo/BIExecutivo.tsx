/**
 * <BIExecutivo /> — a aba BI Executivo abre com 4 botões (Ruas em execução, Manual, Monte, Umidade).
 * Cada botão abre o painel SÓ daquele processo, com filtros e gráficos próprios.
 * Só o painel escolhido é montado (e lê o banco): a tela fica leve.
 *
 * - Ruas em execução: o BI das ruas de antes, sem mudança (processos + 24 ruas).
 * - Manual: o mesmo BI, só com os processos lançados à mão.
 * - Monte / Umidade: o resumo que ficava no fim da aba Monte & Umidade, com filtros e gráficos.
 */
import React, { useState } from 'react';
import { BotoesAbas, type AbaDef } from '../processo-abas/AbasProcessos';
import { useIdsManuais } from '../em-execucao/useIdsManuais';
import { QuadroProcessosColaboradores } from '../processos-colaboradores/QuadroProcessosColaboradores';
import { PainelOperacaoAoVivo } from '../operacao-ao-vivo/PainelOperacaoAoVivo';
import { BIMonteUmidade } from './BIMonteUmidade';

type ProcessoBI = 'ruas' | 'manual' | 'monte' | 'umidade';

// Mesmos botões (e cores) das abas do Iniciar Processo, Em Execução e Ruas Finalizadas.
const BOTOES: AbaDef[] = [
  { id: 'ruas', desc: 'Processos e as 24 ruas' },
  { id: 'manual', desc: 'Processos lançados à mão' },
  { id: 'monte', desc: 'Execuções e pesagem do monte' },
  { id: 'umidade', desc: 'Execuções e pesagem da umidade' },
];

export const BIExecutivo: React.FC<{ isMaster: boolean }> = ({ isMaster }) => {
  const [escolha, setEscolha] = useState<ProcessoBI | null>(null);
  const manual = useIdsManuais(escolha === 'manual');

  return (
    <div className="space-y-4">
      <BotoesAbas abas={BOTOES} valor={escolha} rotulo="Processo do BI Executivo"
        onEscolher={id => setEscolha(escolha === id ? null : (id as ProcessoBI))} />

      {!escolha && (
        <p className="rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-6 text-center text-sm font-semibold text-slate-300">
          Escolha acima o processo que quer ver. Cada um tem os seus próprios filtros e gráficos.
        </p>
      )}

      {escolha === 'ruas' && (
        <>
          {/* O BI das ruas, igual era antes. */}
          <QuadroProcessosColaboradores isMaster={isMaster} />
          <PainelOperacaoAoVivo />
        </>
      )}
      {escolha === 'manual' && (
        manual.erro ? <p className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{manual.erro}</p>
          : !manual.ids ? <p className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 text-xs text-slate-400">Carregando lançamentos manuais...</p>
          : <QuadroProcessosColaboradores isMaster={isMaster} somenteIds={manual.ids} titulo="Processos lançados à mão (Manual)" />
      )}
      {escolha === 'monte' && <BIMonteUmidade key="monte" tipo="MONTE" />}
      {escolha === 'umidade' && <BIMonteUmidade key="umidade" tipo="UMIDADE" />}
    </div>
  );
};
