import { DotsThree, PencilSimple, Trash } from '@phosphor-icons/react';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useBoardActions } from '../boardActions';
import type { TaskCardFields } from '../graphql/types';

/** Room the menu needs below its button; with less, it opens upwards. */
const MENU_HEIGHT = 84;

/**
 * The card's "…" menu: Edit (renames the card inline) and Delete, which asks once more
 * before deleting. It is a disclosure (a button that shows two more buttons) rather than an
 * ARIA menu, which would also need arrow-key navigation.
 *
 * It opens in a layer above the board (position: fixed, in a portal), so a lane's scroll
 * area can't clip it. It closes on Escape, a click outside, focus leaving it, or any scroll
 * or resize, after which it would no longer sit next to its card.
 */
export function CardMenu({ task, statusId, onEdit }: { task: TaskCardFields; statusId: string; onEdit: () => void }) {
  const { remove } = useBoardActions();
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [confirming, setConfirming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const open = position !== null;

  const close = useCallback((refocus: boolean) => {
    setPosition(null);
    setConfirming(false);
    if (refocus) buttonRef.current?.focus();
  }, []);

  const toggle = () => {
    if (open) return close(false);
    const rect = buttonRef.current!.getBoundingClientRect();
    const right = window.innerWidth - rect.right;
    setPosition(
      rect.bottom + MENU_HEIGHT > window.innerHeight
        ? { bottom: window.innerHeight - rect.top + 4, right }
        : { top: rect.bottom + 4, right },
    );
  };

  // On opening, and when Delete turns into its confirmation: focus the first button.
  useEffect(() => {
    if (open) menuRef.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [open, confirming]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    const moved = () => close(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', moved, true); // any scroll container, not only the page
    window.addEventListener('resize', moved);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', moved);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="card-menu-button"
        aria-label={`Actions for “${task.title}”`}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
      >
        <DotsThree size={16} weight="bold" aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className="menu"
            style={position}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (next && !menuRef.current?.contains(next) && next !== buttonRef.current) close(false);
            }}
          >
            {confirming ? (
              <>
                <p className="menu-question">Delete this task?</p>
                <button
                  type="button"
                  className="menu-item menu-item--danger"
                  onClick={() => {
                    close(false);
                    remove(task, statusId);
                  }}
                >
                  <Trash size={14} aria-hidden /> Delete
                </button>
                <button type="button" className="menu-item" onClick={() => close(true)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    close(false);
                    onEdit();
                  }}
                >
                  <PencilSimple size={14} aria-hidden /> Edit title
                </button>
                <button type="button" className="menu-item menu-item--danger" onClick={() => setConfirming(true)}>
                  <Trash size={14} aria-hidden /> Delete
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
