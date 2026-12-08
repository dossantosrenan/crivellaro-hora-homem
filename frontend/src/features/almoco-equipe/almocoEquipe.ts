/**
 * almocoEquipe.ts — lançar o almoço da equipe inteira depois (quando esqueceram
 * de parar a hora no almoço).
 *
 * Usa o campo que já existe em cada sessão: desconto_almoco_min (todos os
 * relatórios já descontam esse valor). Para cada pessoa, desconta só o tempo em
 * que ela estava trabalhando dentro do horário do almoço:
 *  - quem já estava parado no almoço não leva desconto;
 *  - sessão que já tem almoço lançado não é alterada (a não ser que peça para substituir).
 * Puro e testável.
 */
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';

export type SituacaoAlmoco = 'LANCAR' | 'JA_PARADO' | 'JA_TEM_ALMOCO';

export interface PessoaAlmoco {
  chave: string;
  nome: string;
  minutos: number;                 // minutos que serão descontados
  situacao: SituacaoAlmoco;
  almocoAtualMin: number;          // almoço já lançado nas sessões do horário
  ajustes: { alocacaoId: string; descontoMin: number }[];
}

const MIN = 60_000;
const t = (iso: string) => new Date(iso).getTime();

export function calcularAlmocoEquipe(
  alocacoes: AlocacaoOperador[],
  janela: { inicio: string; fim: string },
  opcoes: { agoraMs?: number; substituir?: boolean } = {}
): { erro: string | null; pessoas: PessoaAlmoco[] } {
  const agora = opcoes.agoraMs ?? Date.now();
  const ini = t(janela.inicio);
  const fim = t(janela.fim);
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) {
    return { erro: 'O fim do almoço precisa ser depois do início.', pessoas: [] };
  }
  if (fim - ini > 3 * 60 * MIN) return { erro: 'Almoço de mais de 3 horas — confira os horários.', pessoas: [] };
  if (fim > agora) {
    return { erro: 'Esse almoço ainda não terminou. Para a equipe que está saindo agora, use "Pausar Operação".', pessoas: [] };
  }

  const grupos = new Map<string, AlocacaoOperador[]>();
  for (const a of alocacoes) {
    const k = a.operador_nome.trim().toLowerCase();
    grupos.set(k, [...(grupos.get(k) ?? []), a]);
  }

  const pessoas: PessoaAlmoco[] = [...grupos.entries()].map(([chave, sessoes]) => {
    const nome = sessoes[0].operador_nome.trim();
    const ajustes: PessoaAlmoco['ajustes'] = [];
    let minutos = 0;
    let almocoAtualMin = 0;
    for (const s of sessoes) {
      const sIni = t(s.data_hora_inicio);
      const sFim = s.data_hora_fim ? t(s.data_hora_fim) : agora;
      const sobreposicao = Math.round((Math.min(sFim, fim) - Math.max(sIni, ini)) / MIN);
      if (sobreposicao <= 0) continue;
      almocoAtualMin += s.desconto_almoco_min || 0;
      if ((s.desconto_almoco_min || 0) > 0 && !opcoes.substituir) continue;
      ajustes.push({ alocacaoId: s.id, descontoMin: sobreposicao });
      minutos += sobreposicao;
    }
    const situacao: SituacaoAlmoco =
      ajustes.length > 0 ? 'LANCAR' : almocoAtualMin > 0 ? 'JA_TEM_ALMOCO' : 'JA_PARADO';
    return { chave, nome, minutos, situacao, almocoAtualMin, ajustes };
  });

  return { erro: null, pessoas: pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) };
}
