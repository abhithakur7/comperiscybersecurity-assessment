/**
 * The login page, beyond the brief (docs/ASSUMPTIONS.md #13). The API sets the session cookie;
 * the page never sees it (httpOnly). The seeded users and their dev password are in the READMEs.
 */
import { useState, type FormEvent } from 'react';

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    let message: string;
    try {
      const response = await fetch('/auth/login', {
        method: 'POST',
        // JSON only: the API refuses form posts to /auth (CSRF).
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (response.ok) return onLoggedIn();
      if (response.status === 400 || response.status === 401) {
        // The API's own words: one message for a wrong email or a wrong password.
        message = (await response.json()).error;
      } else {
        // The Vite proxy answers 5xx when the API is down.
        message = `Can't reach the API (HTTP ${response.status}). Is it running? Start it with pnpm api:dev.`;
      }
    } catch {
      message = "Can't reach the API. Is it running? Start it with pnpm api:dev.";
    }
    setError(message);
    setPending(false);
  }

  return (
    <div className="login-page">
      <form className="login-form" onSubmit={submit}>
        <h1>Task Board</h1>
        <p>Log in to see your organizations’ projects.</p>
        <label className="login-field">
          Email
          <input name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className="login-field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && (
          <p role="alert" className="login-error">
            {error}
          </p>
        )}
        <button type="submit" className="login-submit" disabled={pending}>
          {pending ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </div>
  );
}
