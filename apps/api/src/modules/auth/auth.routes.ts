import express from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { createAuthController } from './auth.controller.js';
import { createAuthService } from './auth.service.js';

export function createAuthRouter(prisma: PrismaClient, jwtSecret: string) {
  const router = express.Router();
  const controller = createAuthController(createAuthService(prisma, jwtSecret));

  router.use(express.json({ limit: '16kb' }));
  router.post('/register', controller.register);
  router.post('/login', controller.login);

  return router;
}
