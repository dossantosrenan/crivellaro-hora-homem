/**
 * asyncErrors.ts — impede que um erro em rota assíncrona derrube o servidor.
 *
 * No Express 4, se uma rota `async` lança erro (ex.: falha no banco), o erro
 * NÃO chega ao tratador global: vira "unhandled rejection" e o Node encerra o
 * processo → o Render responde 502 até reiniciar. Este módulo envolve todas as
 * rotas já registradas para que o erro vá para o tratador global (HTTP 400/500
 * com mensagem), sem precisar mexer em cada controller.
 */
import type { Express, NextFunction, Request, Response } from 'express';

type Handler = (req: Request, res: Response, next: NextFunction) => unknown;
/* eslint-disable @typescript-eslint/no-explicit-any -- estrutura interna do Express 4, sem tipos públicos */
type Camada = { handle?: any; route?: { stack: Camada[] } };

function envolver(fn: any): Handler {
  if (typeof fn !== 'function' || fn.__seguro || fn.length > 3) return fn; // já envolvido ou tratador de erro (4 args)
  const seguro: any = (req: Request, res: Response, next: NextFunction) => {
    try {
      const r = fn(req, res, next);
      if (r && typeof r.catch === 'function') r.catch(next);
    } catch (erro) {
      next(erro);
    }
  };
  seguro.__seguro = true;
  return seguro;
}

function percorrer(stack: Camada[] | undefined) {
  for (const camada of stack ?? []) {
    if (camada.route) {
      for (const c of camada.route.stack) if (c.handle) c.handle = envolver(c.handle);
    } else if (camada.handle && Array.isArray(camada.handle.stack)) {
      percorrer(camada.handle.stack); // sub-router
    }
  }
}

/** Chame depois de registrar todas as rotas. */
export function protegerRotasAsync(app: Express) {
  percorrer((app as unknown as { _router?: { stack: Camada[] } })._router?.stack);
}

/** Última linha de defesa: registra o erro em vez de derrubar o processo. */
export function registrarErrosGlobais() {
  process.on('unhandledRejection', erro => console.error('❌ Promessa rejeitada sem tratamento:', erro));
}
