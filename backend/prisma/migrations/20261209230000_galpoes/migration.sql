-- Galpões / áreas: lista única no banco (antes ficava salva em cada aparelho).
CREATE TABLE "Galpao" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoPor" TEXT NOT NULL DEFAULT 'SISTEMA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Galpao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Galpao_nome_key" ON "Galpao"("nome");

INSERT INTO "Galpao" ("id","nome","updatedAt") VALUES
  ('galpao_g1','G1',CURRENT_TIMESTAMP),
  ('galpao_g2','G2',CURRENT_TIMESTAMP),
  ('galpao_g3','G3',CURRENT_TIMESTAMP),
  ('galpao_g4','G4',CURRENT_TIMESTAMP);
