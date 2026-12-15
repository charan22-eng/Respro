import { randomUUID } from 'node:crypto';
import { getDb } from './db.js';
import { storedKey } from './repositoryIdentity.js';
import { audit } from './repositoryStore.js';
import { broadcast } from './sseService.js';
import { HttpError } from './http.js';

export const boardColumns = ['todo', 'in_progress', 'in_review', 'done'];

export function deadlineStatus(task, now = new Date()) {
  const today = Date.parse(now.toISOString().slice(0, 10) + 'T00:00:00Z');
  const target = Date.parse(task.deadline + 'T00:00:00Z');
  const daysRemaining = Number.isFinite(target) ? (target - today) / 86400000 : null;
  const status = task.column === 'done' || daysRemaining === null || daysRemaining > 2
    ? 'on_track' : daysRemaining < 0 ? 'overdue' : 'approaching';
  return { daysRemaining, deadlineStatus: status, flagged: status === 'overdue' };
}

function hydrate(row) {
  if (!row) return null;
  const task = { ...JSON.parse(row.data), version: row.version };
  return { ...task, ...deadlineStatus(task) };
}

function flagsFromTasks(tasks) {
  return tasks.filter(task => task.flagged).map(task => ({
    taskId: task.id, assignee: task.assignee, taskTitle: task.title, deadline: task.deadline,
    daysOverdue: Math.abs(task.daysRemaining), flaggedAt: new Date().toISOString(),
  }));
}

async function recordFlags(tasks, db) {
  for (const flag of flagsFromTasks(tasks)) {
    await db.run(
      'INSERT INTO task_flags (repository_id, task_id, data) VALUES (?, ?, ?) ON CONFLICT (repository_id, task_id) DO NOTHING',
      storedKey(), flag.taskId, JSON.stringify(flag),
    );
  }
}

export async function loadBoard() {
  const db = await getDb();
  const rows = await db.all('SELECT * FROM tasks WHERE repository_id = ? ORDER BY updated_at DESC, id LIMIT 1500', storedKey());
  const tasks = rows.map(hydrate);
  const pastFlags = await db.all('SELECT data FROM task_flags WHERE repository_id = ? LIMIT 1500', storedKey());
  const flags = new Map(pastFlags.map(row => {
    const flag = JSON.parse(row.data);
    return [flag.taskId, flag];
  }));
  for (const flag of flagsFromTasks(tasks)) {
    const prior = flags.get(flag.taskId);
    flags.set(flag.taskId, { ...flag, flaggedAt: prior?.flaggedAt || flag.flaggedAt });
  }
  return {
    tasks, flags: [...flags.values()], columns: boardColumns,
    lastUpdated: rows.length ? new Date(Number(rows[0].updated_at)).toISOString() : null,
    limited: rows.length === 1500,
  };
}

export function getBoardWarnings(board) {
  return board.tasks.filter(task => task.deadlineStatus !== 'on_track').map(task => ({
    taskId: task.id, title: task.title, assignee: task.assignee, deadline: task.deadline,
    deadlineStatus: task.deadlineStatus, daysRemaining: task.daysRemaining,
  })).sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export async function createTask(values, actor) {
  const now = new Date();
  const task = {
    ...values, id: randomUUID(), column: 'todo', assignee: actor.login, createdBy: actor.login, creatorId: actor.actor,
    createdAt: now.toISOString(), updatedAt: now.toISOString(), version: 1,
  };
  const db = await getDb();
  await db.transaction(async tx => {
    const { version, ...data } = task;
    await tx.run('INSERT INTO tasks (repository_id, id, version, data, updated_at) VALUES (?, ?, ?, ?, ?)',
      storedKey(), task.id, version, JSON.stringify(data), now.getTime());
    await audit('task.created', actor.actor, { taskId: task.id }, tx);
    await broadcast(null, null, 'board_updated', { taskId: task.id }, tx);
  });
  return { ...task, ...deadlineStatus(task) };
}

async function findTask(id, db) {
  const row = await db.get('SELECT * FROM tasks WHERE repository_id = ? AND id = ?', storedKey(), id);
  const task = hydrate(row);
  if (!task) throw new HttpError(404, 'TASK_NOT_FOUND', 'This task no longer exists.');
  return task;
}

function guardEditor(task, actor) {
  if (task.creatorId !== actor.actor && actor.role !== 'admin') {
    throw new HttpError(403, 'TASK_EDIT_DENIED', 'Only the task creator or repository administrator can edit this task.');
  }
}

function conflict() {
  return new HttpError(409, 'TASK_VERSION_CONFLICT', 'This task changed. Reload the board and try again.');
}

export async function changeTask(id, values, actor, { version, move = false, remove = false } = {}) {
  const db = await getDb();
  return db.transaction(async tx => {
    const old = await findTask(id, tx);
    if (!move || remove) guardEditor(old, actor);
    if (version !== undefined && version !== old.version) throw conflict();
    await recordFlags([old], tx);
    if (remove) {
      const result = await tx.run('DELETE FROM tasks WHERE repository_id = ? AND id = ? AND version = ?', storedKey(), id, old.version);
      if (!result.changes) throw conflict();
      await audit('task.deleted', actor.actor, { taskId: id }, tx);
      await broadcast(null, null, 'board_updated', { taskId: id }, tx);
      return null;
    }
    const { version: currentVersion, daysRemaining, deadlineStatus: status, flagged, ...task } = old;
    Object.assign(task, values, { updatedAt: new Date().toISOString() });
    const result = await tx.run('UPDATE tasks SET data=?, version=version+1, updated_at=? WHERE repository_id=? AND id=? AND version=?',
      JSON.stringify(task), Date.now(), storedKey(), id, currentVersion);
    if (!result.changes) throw conflict();
    await audit(move ? 'task.moved' : 'task.updated', actor.actor, { taskId: id, ...(move ? { column: task.column } : {}) }, tx);
    await broadcast(null, null, 'board_updated', { taskId: id }, tx);
    return { ...task, version: currentVersion + 1, ...deadlineStatus(task) };
  });
}

export async function advanceLinkedTasks(number, column, sourceUpdatedAt) {
  const sourceTime = Date.parse(sourceUpdatedAt);
  if (!Number.isFinite(sourceTime)) return;
  const db = await getDb();
  return db.transaction(async tx => {
    const rows = await tx.all('SELECT * FROM tasks WHERE repository_id = ? AND updated_at <= ? ORDER BY id LIMIT 1500', storedKey(), Date.now());
    for (const row of rows) {
      const data = JSON.parse(row.data);
      if (data.linkedPR !== number || boardColumns.indexOf(data.column) >= boardColumns.indexOf(column) || (data.workflowTimestamp || 0) >= sourceTime) continue;
      await recordFlags([hydrate(row)], tx);
      const result = await tx.run('UPDATE tasks SET data=?, version=version+1, updated_at=? WHERE repository_id=? AND id=? AND version=?',
        JSON.stringify({ ...data, column, workflowTimestamp: sourceTime, updatedAt: new Date().toISOString() }),
        Date.now(), storedKey(), row.id, row.version);
      if (!result.changes) throw conflict();
      await audit('task.pr_advanced', null, { taskId: row.id, prNumber: number, column }, tx);
      await broadcast(null, null, 'board_task_moved', { taskId: row.id, column }, tx);
    }
  });
}

export async function reconcileDeadlines() {
  const db = await getDb();
  await db.transaction(async tx => {
    const tasks = (await tx.all('SELECT * FROM tasks WHERE repository_id = ? LIMIT 1500', storedKey())).map(hydrate);
    await recordFlags(tasks, tx);
  });
}
