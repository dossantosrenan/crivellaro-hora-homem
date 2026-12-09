-- Monte & Umidade: registro de processos e pesagem para auditoria (tabela nova, não mexe nas existentes).
CREATE TABLE "MonteUmidade" (
    "id" TEXT NOT NULL,
    "cliente" TEXT NOT NULL,
    "numeroProcesso" TEXT NOT NULL,
    "cacamba" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "pesoKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rua" TEXT NOT NULL DEFAULT '',
    "molhado" BOOLEAN NOT NULL DEFAULT false,
    "operador1" TEXT,
    "operador2" TEXT,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "almocoMin" INTEGER NOT NULL DEFAULT 0,
    "galpao" TEXT,
    "observacao" TEXT,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "atualizadoPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonteUmidade_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MonteUmidade_inicio_idx" ON "MonteUmidade"("inicio");
CREATE INDEX "MonteUmidade_cliente_idx" ON "MonteUmidade"("cliente");
CREATE INDEX "MonteUmidade_numeroProcesso_idx" ON "MonteUmidade"("numeroProcesso");
