import express from 'express';
import { z } from 'zod';
import { repoAccess } from '../services/repositoryAccess.js';
import { asyncRoute, HttpError } from '../services/http.js';
import { boardColumns, createTask, changeTask, getBoardWarnings, loadBoard } from '../services/boardService.js';

const router = express.Router();
router.use('/:owner/:repo', repoAccess('member'));

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const fields = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  deadline: dateOnly,
  labels: z.array(z.string().trim().min(1).max(48)).max(20),
  linkedPR: z.number().int().positive().nullable(),
});
const version = z.number().int().positive().optional();

function input(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, 'INVALID_TASK', 'Review the task fields and try again.');
  return result.data;
}

function verifyFuture(deadline) {
  if (deadline && deadline < new Date().toISOString().slice(0, 10)) {
    throw new HttpError(400, 'PAST_DEADLINE', 'Choose today or a later deadline.');
  }
}

router.get('/:owner/:repo', asyncRoute(async (_req, res) => {
  const board = await loadBoard();
  res.json({ board, warnings: getBoardWarnings(board) });
}));
router.get('/:owner/:repo/warnings', asyncRoute(async (_req, res) => {
  res.json({ warnings: getBoardWarnings(await loadBoard()) });
}));
router.get('/:owner/:repo/flags', asyncRoute(async (_req, res) => {
  res.json({ flags: (await loadBoard()).flags });
}));
router.get('/:owner/:repo/flags/:username', asyncRoute(async (req, res) => {
  const board = await loadBoard();
  res.json({ flags: board.flags.filter(flag => flag.assignee === req.params.username) });
}));
router.post('/:owner/:repo/tasks', asyncRoute(async (req, res) => {
  const values = input(fields.extend({
    description: fields.shape.description.default(''),
    labels: fields.shape.labels.default([]),
    linkedPR: fields.shape.linkedPR.default(null),
  }), req.body);
  verifyFuture(values.deadline);
  res.status(201).json({ task: await createTask(values, req.repository) });
}));
router.patch('/:owner/:repo/tasks/:id', asyncRoute(async (req, res) => {
  const { version: expected, ...values } = input(fields.partial().extend({ version }), req.body);
  verifyFuture(values.deadline);
  res.json({ task: await changeTask(req.params.id, values, req.repository, { version: expected }) });
}));
router.patch('/:owner/:repo/tasks/:id/move', asyncRoute(async (req, res) => {
  const { version: expected, column } = input(z.object({ version, column: z.enum(boardColumns) }), req.body);
  res.json({ task: await changeTask(req.params.id, { column }, req.repository, { version: expected, move: true }) });
}));
router.delete('/:owner/:repo/tasks/:id', asyncRoute(async (req, res) => {
  const { version: expected } = input(z.object({ version }), req.body || {});
  await changeTask(req.params.id, {}, req.repository, { version: expected, remove: true });
  res.json({ success: true });
}));

export default router;
