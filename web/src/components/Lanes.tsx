import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBoardActions } from '../boardActions';
import type { ProjectStatus, TaskFilter } from '../graphql/types';
import { BoardColumn } from './BoardColumn';
import type { DragData } from './BoardCard';
import { TaskCard } from './TaskCard';

/** The column under the pointer; for a keyboard drag, which has no pointer, the one the card overlaps most. */
const pointerFirst: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * Keyboard dragging: the left and right arrows move the card to the previous or next
 * column. Up and down do nothing, because a column has no order to choose a place in.
 */
const columnByColumn: KeyboardCoordinateGetter = (event, { context: { collisionRect, droppableRects } }) => {
  const step = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
  if (step === 0 || !collisionRect) return;
  event.preventDefault();
  const lanes = [...droppableRects.values()].sort((a, b) => a.left - b.left);
  const center = collisionRect.left + collisionRect.width / 2;
  const current = lanes.findIndex((lane) => center >= lane.left && center <= lane.right);
  const target = lanes[current + step];
  if (current === -1 || !target) return;
  return { x: target.left + (target.width - collisionRect.width) / 2, y: collisionRect.top };
};

const dragged = (active: Active) => active.data.current as DragData | undefined;

/**
 * After a keyboard drop the card is a new element in its new column, so dnd-kit can't give
 * it the focus back. This does, once the move has rendered (within a few frames). A card
 * the filter now hides isn't found, and the notice says where it went.
 */
function focusCard(taskId: string, framesLeft = 10) {
  requestAnimationFrame(() => {
    const card = document.querySelector<HTMLElement>(`.card-slot .card[data-task-id="${taskId}"]`);
    if (card) card.focus();
    else if (framesLeft > 0) focusCard(taskId, framesLeft - 1);
  });
}

/**
 * The columns, and dragging a card from one to another (@dnd-kit/core). Dropping a card on
 * another column moves it there; dropping it on its own column, or outside the columns,
 * changes nothing, because a column has no order to change. Viewers can't drag.
 *
 * Works with a mouse, touch and the keyboard: on a focused card, Space or Enter picks it
 * up, the arrows choose a column, Space or Enter drops it and Escape cancels. Screen
 * readers hear each step, with the task's title and the columns' names.
 */
export function Lanes({
  projectId,
  statuses,
  filter,
  countByStatus,
}: {
  projectId: string;
  statuses: ProjectStatus[];
  filter: TaskFilter;
  countByStatus: ReadonlyMap<string, number>;
}) {
  const { move } = useBoardActions();
  const [drag, setDrag] = useState<DragData | null>(null);
  const sensors = useSensors(
    // A press only becomes a drag after 5px, so a click on a card stays a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnByColumn }),
  );

  const announcements = useMemo((): Announcements => {
    const names = new Map(statuses.map((status) => [status.id, status.name]));
    const title = (active: Active) => `“${dragged(active)?.task.title ?? 'Task'}”`;
    return {
      onDragStart: ({ active }) => `Picked up ${title(active)} from ${names.get(dragged(active)?.statusId ?? '')}.`,
      onDragOver: ({ active, over }) =>
        over ? `${title(active)} is over ${names.get(String(over.id))}.` : `${title(active)} is not over a column.`,
      onDragEnd: ({ active, over }) => {
        const from = dragged(active)?.statusId;
        return over && over.id !== from
          ? `${title(active)} was moved to ${names.get(String(over.id))}.`
          : `${title(active)} was put back in ${names.get(from ?? '')}.`;
      },
      onDragCancel: ({ active }) => `Moving ${title(active)} was cancelled.`,
    };
  }, [statuses]);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerFirst}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To move this task to another column, press Space or Enter, choose the column with the left and right arrow keys, then press Space or Enter again. Press Escape to cancel.',
        },
      }}
      onDragStart={({ active }) => setDrag(dragged(active) ?? null)}
      onDragCancel={() => setDrag(null)}
      onDragEnd={({ active, over, activatorEvent }) => {
        setDrag(null);
        const data = dragged(active);
        if (!data || !over || over.id === data.statusId) return;
        move(data.task, data.statusId, String(over.id));
        if (activatorEvent instanceof KeyboardEvent) focusCard(data.task.id);
      }}
    >
      <div className="columns">
        {statuses.map((status) => (
          <BoardColumn
            key={status.id}
            projectId={projectId}
            status={status}
            filter={filter}
            count={countByStatus.get(status.id) ?? 0}
          />
        ))}
      </div>
      {/* The copy that follows the pointer, in a portal: the lanes scroll and fade at the
          edge, and either would clip a card dragged inside them. No drop animation: the
          card is already in its new column when the copy goes. */}
      {createPortal(
        <DragOverlay dropAnimation={null}>{drag && <TaskCard task={drag.task} overlay />}</DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}
