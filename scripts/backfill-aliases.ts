import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import { PgDatabase } from '../src/server/repository/database.js';
import { normalizeName } from '../src/server/domain/entities/name-normalizer.js';

const connectionString=process.env.DATABASE_URL;
if(!connectionString) throw new Error('DATABASE_URL が設定されていません');
const database=new PgDatabase(connectionString);
const result = await database.pool.query<{id:string;clinic_name:string;clinic_name_kana:string|null;transfer_name:string|null}>(
  'select id,clinic_name,clinic_name_kana,transfer_name from customers where is_active',
);
for (const customer of result.rows) {
  const aliases:Array<[string|null,'ja'|'kana'|'transfer']> = [
    [customer.clinic_name,'ja'],[customer.clinic_name_kana,'kana'],[customer.transfer_name,'transfer'],
  ];
  for (const [alias,kind] of aliases) {
    if (!alias?.trim()) continue;
    await database.pool.query(`insert into customer_name_aliases
      (id,customer_id,alias,alias_normalized,alias_kind,is_active)
      values ($1,$2,$3,$4,$5,true) on conflict do nothing`,
      [randomUUID(),customer.id,alias.trim(),normalizeName(alias),kind]);
  }
}
console.log(`${result.rowCount ?? 0} customers processed`);
await database.close();
