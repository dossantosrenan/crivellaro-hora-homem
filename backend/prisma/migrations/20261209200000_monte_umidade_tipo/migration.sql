-- Monte e Umidade viram processos separados (cada um com a sua aba).
-- Os registros que já existem ficam como MONTE; o Master pode mudar o tipo na edição.
ALTER TABLE "MonteUmidade" ADD COLUMN "tipo" TEXT NOT NULL DEFAULT 'MONTE';
CREATE INDEX "MonteUmidade_tipo_inicio_idx" ON "MonteUmidade"("tipo", "inicio");
