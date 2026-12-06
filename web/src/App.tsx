import { ApolloProvider, useQuery } from '@apollo/client/react';
import { CaretDown } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { createClient } from './apollo';
import { TaskBoard } from './components/TaskBoard';
import { BoardSkeleton, EmptyState, ErrorState } from './components/states';
import { DEV_USERS } from './devUsers';
import { VIEWER_PROJECTS } from './graphql/operations';

/**
 * The app shell. It owns which dev user you are; everything else hangs off that.
 * A new user gets a new Apollo client (so a new, empty cache), and `key` remounts the
 * workspace, so the project choice and filters start fresh too. The old client is dropped
 * once nothing renders with it.
 */
export function App() {
  const [userId, setUserId] = useState(DEV_USERS[0].id);
  const client = useMemo(() => createClient(userId), [userId]);
  return (
    <ApolloProvider client={client}>
      <Workspace key={userId} userId={userId} onUserChange={setUserId} />
    </ApolloProvider>
  );
}

/** The header (project picker, dev user switcher) and the board for the chosen project. */
function Workspace({ userId, onUserChange }: { userId: string; onUserChange: (id: string) => void }) {
  const { data, error, refetch } = useQuery(VIEWER_PROJECTS);
  const organizations = data?.viewer.memberships.map((m) => m.organization) ?? [];
  // Until the user picks one, show the first project they can see.
  const [pickedId, setPickedId] = useState<string>();
  const projectId = pickedId ?? organizations.flatMap((org) => org.projects)[0]?.id;
  // The caller's role in the project's organization. Viewers get a read-only board; the
  // API refuses their changes anyway.
  const role = data?.viewer.memberships.find((m) => m.organization.projects.some((p) => p.id === projectId))?.role;

  let main;
  if (error) {
    main = <ErrorState error={error} onRetry={() => void refetch()} />;
  } else if (!data) {
    main = <BoardSkeleton />;
  } else if (!projectId) {
    main = (
      <EmptyState title="No projects">
        <p>None of your organizations has an active project yet.</p>
      </EmptyState>
    );
  } else {
    // key: each project starts with no filters (assignees differ between organizations).
    main = <TaskBoard key={projectId} projectId={projectId} canEdit={role !== undefined && role !== 'VIEWER'} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Task Board</h1>
        <label className="field">
          Project
          <span className="select">
            <select value={projectId ?? ''} onChange={(e) => setPickedId(e.target.value)} disabled={!projectId}>
              {organizations.map((org) => (
                <optgroup key={org.id} label={org.name}>
                  {org.projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <CaretDown className="select-chevron" size={12} weight="bold" aria-hidden />
          </span>
        </label>
        <label className="field dev-user" title="Dev only: sets the x-user-id header the API's login stub reads">
          Dev user
          <span className="select">
            <select value={userId} onChange={(e) => onUserChange(e.target.value)}>
              {DEV_USERS.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({user.note})
                </option>
              ))}
            </select>
            <CaretDown className="select-chevron" size={12} weight="bold" aria-hidden />
          </span>
        </label>
      </header>
      <main>{main}</main>
    </div>
  );
}
