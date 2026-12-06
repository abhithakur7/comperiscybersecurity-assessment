import type { ApolloClient } from '@apollo/client';
import { ApolloProvider, useQuery } from '@apollo/client/react';
import { CaretDown } from '@phosphor-icons/react';
import { useState } from 'react';
import { createClient } from './apollo';
import { LoginPage } from './components/LoginPage';
import { TaskBoard } from './components/TaskBoard';
import { BoardSkeleton, EmptyState, ErrorState } from './components/states';
import { VIEWER_PROJECTS } from './graphql/operations';

/**
 * The app shell. It owns the session and its Apollo client; everything else hangs off that.
 * Each login gets a new client (so a new, empty cache), and the workspace mounts fresh, so the
 * project choice and filters start fresh too. A logged-out app has no client and shows the
 * login page. The old client is dropped once nothing renders with it.
 *
 * On load there is a client already, in case the browser still has a session cookie (httpOnly,
 * so only the API can tell). If the API answers UNAUTHENTICATED, to that first query or to any
 * later one, the login page shows instead.
 */
export function App() {
  // Only the current client may log the app out; a late answer to an old one changes nothing.
  const loggedOut = (from: ApolloClient) => setClient((current) => (current === from ? null : current));
  const [client, setClient] = useState<ApolloClient | null>(() => createClient(loggedOut));

  if (!client) return <LoginPage onLoggedIn={() => setClient(createClient(loggedOut))} />;

  async function logOut() {
    const response = await fetch('/auth/logout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    // Until the API has ended the session, the board stays: its cookie would still work.
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    setClient(null);
  }

  return (
    <ApolloProvider client={client}>
      <Workspace onLogOut={logOut} />
    </ApolloProvider>
  );
}

/** The header (project picker, the user and Log out) and the board for the chosen project. */
function Workspace({ onLogOut }: { onLogOut: () => Promise<void> }) {
  const { data, error, refetch } = useQuery(VIEWER_PROJECTS);
  const [logOutFailed, setLogOutFailed] = useState(false);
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
        <div className="account">
          {logOutFailed && (
            <span role="alert" className="account-error">
              Couldn’t log out. Try again.
            </span>
          )}
          {data && <span className="account-name">{data.viewer.name}</span>}
          <button
            type="button"
            className="button"
            onClick={() => {
              setLogOutFailed(false);
              onLogOut().catch(() => setLogOutFailed(true));
            }}
          >
            Log out
          </button>
        </div>
      </header>
      <main>{main}</main>
    </div>
  );
}
