import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { resolve } from 'node:path';

const sourcePath = resolve(process.env.LEGACY_SQLITE_PATH ?? 'prisma/dev.db');
const source = new DatabaseSync(sourcePath, { readOnly: true });
const prisma = new PrismaClient();
const availableTables = new Set(
  source.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name)
);

function readRows(table, dateFields = []) {
  if (!availableTables.has(table)) return [];
  return source.prepare(`SELECT * FROM "${table}"`).all().map(row => {
    const converted = { ...row };
    for (const field of dateFields) {
      if (converted[field] !== null && converted[field] !== undefined) {
        converted[field] = new Date(converted[field]);
      }
    }
    return converted;
  });
}

const imports = [
  ['Rua', 'rua', ['createdAt', 'updatedAt']],
  ['Maquina', 'maquina', ['createdAt', 'updatedAt']],
  ['Colaborador', 'colaborador', ['createdAt', 'updatedAt']],
  ['Atividade', 'atividade', ['createdAt', 'updatedAt']],
  ['Apontamento', 'apontamento', ['inicio', 'fim', 'createdAt', 'updatedAt']],
  ['PausaApontamento', 'pausaApontamento', ['inicio', 'fim', 'createdAt']],
  ['AuditLog', 'auditLog', ['createdAt']],
];

try {
  await prisma.$connect();
  const summary = {};
  await prisma.$transaction(async transaction => {
    for (const [table, modelName, dateFields] of imports) {
      const rows = readRows(table, dateFields);
      if (rows.length === 0) {
        summary[table] = 0;
        continue;
      }
      const result = await transaction[modelName].createMany({ data: rows, skipDuplicates: true });
      summary[table] = result.count;
    }
  });
  console.log(JSON.stringify({ source: sourcePath, imported: summary }, null, 2));
} finally {
  source.close();
  await prisma.$disconnect();
}
