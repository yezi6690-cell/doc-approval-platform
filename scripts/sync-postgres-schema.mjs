import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const SOURCE_SCHEMA = path.join(ROOT_DIR, 'prisma', 'schema.prisma');
const TARGET_SCHEMA = path.join(ROOT_DIR, 'prisma', 'schema.postgres.prisma');

async function main() {
  const source = await fs.readFile(SOURCE_SCHEMA, 'utf8');

  const sqliteProviderRegex =
    /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")sqlite("[\s\S]*?\})/;

  if (!sqliteProviderRegex.test(source)) {
    throw new Error(
      'Unable to locate `provider = "sqlite"` inside datasource db block in prisma/schema.prisma'
    );
  }

  const converted = source.replace(sqliteProviderRegex, '$1postgresql$2');
  const headerComment =
    '// GENERATED FILE FROM prisma/schema.prisma — DO NOT EDIT MANUALLY.\n' +
    '// Sync command: npm run db:sync-pg\n\n';

  const finalContent = `${headerComment}${converted.replace(/\r\n/g, '\n')}`;
  await fs.writeFile(TARGET_SCHEMA, finalContent, 'utf8');

  console.log(
    `Synced PostgreSQL schema -> ${path.relative(ROOT_DIR, TARGET_SCHEMA)}`
  );
}

main().catch((err) => {
  console.error('Failed to sync PostgreSQL schema:', err);
  process.exit(1);
});
