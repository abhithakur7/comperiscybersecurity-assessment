import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { relayStylePagination } from '@apollo/client/utilities';

/**
 * Builds the Apollo client for one login. The browser sends the session cookie with every
 * request (same origin, through the Vite proxy), so the client sets no header of its own. Every
 * login gets a fresh client, so a fresh cache: logging in as someone else never shows the last
 * user's cached tasks.
 *
 * `onUnauthenticated` runs when the API answers UNAUTHENTICATED: there is no session (yet), or it
 * expired, or it ended in another tab.
 */
export function createClient(onUnauthenticated: (client: ApolloClient) => void): ApolloClient {
  const unauthenticated = new ErrorLink(({ error }) => {
    if (CombinedGraphQLErrors.is(error) && error.errors.some((e) => e.extensions?.code === 'UNAUTHENTICATED')) {
      onUnauthenticated(client);
    }
  });
  const client = new ApolloClient({
    // Relative URL: Vite forwards /graphql to the API (vite.config.ts).
    link: ApolloLink.from([unauthenticated, new HttpLink({ uri: '/graphql' })]),
    cache: new InMemoryCache({
      typePolicies: {
        Project: {
          fields: {
            // The cursor pages of one task list are merged into one list. The list is
            // keyed by `filter` only: each board column (its filter includes its status)
            // keeps its own pages, and `first`/`after` don't start a new list.
            tasks: relayStylePagination(['filter']),
          },
        },
      },
    }),
  });
  return client;
}
