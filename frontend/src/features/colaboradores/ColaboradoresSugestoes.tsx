/**
 * Sugestões de colaboradores cadastrados para os campos "Nome do operador".
 *
 * Uso: <input list={LISTA_COLABORADORES_ID} ... /> + <ColaboradoresSugestoes /> uma vez na tela.
 * O campo continua livre: quem não estiver no cadastro pode ser digitado normalmente.
 * A lista é lida uma única vez (GET /api/colaboradores) e compartilhada entre as telas.
 */
import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';

export const LISTA_COLABORADORES_ID = 'colaboradores-cadastrados';

export interface ColaboradorCadastro {
  id: string;
  matricula: string;
  nome: string;
  cargo: string;
  turno: string;
}

let cache: Promise<ColaboradorCadastro[]> | null = null;

/** Lista de colaboradores ativos (cache por sessão; em erro devolve lista vazia e tenta de novo depois). */
export function carregarColaboradores(): Promise<ColaboradorCadastro[]> {
  if (!cache) {
    cache = api.get<ColaboradorCadastro[]>('/colaboradores').catch(() => {
      cache = null;
      return [];
    });
  }
  return cache;
}

export function useColaboradoresCadastrados(): ColaboradorCadastro[] {
  const [lista, setLista] = useState<ColaboradorCadastro[]>([]);
  useEffect(() => {
    let vivo = true;
    carregarColaboradores().then(l => vivo && setLista(l));
    return () => { vivo = false; };
  }, []);
  return lista;
}

export const ColaboradoresSugestoes: React.FC = () => {
  const lista = useColaboradoresCadastrados();
  return (
    <datalist id={LISTA_COLABORADORES_ID}>
      {lista.map(c => (
        <option key={c.id} value={c.nome}>{c.cargo}</option>
      ))}
    </datalist>
  );
};
