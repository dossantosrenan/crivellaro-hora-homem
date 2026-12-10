/**
 * permissoes.ts — o que cada perfil vê no app.
 *
 *  - Master:     tudo (inclui Gestão de Acessos e correções).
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
  Supervisor: 'Líder: Iniciar Processo, Em Execução e Ruas Finalizadas (correções vão para o Master aprovar).',
  Operador: 'Iniciar Processo, Em Execução e Ruas Finalizadas (correções vão para o Master aprovar).',
};

export const ehPerfilCampo = (perfil: string) => PERFIS_CAMPO.includes(perfil);

export function podeVerAba(perfil: string, aba: PortalTab): boolean {
  if (ehPerfilCampo(perfil)) return aba === 'processo' || aba === 'em_execucao' || aba === 'ruas_finalizadas';
  if (aba === 'acessos' || aba === 'finalizar_processos') return perfil === 'Master';
  return true;
}

/** Aba que abre ao entrar. */
export const abaInicial = (perfil: string): PortalTab => (ehPerfilCampo(perfil) ? 'processo' : 'inicio');
