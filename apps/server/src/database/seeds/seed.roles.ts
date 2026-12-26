/**
 * Roles-only seed: upserts every role and its permissions, touching nothing else.
 * Use it to roll out a permission change without re-running the plan / age-range / admin seeds.
 *
 *   pnpm seed:roles --env dev
 *   pnpm seed:roles --env prod
 */
import mongoose from 'mongoose';
import { configDotenv } from 'dotenv';
import path from 'node:path';

import { getCliEnvFlag, getMongoUri } from '../../config/mongo.config';
import { Role, RoleSchema } from '../../role/entities/role.entity';
import { RoleSeeder } from '../../role/seeds/role.seeder';
import { ROLE_SEED_DEFINITIONS } from '../../role/seeds/roles.config';
import { extractDatabaseName, redactUri } from './prod-preflight';

// eslint-disable-next-line unicorn/prefer-module -- CommonJS build; __dirname locates apps/server/.env
configDotenv({ path: path.resolve(__dirname, '../../../.env') });

const targetEnv = getCliEnvFlag();
if (!targetEnv) {
  console.error('Pass --env dev or --env prod.'); // eslint-disable-line no-console
  process.exit(1); // eslint-disable-line unicorn/no-process-exit, n/no-process-exit
}

async function main() {
  const uri = getMongoUri(process.env, targetEnv);
  console.log(`Roles seed [${targetEnv}] -> ${extractDatabaseName(uri)} (${redactUri(uri)})`); // eslint-disable-line no-console
  await mongoose.connect(uri);
  const roleModel = mongoose.model<Role>(Role.name, RoleSchema);
  await new RoleSeeder(roleModel).seed();
  const roles = await roleModel.find({}, { name: 1, permissions: 1 }).lean();
  for (const r of roles) console.log(`  ${r.name}: ${r.permissions?.length ?? 0} permissions`); // eslint-disable-line no-console
  await mongoose.disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error)); // eslint-disable-line no-console
  process.exit(1); // eslint-disable-line unicorn/no-process-exit, n/no-process-exit
});
