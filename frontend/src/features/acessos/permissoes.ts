/**
 * permissoes.ts — o que cada perfil vê no app.
 *
 *  - Master:     tudo (inclui Gestão de Acessos e correções). Os processos ficam em 4 abas por assunto
 *                (Rua, Manual, Monte, Umidade), cada uma com Livres / Em execução / Finalizados.
 *  - Gerente:    visualização total, menos Gestão de Acessos.
 *  - Auditoria:  igual ao Gerente.
 *  - Supervisor (líder) e Operador: "Iniciar Processo", "Em Execução" e "Ruas Finalizadas" (ver e pedir correção,
 *    ex.: nº do processo digitado errado — a correção só vale depois que o Master aprova). Pensado para celular.
 *
 * O servidor também bloqueia o resto para Supervisor/Operador (middleware/perfilOperacional.ts).
 */
import type { PortalTab } from '../../components/portal/OperationalShell';

export const PERFIS_CAMPO = ['Operador', 'Supervisor'];

export const DESCRICAO_PERFIL: Record<string, string> = {
  Master: 'Acesso completo, inclusive usuários e correções.',
  Gerente: 'Vê todas as telas (BI, ruas finalizadas, cadastros…). Não mexe em usuários.',
  Auditoria: 'Vê todas as telas. Não mexe em usuários.',
  Supervisor: 'Líder: Rua, Manual, Monte, Umidade, Colaboradores, Cadastros e Fotos (correções vão para o Master aprovar).',
  Operador: 'Rua, Manual, Monte, Umidade, Colaboradores, Cadastros e Fotos (correções vão para o Master aprovar).',
};

export const ehPerfilCampo = (perfil: string) => PERFIS_CAMPO.includes(perfil);

export function podeVerAba(perfil: string, aba: PortalTab): boolean {
  // Fotos e Vídeos: todos os perfis (qualquer um pode ver e excluir — decisão do Renan).
  if (aba === 'fotos_videos') return true;
  // Colaboradores (pessoas por galpão e transferência entre galpões): todos os perfis — o apontador transfere.
  if (aba === 'colaboradores') return true;
  // Apontadores (Operador/Líder), pedido do Renan 11/12/2026: as mesmas abas por assunto do Master
  // (Rua, Manual, Monte, Umidade — cada uma com Livres / Em execução / Finalizados), Colaboradores e
  // Cadastros (só os cadastros rápidos). Correção de dado já lançado continua virando pedido ao Master.
  if (ehPerfilCampo(perfil)) {
    return aba === 'rua' || aba === 'manual' || aba === 'monte' || aba === 'umidade' || aba === 'cadastros';
  }
  // Gestão & Vínculos, Apontamento Pátio e Máquinas e Equipamentos saíram do menu (pedido do Renan, dez/2026): o app é de
  // produtividade por processo. Os dados continuam no banco; colaboradores ficam em Cadastros Mestres.
  // Finalizar Processos também saiu: o Master encerra o processo esquecido no próprio Centro de Operação
  // (Em execução de Rua/Manual/Monte/Umidade), escolhendo a hora do fim.
  if (aba === 'gestao' || aba === 'patio' || aba === 'maquinas' || aba === 'finalizar_processos') return false;
  if (aba === 'acessos') return perfil === 'Master';
  // Master: as 4 abas por assunto (Rua, Manual, Monte, Umidade — cada uma com Livres, Em execução
  // e Finalizados) no lugar de Iniciar Processo, Em Execução e Ruas Finalizadas (mesmo conteúdo, sem repetir).
  const POR_ASSUNTO: PortalTab[] = ['rua', 'manual', 'monte', 'umidade'];
  const POR_ETAPA: PortalTab[] = ['processo', 'em_execucao', 'ruas_finalizadas'];
  if (POR_ASSUNTO.includes(aba)) return perfil === 'Master';
  if (POR_ETAPA.includes(aba)) return perfil !== 'Master';
  return true;
}

/** Aba que abre ao entrar. */
export const abaInicial = (perfil: string): PortalTab => (ehPerfilCampo(perfil) ? 'rua' : 'inicio');
