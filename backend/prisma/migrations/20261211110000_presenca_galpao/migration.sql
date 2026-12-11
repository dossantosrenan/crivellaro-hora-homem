-- Aba Colaboradores: presença do colaborador num galpão sem processo (transferência entre galpões).
CREATE TABLE "PresencaGalpao" (
    "id" TEXT NOT NULL,
    "colaborador" TEXT NOT NULL,
    "galpao" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "origem" TEXT NOT NULL DEFAULT '',
    "motivoFim" TEXT,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PresencaGalpao_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PresencaGalpao_inicio_idx" ON "PresencaGalpao"("inicio");
CREATE INDEX "PresencaGalpao_fim_idx" ON "PresencaGalpao"("fim");
CREATE INDEX "PresencaGalpao_colaborador_idx" ON "PresencaGalpao"("colaborador");
