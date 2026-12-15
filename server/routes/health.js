
import express from 'express';
import { asyncRoute } from '../services/http.js';
import { repoAccess } from '../services/repositoryAccess.js';
import { readSnapshot } from '../services/repositoryStore.js';
import { detectCollisions } from '../services/collisionService.js';

const router = express.Router();

function grade(score) {
  if (score === null) return { grade: 'N/A', color: 'slate', score };
  if (score >= 90) return { grade: 'A', color: 'green', score };
  if (score >= 75) return { grade: 'B', color: 'blue', score };
  if (score >= 50) return { grade: 'C', color: 'yellow', score };
  return { grade: 'D', color: 'red', score };
}

const percent = (count, total) => total ? Math.round(count / total * 100) : null;

router.get('/health/:owner/:repo', repoAccess(), asyncRoute(async (req, res) => {
  const [snapshot, risk] = await Promise.all([readSnapshot(), detectCollisions(req.repository)]);
  const coverage = Object.values(snapshot?.repoData?.coverage || {});
  const current = coverage.filter(value => value === 'current').length;
  const forecastCoverage = percent(risk.stats.analyzed, risk.stats.eligible);
  const syncCoverage = percent(current, coverage.length);
  const confirmed = risk.collisions.filter(item => item.overlapDetails.isGroundTruthConflict && !item.isResolved).length;
  const suggestions = [
    ...(coverage.length && current < coverage.length ? ['Refresh GitHub data to restore any unavailable sections.'] : []),
    ...(confirmed ? ['Review confirmed merge conflicts in Collision Radar.'] : []),
  ];
  res.json({
    overall: {
      ...grade(syncCoverage),
      summary: snapshot ? 'Score measures GitHub data coverage for this snapshot.' : 'Sync GitHub to establish a baseline.',
      topSuggestions: suggestions,
    },
    categories: [
      { category: 'GitHub snapshot coverage', ...grade(syncCoverage), metrics: { 'Current sections': current, 'Sections queried': coverage.length } },
      { category: 'Pull request forecast coverage', ...grade(forecastCoverage), metrics: { 'Analyzed pull requests': risk.stats.analyzed, 'Eligible pull requests observed': risk.stats.eligible, 'Confirmed conflict paths': confirmed } },
    ],
    lastChecked: new Date().toISOString(),
  });
}));

export default router;
