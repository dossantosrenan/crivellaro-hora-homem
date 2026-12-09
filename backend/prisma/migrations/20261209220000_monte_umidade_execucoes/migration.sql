-- Monte e Umidade: uma EXECUÇÃO (equipe + horários) passa a ter vários processos (caçambas).
CREATE TABLE "ExecucaoMonteUmidade" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'MONTE',
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "almocoMin" INTEGER NOT NULL DEFAULT 0,
    "operadores" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "galpao" TEXT,
    "observacao" TEXT,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "atualizadoPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExecucaoMonteUmidade_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExecucaoMonteUmidade_tipo_inicio_idx" ON "ExecucaoMonteUmidade"("tipo", "inicio");

ALTER TABLE "MonteUmidade" ADD COLUMN "condicao" TEXT NOT NULL DEFAULT 'SECO';
ALTER TABLE "MonteUmidade" ADD COLUMN "execucaoId" TEXT;
ALTER TABLE "MonteUmidade" ADD COLUMN "ordem" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "MonteUmidade_execucaoId_idx" ON "MonteUmidade"("execucaoId");
ALTER TABLE "MonteUmidade" ADD CONSTRAINT "MonteUmidade_execucaoId_fkey"
  FOREIGN KEY ("execucaoId") REFERENCES "ExecucaoMonteUmidade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Registros que já existiam: cada um vira uma execução com 1 processo (nada se perde).
INSERT INTO "ExecucaoMonteUmidade" ("id","tipo","inicio","fim","almocoMin","operadores","galpao","observacao","criadoPor","atualizadoPor","createdAt","updatedAt")
SELECT 'exec_' || "id", "tipo", "inicio", "fim", "almocoMin", "operadores", "galpao", "observacao", "criadoPor", "atualizadoPor", "createdAt", "updatedAt"
FROM "MonteUmidade";
UPDATE "MonteUmidade" SET "execucaoId" = 'exec_' || "id", "condicao" = CASE WHEN "molhado" THEN 'MOLHADO' ELSE 'SECO' END;

-- Materiais novos cadastrados pelo pessoal.
CREATE TABLE "MaterialCadastro" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MaterialCadastro_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MaterialCadastro_nome_key" ON "MaterialCadastro"("nome");
