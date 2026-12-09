import type {MiddlewareHandler} from 'hono';
import type {AppEnv} from '../app-env.js';
import {ForbiddenError} from '../../domain/errors/domain.error.js';
import type {Actor} from '../../domain/entities/actor.entity.js';
export function requireRole(...roles:Actor['role'][]):MiddlewareHandler<AppEnv>{return async(c,next)=>{if(!roles.includes(c.get('actor').role))throw new ForbiddenError();await next();};}
