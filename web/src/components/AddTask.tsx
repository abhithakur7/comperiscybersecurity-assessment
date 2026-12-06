import { Plus } from '@phosphor-icons/react';
import { useState, type FormEvent } from 'react';
import { useBoardActions } from '../boardActions';

/**
 * "Add task" at the top of a column: type a title, press Enter. The task goes into this
 * column, and the API fills in the rest (the organization's default priority, no
 * assignee). The new card shows just below the field (taskCache.ts, pinToColumn). The field
 * stays open for the next title; Escape closes it, as does leaving it empty.
 */
export function AddTask({ statusId, statusName }: { statusId: string; statusName: string }) {
  const { create } = useBoardActions();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  // Escape returns the focus to the "Add task" button, which mounts again on closing.
  const [refocus, setRefocus] = useState(false);

  if (!open) {
    return (
      <button type="button" className="add-task" autoFocus={refocus} onClick={() => setOpen(true)}>
        <Plus size={12} weight="bold" aria-hidden /> Add task
      </button>
    );
  }

  const close = (viaKeyboard: boolean) => {
    setOpen(false);
    setTitle('');
    setRefocus(viaKeyboard);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = title.trim();
    if (!value || saving) return;
    setSaving(true);
    // On failure the title stays, so it can be sent again; the board shows the error.
    if (await create(statusId, value)) setTitle('');
    setSaving(false);
  };

  return (
    <form className="add-task-form" onSubmit={submit}>
      <input
        aria-label={`New task in ${statusName}`}
        placeholder="Task title"
        value={title}
        autoFocus
        // Read-only rather than disabled while saving, so the field keeps the focus.
        readOnly={saving}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close(true);
        }}
        onBlur={(e) => {
          // Leaving an empty field closes it, unless the focus went to its own Add button.
          if (!title.trim() && !saving && !e.currentTarget.form?.contains(e.relatedTarget)) close(false);
        }}
      />
      <button type="submit" disabled={!title.trim() || saving}>
        {saving ? 'Adding…' : 'Add'}
      </button>
    </form>
  );
}
