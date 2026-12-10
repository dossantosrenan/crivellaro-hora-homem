-- Pedidos de correção dos perfis de campo, aguardando aprovação do Master.
CREATE TABLE "SolicitacaoCorrecao" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "alvoId" TEXT NOT NULL,
    "resumo" TEXT NOT NULL,
    "antes" TEXT NOT NULL DEFAULT 'null',
    "depois" TEXT NOT NULL DEFAULT 'null',
    "motivo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "solicitadoPor" TEXT NOT NULL,
    "solicitadoPerfil" TEXT NOT NULL,
    "decididoPor" TEXT,
    "decididoEm" TIMESTAMP(3),
    "observacao" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SolicitacaoCorrecao_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SolicitacaoCorrecao_status_createdAt_idx" ON "SolicitacaoCorrecao"("status", "createdAt");
CREATE INDEX "SolicitacaoCorrecao_solicitadoPor_createdAt_idx" ON "SolicitacaoCorrecao"("solicitadoPor", "createdAt");
