// Aides partagées par les routes de la famille.
import * as L from '../../services/learners.js';

export const learner = (req) => L.learnerFor(req.user, req.params.id);
export const send = (req, res, learnerUuid, extra = {}) => res.json({ ...L.detail(L.learnerFor(req.user, learnerUuid)), ...extra });
