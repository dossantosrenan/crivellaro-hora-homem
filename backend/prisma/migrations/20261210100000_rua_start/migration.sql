-- Start em lote das ruas: horário de início da rua antes do processo ser cadastrado.
CREATE TABLE "RuaStart" (
    "id" TEXT NOT NULL,
    "rua" TEXT NOT NULL,
    "galpao" TEXT,
    "iniciadoEm" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABERTO',
    "processoId" TEXT,
    "iniciadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RuaStart_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RuaStart_status_rua_idx" ON "RuaStart"("status", "rua");
CREATE INDEX "RuaStart_processoId_idx" ON "RuaStart"("processoId");
