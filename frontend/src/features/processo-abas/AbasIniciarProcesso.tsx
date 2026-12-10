/**
 * <AbasIniciarProcesso /> — tela "Iniciar Processo": SÓ para lançar (Rua, Manual, Monte, Umidade
 * e Cadastros). O que já foi lançado fica em "Em Execução" (rodando) e em "Ruas Finalizadas"
 * (terminado), cada um com os mesmos 4 tópicos (pedido do Renan, dez/2026).
 *
 * As abas escondidas continuam montadas: nada do que foi digitado se perde ao trocar de aba.
 */
import React from 'react';
import { AbasProcessos, type IdAba } from './AbasProcessos';

export type AbaProcesso = IdAba;

export const AbasIniciarProcesso: React.FC<{ conteudo: Record<AbaProcesso, React.ReactNode> }> = ({ conteudo }) => (
  <AbasProcessos
    chave="@crivellaro:aba_iniciar_processo_v1"
    rotulo="Iniciar processo"
    manterMontadas
    conteudo={conteudo}
    abas={[
      { id: 'ruas', desc: 'Start e abrir processo na rua' },
      { id: 'manual', desc: 'Lançamento manual (posições 1 a 5)' },
      { id: 'monte', desc: 'Lançar execução do monte' },
      { id: 'umidade', desc: 'Lançar execução da umidade' },
      { id: 'cadastros', desc: 'Clientes, colaboradores e materiais novos' },
    ]}
  />
);
