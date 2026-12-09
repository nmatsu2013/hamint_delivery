import { Hono } from 'hono';
import { createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { SignJWT } from 'jose';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import type { AppEnv } from './app-env.js';
import { parseJson } from './validation.js';
import { UnauthorizedError } from '../domain/errors/domain.error.js';
import { createPgConfig } from '../config/pg.js';

const LoginSchema = z.object({
  userId: z.string().min(1),
  password: z.string().min(1),
});

export const SIMPLE_USER_UUID = '55555555-5555-4555-8555-555555555555';

export function authSecret(password: string): Uint8Array {
  return createHash('sha256').update(password).digest();
}

function matches(actual: string, expected: string): boolean {
  const actualHash = createHash('sha256').update(actual).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

function matchesPassword(password:string,encoded:string):boolean{const [algorithm,saltHex,hashHex]=encoded.split('$');if(algorithm!=='scrypt'||!saltHex||!hashHex)return false;const expected=Buffer.from(hashHex,'hex');const actual=scryptSync(password,Buffer.from(saltHex,'hex'),expected.length);return expected.length===actual.length&&timingSafeEqual(expected,actual);}

export function createAuthRoutes(): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/me', (c) => {
    const actor = c.get('actor');
    return c.json({
      id: actor.id,
      userId: actor.userId,
      name: actor.name ?? actor.userId,
      role: actor.role,
    });
  });

  return routes;
}

/** 固定ユーザーID・パスワードを検証する簡易ログイン。 */
export function createLoginRoute(env: Env): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const pool=new Pool({...createPgConfig(env.DATABASE_URL),max:1,allowExitOnIdle:true,connectionTimeoutMillis:env.NODE_ENV==='test'?100:5000});

  routes.post('/login', async (c) => {
    const body = await parseJson(c, LoginSchema);
    let user:{id:string;login_id:string;display_name:string;password_hash:string;role:'admin'|'office'|'sales'}|undefined;
    let userCount=0;
    try{const count=await pool.query<{count:string}>('select count(*) count from app_users where is_active');userCount=Number(count.rows[0]?.count??0);if(userCount>0){const result=await pool.query<any>('select * from app_users where login_id=$1 and is_active',[body.userId]);user=result.rows[0];}}catch(error){if(env.NODE_ENV!=='test')throw error;}
    const fallback=userCount===0&&matches(body.userId,env.LOGIN_USER_ID)&&matches(body.password,env.LOGIN_PASSWORD);
    if ((!user||!matchesPassword(body.password,user.password_hash))&&!fallback) {
      throw new UnauthorizedError('ユーザーIDまたはパスワードが正しくありません');
    }
    const actor={id:user?.id??SIMPLE_USER_UUID,userId:user?.login_id??env.LOGIN_USER_ID,name:user?.display_name??env.LOGIN_USER_ID,role:user?.role??'admin' as const};
    const token = await new SignJWT({ userId: actor.userId, name:actor.name, role:actor.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor.id)
      .setIssuer('hamint-delivery')
      .setAudience('hamint-app')
      .setIssuedAt()
      .setExpirationTime('12h')
      .sign(authSecret(env.LOGIN_PASSWORD));

    return c.json({
      token,
      actor,
    });
  });

  return routes;
}
