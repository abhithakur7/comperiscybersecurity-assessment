import { useDraggable } from '@dnd-kit/core';
import { useRef, useState } from 'react';
import { useBoardActions } from '../boardActions';
import type { TaskCardFields } from '../graphql/types';
import { CardMenu } from './CardMenu';
import { TaskCard } from './TaskCard';

/** What a dragged card carries, for the drop (Lanes.tsx). */
export type DragData = { task: TaskCardFields; statusId: string };

/**
 * A card in a column. Viewers get the plain card. Everyone else can drag it to another
 * column, and its menu renames it inline or deletes it.
 */
export function BoardCard({ task, statusId }: { task: TaskCardFields; statusId: string }) {
  const { canEdit } = useBoardActions();
  return canEdit ? <EditableCard task={task} statusId={statusId} /> : <TaskCard task={task} />;
}

function EditableCard({ task, statusId }: { task: TaskCardFields; statusId: string }) {
  const { rename } = useBoardActions();
  const [editing, setEditing] = useState(false);
  const data: DragData = { task, statusId };
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id, data, disabled: editing });
  const cardRef = useRef<HTMLElement | null>(null);
  const setRefs = (node: HTMLElement | null) => {
    setNodeRef(node);
    cardRef.current = node;
  };

  // Each edit ends once: Enter, Escape or leaving the field. Enter and Escape put the focus
  // back on the card, which blurs the field, so the blur that follows is ignored.
  const ended = useRef(false);
  const startEditing = () => {
    ended.current = false;
    setEditing(true);
  };
  const endEditing = (title: string | null, refocus: boolean) => {
    if (ended.current) return;
    ended.current = true;
    if (title !== null) rename(task, title);
    setEditing(false);
    if (refocus) cardRef.current?.focus();
  };

  return (
    <div className={`card-slot${isDragging ? ' is-dragging' : ''}`}>
      <TaskCard
        task={task}
        ref={setRefs}
        // While renaming, the card is not a drag handle, so the field inside it isn't nested
        // in a button and its keys don't pick the card up.
        dragProps={editing ? { tabIndex: -1 } : { ...attributes, ...listeners }}
        titleEditor={
          editing ? (
            <input
              className="card-title-input"
              aria-label="Task title"
              defaultValue={task.title}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') endEditing(e.currentTarget.value, true);
                if (e.key === 'Escape') endEditing(null, true);
              }}
              onBlur={(e) => endEditing(e.currentTarget.value, false)}
            />
          ) : undefined
        }
      />
      {/* A sibling of the card, not inside it: the card is the drag handle (a button to
          assistive tech), and a button can't hold another button. */}
      {!editing && <CardMenu task={task} statusId={statusId} onEdit={startEditing} />}
    </div>
  );
}
