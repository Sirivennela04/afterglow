import jwt from 'jsonwebtoken';
import type { Role } from '../../generated/prisma/enums.js';

const algorithm = 'HS256';
const accessTokenLifetimeSeconds = 15 * 60;

export type AuthenticatedUser = { userId: string; role: Role };

export function issueAccessToken(identity: AuthenticatedUser, secret: string) {
  return jwt.sign({ role: identity.role }, secret, {
    algorithm,
    subject: identity.userId,
    expiresIn: accessTokenLifetimeSeconds,
  });
}

export function verifyAccessToken(
  token: string,
  secret: string,
): AuthenticatedUser | null {
  try {
    const claims = jwt.verify(token, secret, { algorithms: [algorithm] });
    if (
      typeof claims === 'string' ||
      typeof claims.sub !== 'string' ||
      claims.sub.length === 0 ||
      typeof claims.exp !== 'number' ||
      (claims.role !== 'USER' && claims.role !== 'ADMIN')
    ) {
      return null;
    }

    return { userId: claims.sub, role: claims.role };
  } catch {
    return null;
  }
}
