import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { relayStylePagination } from '@apollo/client/utilities';

/**
 * Builds the Apollo client for one dev user. The x-user-id header (the API's login stub)
 * is fixed for the client's lifetime, and every user gets a fresh cache, so switching
 * users can never show the previous user's data.
 */
export function createClient(userId: string) {
  return new ApolloClient({
    // Relative URL: Vite forwards /graphql to the API (vite.config.ts).
    link: new HttpLink({ uri: '/graphql', headers: { 'x-user-id': userId } }),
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
}
