-- Monte & Umidade: vários operadores por registro (antes eram 2 colunas fixas).
ALTER TABLE "MonteUmidade" ADD COLUMN "operadores" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
UPDATE "MonteUmidade"
SET "operadores" = ARRAY_REMOVE(ARRAY[NULLIF(TRIM("operador1"), ''), NULLIF(TRIM("operador2"), '')], NULL);

-- Clientes novos cadastrados pelo pessoal (a lista oficial continua no app).
CREATE TABLE "ClienteCadastro" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClienteCadastro_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClienteCadastro_nome_key" ON "ClienteCadastro"("nome");

-- Colaboradora nova pedida pelo Renan (só entra se ainda não existir).
INSERT INTO "Colaborador" ("id","matricula","nome","cargo","turno","ativo","updatedAt")
SELECT 'colab_maria_lajama','COL-MARIA-LAJAMA','Maria Lajama','','',true,CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "Colaborador" WHERE LOWER("nome") = LOWER('Maria Lajama'));
