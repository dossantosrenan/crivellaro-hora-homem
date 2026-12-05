-- CreateTable
CREATE TABLE "Rua" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "setor" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Rua_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Maquina" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Maquina_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Colaborador" (
    "id" TEXT NOT NULL,
    "matricula" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "turno" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Colaborador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Atividade" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "unidadeMedida" TEXT NOT NULL,
    "metaPorHH" DOUBLE PRECISION NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Atividade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Apontamento" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "ruaId" TEXT NOT NULL,
    "maquinaId" TEXT,
    "atividadeId" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "almocoDeduzidoMin" INTEGER NOT NULL DEFAULT 0,
    "quantidade" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'EM_ANDAMENTO',
    "observacao" TEXT,
    "hhBruto" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "hhRateado" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Apontamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PausaApontamento" (
    "id" TEXT NOT NULL,
    "apontamentoId" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "motivo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PausaApontamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidadeId" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "autor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsuarioSistema" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "usuario" TEXT NOT NULL,
    "senhaHash" TEXT NOT NULL,
    "perfil" TEXT NOT NULL DEFAULT 'Operador',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ultimoAcesso" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UsuarioSistema_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessoOperacional" (
    "id" TEXT NOT NULL,
    "numeroProcesso" TEXT NOT NULL,
    "cliente" TEXT NOT NULL,
    "cacamba" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "pesoKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rua" TEXT NOT NULL,
    "molhado" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'EM_ANDAMENTO',
    "criadoEm" TIMESTAMP(3) NOT NULL,
    "finalizadoEm" TIMESTAMP(3),
    "tempoExecucaoMs" BIGINT NOT NULL DEFAULT 0,
    "execucaoIniciadaEm" TIMESTAMP(3),
    "pausadoEm" TIMESTAMP(3),
    "atualizadoPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProcessoOperacional_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessaoOperador" (
    "id" TEXT NOT NULL,
    "processoId" TEXT NOT NULL,
    "colaboradorNome" TEXT NOT NULL,
    "funcao" TEXT NOT NULL DEFAULT 'Operador',
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3),
    "descontoAlmocoMin" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "motivoParada" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SessaoOperador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenciaOperacional" (
    "id" TEXT NOT NULL,
    "processoId" TEXT,
    "rua" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "observacao" TEXT NOT NULL DEFAULT '',
    "imagem" BYTEA NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "localizacao" TEXT NOT NULL,
    "capturadaEm" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvidenciaOperacional_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Rua_codigo_key" ON "Rua"("codigo");
CREATE UNIQUE INDEX "Maquina_codigo_key" ON "Maquina"("codigo");
CREATE UNIQUE INDEX "Colaborador_matricula_key" ON "Colaborador"("matricula");
CREATE UNIQUE INDEX "Atividade_codigo_key" ON "Atividade"("codigo");
CREATE INDEX "Apontamento_colaboradorId_inicio_fim_idx" ON "Apontamento"("colaboradorId", "inicio", "fim");
CREATE INDEX "Apontamento_ruaId_inicio_idx" ON "Apontamento"("ruaId", "inicio");
CREATE INDEX "Apontamento_status_idx" ON "Apontamento"("status");
CREATE INDEX "AuditLog_entidade_entidadeId_idx" ON "AuditLog"("entidade", "entidadeId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE UNIQUE INDEX "UsuarioSistema_usuario_key" ON "UsuarioSistema"("usuario");
CREATE INDEX "UsuarioSistema_ativo_perfil_idx" ON "UsuarioSistema"("ativo", "perfil");
CREATE INDEX "ProcessoOperacional_rua_status_idx" ON "ProcessoOperacional"("rua", "status");
CREATE INDEX "ProcessoOperacional_numeroProcesso_idx" ON "ProcessoOperacional"("numeroProcesso");
CREATE INDEX "ProcessoOperacional_criadoEm_finalizadoEm_idx" ON "ProcessoOperacional"("criadoEm", "finalizadoEm");
CREATE INDEX "SessaoOperador_processoId_colaboradorNome_inicio_idx" ON "SessaoOperador"("processoId", "colaboradorNome", "inicio");
CREATE INDEX "SessaoOperador_status_inicio_fim_idx" ON "SessaoOperador"("status", "inicio", "fim");
CREATE INDEX "EvidenciaOperacional_processoId_capturadaEm_idx" ON "EvidenciaOperacional"("processoId", "capturadaEm");
CREATE INDEX "EvidenciaOperacional_rua_capturadaEm_idx" ON "EvidenciaOperacional"("rua", "capturadaEm");

-- AddForeignKey
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "Colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_ruaId_fkey" FOREIGN KEY ("ruaId") REFERENCES "Rua"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_maquinaId_fkey" FOREIGN KEY ("maquinaId") REFERENCES "Maquina"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Apontamento" ADD CONSTRAINT "Apontamento_atividadeId_fkey" FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PausaApontamento" ADD CONSTRAINT "PausaApontamento_apontamentoId_fkey" FOREIGN KEY ("apontamentoId") REFERENCES "Apontamento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessaoOperador" ADD CONSTRAINT "SessaoOperador_processoId_fkey" FOREIGN KEY ("processoId") REFERENCES "ProcessoOperacional"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvidenciaOperacional" ADD CONSTRAINT "EvidenciaOperacional_processoId_fkey" FOREIGN KEY ("processoId") REFERENCES "ProcessoOperacional"("id") ON DELETE SET NULL ON UPDATE CASCADE;