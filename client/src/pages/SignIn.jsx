import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { errorText, useConfigQuery, useMeQuery, useSignInMutation } from '../store/api.js';

export function SignIn() {
  const { data: user } = useMeQuery();
  const { data: config } = useConfigQuery();
  const [mode, setMode] = useState('login');
  const [signIn, { error, isLoading, reset }] = useSignInMutation();
  const from = useLocation().state?.from ?? (user?.role === 'kitchen' ? '/kitchen' : '/');
  if (user) return <Navigate to={from} replace />;
  const joining = mode === 'register';
  const demo = (email) => signIn({ mode: 'login', email, password: 'demo-password' });

  return (
    <div className="page narrow">
      <h1>{joining ? 'Create your account' : 'Sign in'}</h1>
      <form onSubmit={(e) => { e.preventDefault(); signIn({ mode, ...Object.fromEntries(new FormData(e.target)) }); }}>
        {joining && <label>Name<input name="name" autoComplete="name" required maxLength="60" /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password
          <input name="password" type="password" required minLength={joining ? 8 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} />
          {joining && <small>At least 8 characters</small>}
        </label>
        {error && <p className="error" role="alert">{errorText(error)}</p>}
        <button className="btn" disabled={isLoading}>{joining ? 'Create account' : 'Sign in'}</button>
      </form>
      {config?.demo && !joining && (
        <div className="actions">
          <button className="btn quiet" disabled={isLoading} onClick={() => demo('demo@example.com')}>Demo customer</button>
          <button className="btn quiet" disabled={isLoading} onClick={() => demo('kitchen@example.com')}>Demo kitchen</button>
        </div>
      )}
      <p>{joining ? 'Already have an account?' : 'New here?'}{' '}
        <button className="link" onClick={() => { reset(); setMode(joining ? 'login' : 'register'); }}>{joining ? 'Sign in' : 'Create an account'}</button></p>
    </div>
  );
}
