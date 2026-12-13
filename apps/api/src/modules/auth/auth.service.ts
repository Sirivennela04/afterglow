import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { ApiError } from '../../http/api-error.js';
import type { Login, Registration } from './auth.schemas.js';

const bcryptRounds = 12;
const publicUserFields = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

export function createAuthService(prisma: PrismaClient, jwtSecret: string) {
  // Keep the bcrypt work comparable for known and unknown email addresses.
  const fallbackHash = bcrypt.hashSync(
    randomBytes(32).toString('hex'),
    bcryptRounds,
  );

  return {
    async register({ name, email, password }: Registration) {
      const passwordHash = await bcrypt.hash(password, bcryptRounds);

      try {
        return await prisma.user.create({
          data: { name, email, passwordHash },
          select: publicUserFields,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ApiError(
            409,
            'EMAIL_TAKEN',
            'An account with that email already exists.',
          );
        }
        throw error;
      }
    },

    async login({ email, password }: Login) {
      const record = await prisma.user.findUnique({
        where: { email },
        select: { ...publicUserFields, passwordHash: true },
      });
      const passwordMatches = await bcrypt.compare(
        password,
        record?.passwordHash ?? fallbackHash,
      );

      if (!record || !passwordMatches) {
        throw new ApiError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid email or password.',
        );
      }

      const { passwordHash: _passwordHash, ...user } = record;
      const token = jwt.sign({ role: user.role }, jwtSecret, {
        algorithm: 'HS256',
        subject: user.id,
        expiresIn: 900,
      });

      return { user, token };
    },
  };
}
