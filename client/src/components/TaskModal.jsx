import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from './Dialog';

const priorities = ['low', 'medium', 'high', 'critical'];
const laneLabels = { todo: 'To do', in_progress: 'In progress', in_review: 'In review', done: 'Done' };

function dateInputValue(date) {
  return date.toISOString().slice(0, 10);
}

function taskFields(task) {
  return {
    title: task?.title || '', description: task?.description || '', priority: task?.priority || 'medium',
    deadline: task?.deadline?.slice(0, 10) || '', labels: task?.labels || [], linkedPR: task?.linkedPR || '',
  };
}

function TaskModal({ task, onClose, onSave, onDelete, onReloadTask, currentUser, currentUserId, isCreating, canAdmin, inline }) {
  const id = useId();
  const today = dateInputValue(new Date());
  const [sourceTask, setSourceTask] = useState(task);
  const initialDeadline = sourceTask?.deadline?.slice(0, 10) || '';
  const [form, setForm] = useState(() => {
    const nextWeek = new Date();
    nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
    return { ...taskFields(task), deadline: isCreating ? dateInputValue(nextWeek) : initialDeadline };
  });
  const [labelInput, setLabelInput] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState(null);

  const ownsTask = sourceTask?.creatorId === undefined ? sourceTask?.createdBy === currentUser : sourceTask.creatorId === currentUserId;
  const canEdit = isCreating || canAdmin || ownsTask;
  const keepDeadline = !isCreating && form.deadline === initialDeadline;
  const title = isCreating ? 'Create task' : 'Task details';

  const change = (event) => {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
    if (errors[name]) setErrors(previous => ({ ...previous, [name]: '' }));
  };

  const addLabel = () => {
    const label = labelInput.trim();
    if (!label || form.labels.length >= 20) return;
    if (!form.labels.includes(label)) {
      setForm(previous => ({ ...previous, labels: [...previous.labels, label] }));
    }
    setLabelInput('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canEdit || saving || conflict) return;

    const title = form.title.trim();
    const nextErrors = {};
    if (!title) nextErrors.title = 'Enter a task title.';
    if (!keepDeadline && (!form.deadline || form.deadline < today)) nextErrors.deadline = 'Choose today or a later deadline.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const labels = labelInput.trim() && !form.labels.includes(labelInput.trim()) ? [...form.labels, labelInput.trim()] : form.labels;
    if (labels.length > 20) {
      setErrors({ submit: 'Use no more than 20 labels.' });
      return;
    }
    const values = {
      title,
      description: form.description.trim(),
      priority: form.priority,
      labels,
      linkedPR: form.linkedPR ? Number(form.linkedPR) : null,
    };
    if (!keepDeadline) values.deadline = form.deadline;

    setSaving(true);
    try {
      await onSave(values, sourceTask?.version);
      onClose();
    } catch (error) {
      if (error.data?.code === 'TASK_VERSION_CONFLICT') setConflict(true);
      else setErrors({ submit: error.message });
      setSaving(false);
    }
  };

  const removeTask = async () => {
    if (saving || conflict || !window.confirm('Delete this task?')) return;

    setSaving(true);
    try {
      await onDelete(sourceTask.id, sourceTask.version);
      onClose();
    } catch (error) {
      if (error.data?.code === 'TASK_VERSION_CONFLICT') setConflict(true);
      else setErrors({ submit: error.message });
      setSaving(false);
    }
  };

  const loadLatest = async () => {
    setSaving(true);
    setErrors({});
    try {
      setLatest(await onReloadTask(sourceTask.id));
    } catch (error) {
      setErrors({ submit: error.message });
    } finally {
      setSaving(false);
    }
  };

  const useLatest = (keepDraft) => {
    const previous = taskFields(sourceTask);
    const next = taskFields(latest);
    setForm(keepDraft ? Object.fromEntries(Object.entries(next).map(([key, value]) => [key,
      JSON.stringify(form[key]) === JSON.stringify(previous[key]) ? value : form[key],
    ])) : next);
    if (!keepDraft) setLabelInput('');
    setSourceTask(latest);
    setLatest(null);
    setConflict(false);
  };

  const close = () => { if (!saving) onClose(); };
  const fieldId = name => id + '-' + name;
  const labelStyle = 'mb-1.5 block text-sm font-semibold text-surface-800';

  const editor = (
      <form onSubmit={submit} aria-label={inline ? 'Task details' : undefined} className={inline ? 'premium-card min-w-0' : 'flex h-dvh flex-col'}>
        {!inline && (
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-surface-200 bg-surface-50 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={fieldId('heading')} className="card-title">{title}</h2>
            <p className="mt-1 break-words text-xs text-surface-600">{isCreating ? 'This task will be assigned to you.' : [laneLabels[sourceTask.column], sourceTask.assignee && '@' + sourceTask.assignee].filter(Boolean).join(' · ') || 'Unassigned'}</p>
          </div>
          <button type="button" onClick={close} disabled={saving} className="icon-button" aria-label="Close task">
            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        )}

        <fieldset disabled={!canEdit || saving} className={'min-h-0 min-w-0 space-y-4 px-4 py-4 sm:px-5 ' + (inline ? '' : 'flex-1 overflow-y-auto')}>
          {errors.submit && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-800">{errors.submit}</p>}
          {conflict && (
            <section role="alert" className="space-y-2 rounded-lg border border-warning-200 bg-warning-100 p-3 text-sm text-warning-900">
              <h3 className="font-semibold">This task changed while you were editing</h3>
              <p>Your draft is still available.</p>
              {latest ? (
                <>
                  <p className="break-words">Latest title: <strong>{latest.title}</strong>{latest.deadline && ' · Due ' + latest.deadline.slice(0, 10)}</p>
                  <p>Keep your edits on top of the latest version, or replace the draft with the latest version.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary" onClick={() => useLatest(true)}>Keep draft edits</button>
                    <button type="button" className="btn-primary" onClick={() => useLatest(false)}>Use latest version</button>
                  </div>
                </>
              ) : <button type="button" className="btn-secondary" onClick={loadLatest}>Load latest version</button>}
            </section>
          )}
          {!isCreating && <div className="flex flex-wrap justify-between gap-2">
            <span className={'status-badge status-dot capitalize ' + (['critical', 'high'].includes(form.priority) ? 'bg-warning-100 text-warning-800' : 'bg-surface-100 text-surface-700')}>{form.priority} priority</span>
            {form.linkedPR && <span className="status-badge status-dot bg-plum-100 text-plum-800">PR #{form.linkedPR}</span>}
          </div>}
          <div>
            <label className={labelStyle} htmlFor={fieldId('title')}>Task title</label>
            <input className="input-primary" id={fieldId('title')} name="title" value={form.title} onChange={change} placeholder="What needs to be done?" required maxLength={200} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? fieldId('title-error') : undefined} />
            {errors.title && <p role="alert" id={fieldId('title-error')} className="mt-1.5 text-xs text-danger-700">{errors.title}</p>}
          </div>
          <div>
            <label className={labelStyle} htmlFor={fieldId('description')}>Description</label>
            <textarea className="input-primary min-h-[5rem] resize-y" id={fieldId('description')} name="description" value={form.description} onChange={change} placeholder="Add context or acceptance criteria" rows={3} maxLength={5000} />
          </div>
          {inline && <dl className="divide-y divide-surface-200 rounded-lg bg-surface-100 px-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2 py-2"><dt className="text-surface-600">Owner</dt><dd className="break-all font-semibold">{sourceTask.assignee ? '@' + sourceTask.assignee : 'Unassigned'}</dd></div>
            <div className="flex flex-wrap justify-between gap-2 py-2"><dt className="text-surface-600">Status</dt><dd className="font-semibold">{laneLabels[sourceTask.column] || 'Unknown'}</dd></div>
          </dl>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label className={labelStyle} htmlFor={fieldId('priority')}>Priority</label>
              <select className="input-primary" id={fieldId('priority')} name="priority" value={form.priority} onChange={change}>
                {priorities.map(priority => <option key={priority} value={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label className={labelStyle} htmlFor={fieldId('deadline')}>Deadline (UTC)</label>
              <input className="input-primary min-w-0" id={fieldId('deadline')} name="deadline" type="date" value={form.deadline} onChange={change} min={keepDeadline ? undefined : today} required={!keepDeadline} aria-invalid={Boolean(errors.deadline)} aria-describedby={errors.deadline ? fieldId('deadline-error') : undefined} />
              {errors.deadline && <p role="alert" id={fieldId('deadline-error')} className="mt-1.5 text-xs text-danger-700">{errors.deadline}</p>}
            </div>
          </div>
          <div>
            <label className={labelStyle} htmlFor={fieldId('linkedPR')}>Pull request number</label>
            <input className="input-primary" id={fieldId('linkedPR')} name="linkedPR" type="number" min="1" step="1" value={form.linkedPR} onChange={change} placeholder="Optional" />
          </div>
          <div>
            <label className={labelStyle} htmlFor={fieldId('labels')}>Labels</label>
            {canEdit && (
              <div className="flex items-center gap-2">
                <input className="input-primary min-w-0" id={fieldId('labels')} value={labelInput} maxLength={48} onChange={event => setLabelInput(event.target.value)} placeholder="Add a label" onKeyDown={event => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    addLabel();
                  }
                }} />
                <button type="button" onClick={addLabel} className="btn-secondary" disabled={!labelInput.trim() || form.labels.length >= 20}>Add</button>
              </div>
            )}
            {form.labels.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {form.labels.map(label => (
                  <li key={label} className="chip break-all">
                    {label}
                    {canEdit && <button type="button" className="rounded px-1 text-sm" onClick={() => setForm(previous => ({ ...previous, labels: previous.labels.filter(item => item !== label) }))} aria-label={'Remove label ' + label}>×</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </fieldset>

        <footer className={'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-surface-200 bg-surface-50 px-4 py-3 sm:px-6 ' + (inline ? 'sticky bottom-[calc(3.8125rem+env(safe-area-inset-bottom))] z-20 rounded-b-2xl lg:static' : '')}>
          {canEdit && !isCreating && <button type="button" onClick={removeTask} disabled={saving || conflict} className="btn-ghost text-danger-700 hover:text-danger-800">Delete task</button>}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={close} disabled={saving} className="btn-secondary">{canEdit ? 'Cancel' : 'Close'}</button>
            {canEdit && <button type="submit" disabled={saving || conflict} className="btn-brand">{saving && !conflict ? 'Saving…' : isCreating ? 'Create task' : 'Save task'}</button>}
          </div>
        </footer>
      </form>
  );

  return inline ? editor : <Dialog titleId={fieldId('heading')} onClose={close} drawer>{editor}</Dialog>;
}

TaskModal.propTypes = {
  task: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onReloadTask: PropTypes.func.isRequired,
  canAdmin: PropTypes.bool,
  currentUserId: PropTypes.string,
  currentUser: PropTypes.string.isRequired,
  isCreating: PropTypes.bool,
  inline: PropTypes.bool,
};

export default TaskModal;
