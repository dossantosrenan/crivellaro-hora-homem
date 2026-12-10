/**
 * <PaginaEmExecucao /> — aba "Em Execução" (pedido do Renan, dez/2026): os mesmos 4 tópicos
 * (Rua, Manual, Monte, Umidade) com SÓ o que está rodando agora. Clicar abre o Centro de
 * Operação daquele item, com os mesmos botões de sempre (regras do Master iguais).
 * Só o tópico escolhido carrega.
 */
import React from 'react';
import { Activity } from 'lucide-react';
import { DynamicProcessManager } from '../../components/processo/DynamicProcessManager';
import { LancamentoManual } from '../lancamento-manual/LancamentoManual';
import { MonteUmidade } from '../monte-umidade/MonteUmidade';
import { AbasProcessos } from '../processo-abas/AbasProcessos';
import { useIdsManuais } from './useIdsManuais';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';

interface Props { galpao: string; perfil: string; usuario: string }

const Carregando: React.FC = () => (
  <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-sm font-semibold text-slate-300">Carregando...</p>
);

export const PaginaEmExecucao: React.FC<Props> = ({ galpao, perfil, usuario }) => {
  const manual = useIdsManuais();
  // Se não deu para ler quais são do Manual, mostra tudo na Rua (nada some).
  const idsProntos = manual.ids !== null || manual.erro !== null;

  return (
    <div className="space-y-4">
      <CabecalhoPagina
        icone={Activity}
        titulo="Em Execução"
        descricao="Tudo o que está rodando agora, separado por processo. Toque num item para abrir o Centro de Operação."
      />
      <AbasProcessos
        chave="@crivellaro:aba_em_execucao_v1"
        rotulo="Processos em execução"
        abas={[
          { id: 'ruas', desc: 'Ruas com processo aberto' },
          { id: 'manual', desc: 'Posições e processos do Manual' },
          { id: 'monte', desc: 'Equipes do monte trabalhando' },
          { id: 'umidade', desc: 'Equipes da umidade trabalhando' },
        ]}
        conteudo={{
          ruas: (
            <section className="rounded-2xl border border-emerald-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
              {idsProntos
                ? <DynamicProcessManager galpao={galpao} perfil={perfil} modo="execucao" filtro={{ excluirIds: manual.ids, titulo: 'Ruas em execução' }} />
                : <Carregando />}
            </section>
          ),
          manual: (
            <div className="space-y-4">
              <LancamentoManual galpaoPadrao={galpao} modo="execucao" />
              <section className="rounded-2xl border border-amber-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
                {manual.ids
                  ? <DynamicProcessManager galpao={galpao} perfil={perfil} modo="execucao" filtro={{ somenteIds: manual.ids, titulo: 'Processos do Manual lançados e ainda abertos' }} />
                  : manual.erro ? <p className="text-sm text-rose-300">{manual.erro}</p> : <Carregando />}
              </section>
            </div>
          ),
          monte: <MonteUmidade tipo="MONTE" modo="execucao" usuario={usuario} perfil={perfil} galpaoPadrao={galpao} />,
          umidade: <MonteUmidade tipo="UMIDADE" modo="execucao" usuario={usuario} perfil={perfil} galpaoPadrao={galpao} />,
        }}
      />
    </div>
  );
};
