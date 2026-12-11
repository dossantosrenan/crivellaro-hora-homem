/**
 * equipeStart.ts — equipe montada numa rua que só tem Start (ainda sem processo).
 *
 * "Montar equipe" (aba Colaboradores) guarda os nomes no servidor. Quando o apontador abre o
 * processo nessa rua, cada pessoa entra contando desde o horário do Start (entrarEquipeDoStart).
 */
import { api } from '../../api/client';

const ROTA = '/operations/colaboradores-galpao/equipe-start';

export const lerEquipesStart = (startId?: string) =>
  api.get<Record<string, string[]>>(startId ? `${ROTA}?id=${encodeURIComponent(startId)}` : ROTA);

export const salvarEquipeStart = (startId: string, nomes: string[]) =>
  api.put<{ ok: true; nomes: string[] }>(`${ROTA}/${encodeURIComponent(startId)}`, { nomes });

/** Processo aberto na rua com Start: coloca a equipe montada antes (uma chamada por pessoa). */
export async function entrarEquipeDoStart(startId: string, adicionar: (nome: string) => void): Promise<number> {
  try {
    const nomes = (await lerEquipesStart(startId))[startId] ?? [];
    nomes.forEach(adicionar);
    return nomes.length;
  } catch {
    return 0; // sem conexão: a equipe continua guardada e pode ser lançada no Centro
  }
}
