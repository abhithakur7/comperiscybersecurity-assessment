/**
 * DEV ONLY. The API's login stub (docs/ASSUMPTIONS.md) takes the caller from an x-user-id
 * header, so the board lets you choose who to be. These are the users db/seed.ts creates;
 * the API deliberately has no "list all users" query. Real authentication would replace
 * this file and the switcher in App.tsx.
 */
export interface DevUser {
  id: string;
  name: string;
  /** Their memberships, to show what each user should be able to see. */
  note: string;
}

export const DEV_USERS: readonly DevUser[] = [
  { id: '01970000-0000-7000-8000-00000000000a', name: 'Ada Okafor', note: 'Acme owner, Globex member' },
  { id: '01970000-0000-7000-8000-00000000000b', name: 'Ben Halvorsen', note: 'Acme member' },
  { id: '01970000-0000-7000-8000-00000000000c', name: 'Chen Wei', note: 'Globex owner' },
  { id: '01970000-0000-7000-8000-00000000000d', name: 'Dana Ruiz', note: 'Acme admin' },
  { id: '01970000-0000-7000-8000-00000000000e', name: 'Eli Novak', note: 'Acme viewer' },
  { id: '01970000-0000-7000-8000-00000000000f', name: 'Fay Mensah', note: 'Globex member' },
];
