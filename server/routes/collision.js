
import express from 'express';
import { asyncRoute } from '../services/http.js';
import { repoAccess } from '../services/repositoryAccess.js';
import { detectCollisions, setCollisionDismissed } from '../services/collisionService.js';

const router = express.Router();
const root = '/collisions/:owner/:repo';

router.get(root, repoAccess(), asyncRoute(async (req, res) => {
  res.json(await detectCollisions(req.repository));
}));

router.get(root + '/summary', repoAccess(), asyncRoute(async (req, res) => {
  const result = await detectCollisions(req.repository);
  const visible = result.collisions.filter(item => !item.isResolved);
  res.json({ ...result, hasCollisions: Boolean(visible.length), topCollisions: visible.slice(0, 3), topHotZones: [] });
}));

for (const [path, dismissed] of [['/resolve', true], ['/unresolve', false]]) {
  router.post(root + path, repoAccess('editor'), asyncRoute(async (req, res) => {
    res.json(await setCollisionDismissed(req.repository, req.body?.collisionId, dismissed));
  }));
}

export default router;
