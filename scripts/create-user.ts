import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { PgDatabase } from '../src/server/repository/database.js';

const args = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  if (key?.startsWith('--')) args.set(key.slice(2), process.argv[index + 1] ?? '');
}
const login = args.get('login');
const name = args.get('name');
const role = args.get('role');
if (!login || !name || !role || !['admin', 'office', 'sales'].includes(role)) {
  throw new Error('--login, --name, --role(admin|office|sales) は必須です');
}
const readline = createInterface({ input, output });
const password = await readline.question('Password: ');
readline.close();
if (password.length < 8) throw new Error('パスワードは8文字以上にしてください');
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64);
const encoded = `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL が設定されていません');
const database = new PgDatabase(connectionString);
await database.pool.query(
  'insert into app_users(login_id,display_name,password_hash,role) values($1,$2,$3,$4)',
  [login, name, encoded, role],
);
await database.close();
console.log(`created ${login}`);
