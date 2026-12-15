
import { createHash } from 'node:crypto';
import { getDb } from './db.js';
import { HttpError } from './http.js';
import { teamReport } from './prService.js';
import { audit, listRecords, saveRecord } from './repositoryStore.js';
import { broadcast } from './sseService.js';

export async function detectCollisions(repository) {
  const report = await teamReport(repository);
  const dismissals = new Map((await listRecords('collision-dismissal', 200)).map(item => [item.id, item.dismissed]));
  const collisions = new Map();
  const eligible = report.open.filter(pr => !pr.isDraft);
  const forecasts = eligible.filter(pr => pr.forecast);
  for (const pr of forecasts) {
    const risk = pr.forecast;
    const add = (file, other, conflict) => {
      const revisions = other ? [[pr.number, pr.headSha], [other.number, other.headSha]].sort((a, b) => a[0] - b[0]) : [[pr.number, pr.headSha]];
      const id = createHash('sha256').update(JSON.stringify([risk.baseSha, revisions, file, conflict])).digest('hex');
      collisions.set(id, {
        id, file, type: 'file_overlap', severity: conflict ? 'high' : 'medium',
        suggestion: conflict ? 'Resolve the conflict against the current base before merging.' : 'Coordinate these pull requests before merging either change.',
        authors: [...new Set([pr.author, other?.author].filter(Boolean))].map(login => ({ login })),
        pullRequests: revisions.map(([number]) => number),
        overlapDetails: { isGroundTruthConflict: conflict },
        isResolved: Boolean(dismissals.get(id)),
      });
    };
    for (const file of risk.conflictedFiles) add(file, null, true);
    for (const overlap of risk.overlaps) for (const file of overlap.files) add(file, overlap, false);
  }
  const items = [...collisions.values()].sort((a, b) => Number(a.isResolved) - Number(b.isResolved) || a.severity.localeCompare(b.severity));
  const coverage = !forecasts.length ? 'not_analyzed'
    : forecasts.length < eligible.length || forecasts.some(pr => pr.forecast.coverage === 'partial') ? 'partial' : 'current';
  return { collisions: items, hotZones: [], coverage, stats: { eligible: eligible.length, analyzed: forecasts.length, total: items.length } };
}

export async function setCollisionDismissed(repository, id, dismissed) {
  if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id) ||
      !(await detectCollisions(repository)).collisions.some(item => item.id === id)) {
    throw new HttpError(404, 'COLLISION_NOT_FOUND', 'This forecast is no longer current.');
  }
  const db = await getDb();
  await db.transaction(async tx => {
    await saveRecord('collision-dismissal', id, { id, dismissed }, tx);
    await audit(dismissed ? 'collision.dismissed' : 'collision.restored', repository.actor, { forecastId: id }, tx);
    await broadcast(null, null, 'team_updated', {}, tx);
  });
  return { success: true, collisionId: id };
}
