import crypto from 'node:crypto';
import { hash, verify, type Algorithm } from '@node-rs/argon2';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env';

// ----------------------------------------------------------------------------- Passwords (Argon2id)

const argonOptions = {
  // Algorithm.Argon2id (const enum; inlined because of isolatedModules)
  algorithm: 2 as Algorithm,
  memoryCost: config.ARGON2_MEMORY_KIB,
  timeCost: config.ARGON2_ITERATIONS,
  parallelism: config.ARGON2_PARALLELISM,
};

export const hashPassword = (password: string): Promise<string> => hash(password, argonOptions);

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** A real hash of a random value; verified against when an email is unknown so that response
 *  timing does not reveal whether an account exists. */
let dummyHash: Promise<string> | undefined;
export const getDummyPasswordHash = (): Promise<string> =>
  (dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex')));

// ----------------------------------------------------------------------------- Opaque tokens

/** 256-bit URL-safe random token (refresh tokens, email verification, password reset, invites). */
export const generateToken = (): string => crypto.randomBytes(32).toString('base64url');

/** Tokens are stored only as SHA-256 hashes; a database leak does not leak usable tokens. */
export const sha256 = (value: string | Buffer): string => crypto.createHash('sha256').update(value).digest('hex');

/** Refresh tokens are additionally peppered with JWT_REFRESH_SECRET (HMAC-SHA256). */
export const hashRefreshToken = (value: string): string =>
  crypto.createHmac('sha256', config.JWT_REFRESH_SECRET).update(value).digest('hex');

export const safeEqual =(a: string, b: string): boolean => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

// ----------------------------------------------------------------------------- Access tokens (JWT)

const ISSUER = 'lexflow-api';
const AUDIENCE = 'lexflow-web';

export interface AccessTokenClaims {
  sub: string;
  fam: string;
}

export function signAccessToken(claims: AccessTokenClaims): { token: string; expiresAt: Date } {
  const token = jwt.sign({ fam: claims.fam }, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: claims.sub,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: config.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  const decoded = jwt.decode(token) as { exp: number };
  return { token, expiresAt: new Date(decoded.exp * 1000) };
}

export function verifyAccessToken(token: string): AccessTokenClaims | null {
  try {
    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.fam !== 'string') {
      return null;
    }
    return { sub: payload.sub, fam: payload.fam };
  } catch {
    return null;
  }
}
