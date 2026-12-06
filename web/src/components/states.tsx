/**
 * The loading, error and empty states, shared by the whole board, so every part of it
 * fails and waits the same way.
 */
import type { ErrorLike } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError, ServerParseError } from '@apollo/client/errors';
import { X } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { Notice } from '../boardActions';

/** Turns an Apollo error into something a person can act on. */
export function describeError(error: ErrorLike): { title: string; detail: string } {
  if (CombinedGraphQLErrors.is(error)) {
    const [first] = error.errors;
    if (first?.extensions?.code === 'UNAUTHENTICATED') {
      // The app shows the login page on this answer (apollo.ts); this covers the moment between.
      return { title: 'Logged out', detail: 'The session has ended. Log in again.' };
    }
    // The API masks unexpected failures as "Unexpected error.", so this never leaks internals.
    return { title: 'The API returned an error', detail: first?.message ?? 'Unexpected error.' };
  }
  // No GraphQL answer at all: the API is down (the Vite proxy then answers 5xx) or unreachable.
  if (ServerError.is(error) || ServerParseError.is(error) || error instanceof TypeError) {
    const status = ServerError.is(error) || ServerParseError.is(error) ? ` (HTTP ${error.statusCode})` : '';
    return {
      title: `Can't reach the API${status}`,
      detail: 'Is it running? Start it with pnpm api:dev (port 4000).',
    };
  }
  return { title: 'Something went wrong', detail: error.message };
}

export function ErrorState({
  error,
  onRetry,
  compact = false,
}: {
  error: ErrorLike;
  onRetry?: () => void;
  /** Smaller, for use inside a column. */
  compact?: boolean;
}) {
  const { title, detail } = describeError(error);
  return (
    <div role="alert" className={`state state--error${compact ? ' state--compact' : ''}`}>
      <strong>{title}</strong>
      <p>{detail}</p>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

/**
 * The result of the last change, above the lanes, until dismissed or replaced: why it
 * failed (the card is back where it was), or that its card is hidden by the filters.
 */
export function NoticeBanner({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return (
    <div role={notice.kind === 'error' ? 'alert' : 'status'} className={`notice notice--${notice.kind}`}>
      <p>
        <strong>{notice.title}.</strong>
        {notice.detail && ` ${notice.detail}`}
      </p>
      <button type="button" className="notice-dismiss" aria-label="Dismiss" onClick={onDismiss}>
        <X size={14} weight="bold" aria-hidden />
      </button>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state state--empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

/** Grey placeholder cards with the shape of the real ones, so the layout doesn't jump. */
export function CardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div className="skeletons" aria-busy="true">
      <span className="visually-hidden">Loading tasks…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card card--skeleton" />
      ))}
    </div>
  );
}

/** The whole board while its first answer is on its way: stat tiles, chart and columns. */
export function BoardSkeleton() {
  return (
    <div className="board-skeleton" aria-busy="true">
      <span className="visually-hidden">Loading the board…</span>
      <div className="stats-row">
        <div className="panel skeleton-block" />
        <div className="panel skeleton-block" />
        <div className="panel skeleton-block skeleton-block--wide" />
      </div>
      <div className="columns">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="column">
            <div className="column-header skeleton-line" />
            <CardSkeletons count={3 - (i % 2)} />
          </div>
        ))}
      </div>
    </div>
  );
}
