// Gestion des clés d'IA : les mêmes routes pour un parent (sa famille) et pour l'administration (l'instance).
import { Router } from 'express';
import { rateLimit } from '../lib/auth.js';
import { PROVIDERS } from '../llm/index.js';
import { listEngines, publicEngine, addEngine, updateEngine, removeEngine, setDefault, testEngine, availableModels } from '../services/engines.js';

export function engineRoutes(ownerOf) {
  const router = Router();
  router.get('/', (req, res) => res.json({ engines: listEngines(ownerOf(req)).map(publicEngine), providers: PROVIDERS }));
  router.post('/', async (req, res) => res.status(201).json(await addEngine(ownerOf(req), req.body)));
  router.post('/models', async (req, res) => {
    rateLimit(`engine-models:${req.user.id}`, 60);
    res.json({ models: await availableModels(ownerOf(req), req.body) });
  });
  router.patch('/:id', async (req, res) => res.json(await updateEngine(ownerOf(req), req.params.id, req.body)));
  router.post('/:id/default', (req, res) => {
    setDefault(ownerOf(req), req.params.id);
    res.json({ ok: true });
  });
  router.post('/:id/test', async (req, res) => {
    rateLimit(`engine-test:${req.user.id}`, 30);
    res.json(await testEngine(ownerOf(req), req.params.id));
  });
  router.delete('/:id', (req, res) => {
    removeEngine(ownerOf(req), req.params.id);
    res.json({ ok: true });
  });
  return router;
}
