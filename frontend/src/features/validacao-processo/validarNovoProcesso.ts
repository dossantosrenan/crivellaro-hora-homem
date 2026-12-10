/**
 * validarNovoProcesso.ts — regras do formulário "Iniciar Processo (Caçamba)".
 * Todos os campos são obrigatórios; nada é preenchido "por padrão" escondido.
 * Puro e testável: node --test src/features/validacao-processo/
 */
export interface CamposNovoProcesso {
  numeroProcesso: string;
  cacamba: string;
  pesoKg: string;
  condicao: '' | 'SECO' | 'MOLHADO';
  cliente: string;
  material: string;
  galpao: string;
}

export type ErrosProcesso = Partial<Record<keyof CamposNovoProcesso, string>>;

interface ProcessoAtivo { numero_processo: string; cacamba: string; rua: string }

const norm = (v: string) => v.trim().toUpperCase();

export function validarNovoProcesso(
  c: CamposNovoProcesso,
  ativos: ProcessoAtivo[] = [],
  clientesValidos: readonly string[] = [],
  /** Todos os processos conhecidos (inclusive finalizados): o nº não pode repetir nunca. */
  todos: (ProcessoAtivo & { status?: string })[] = []
): ErrosProcesso {
  const e: ErrosProcesso = {};

  if (!c.numeroProcesso.trim()) e.numeroProcesso = 'Informe o Nº do processo.';
  else {
    const dup = ativos.find(p => norm(p.numero_processo) === norm(c.numeroProcesso));
    const fin = todos.find(p => norm(p.numero_processo) === norm(c.numeroProcesso));
    if (dup) e.numeroProcesso = `Processo já aberto na rua ${dup.rua}.`;
    else if (fin) e.numeroProcesso = `O processo #${fin.numero_processo} já existe (rua ${fin.rua}${fin.status === 'FINALIZADO' ? ', finalizado' : ''}). Não pode repetir o nº.`;
  }

  if (!c.cacamba.trim()) e.cacamba = 'Informe o número da caçamba.';
  else {
    const dup = ativos.find(p => norm(p.cacamba) === norm(c.cacamba));
    if (dup) e.cacamba = `Caçamba já está em uso na rua ${dup.rua}.`;
  }

  const peso = Number(c.pesoKg.replace(',', '.'));
  if (!c.pesoKg.trim()) e.pesoKg = 'Informe o peso (kg).';
  else if (!Number.isFinite(peso) || peso <= 0) e.pesoKg = 'O peso precisa ser maior que zero.';

  if (!c.condicao) e.condicao = 'Escolha Seco ou Molhado.';

  if (!c.cliente.trim()) e.cliente = 'Selecione o cliente.';
  else if (c.cliente.trim().length < 3) e.cliente = 'Digite o nome do cliente (mínimo 3 letras).';
  else if (clientesValidos.length > 0 && !clientesValidos.includes(c.cliente)) e.cliente = 'Cliente não está na lista oficial.';

  if (!c.material.trim()) e.material = 'Escolha o material.';
  if (!c.galpao.trim()) e.galpao = 'Escolha o galpão.';

  return e;
}

export const temErros = (e: ErrosProcesso) => Object.keys(e).length > 0;
