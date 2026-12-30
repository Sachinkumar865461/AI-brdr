import { type Router } from 'express';
import { Router as createRouter } from 'express';
import type { HealthService } from './health.service.js';

export function createHealthRouter(service: HealthService): Router {
  const router = createRouter();

  router.get('/health', (_req, res) => {
    res.status(200).json(service.getHealth());
  });

  router.get('/health/ready', (_req, res) => {
    const readiness = service.getReadiness();
    res.status(readiness.status === 'ready' ? 200 : 503).json(readiness);
  });

  return router;
}
