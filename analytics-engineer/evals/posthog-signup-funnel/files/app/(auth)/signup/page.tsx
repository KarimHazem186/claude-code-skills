'use client';
import { useActionState } from 'react';
import { signup } from './actions';

export default function SignupPage() {
  const [state, action, pending] = useActionState(signup, null);
  return (
    <form action={action}>
      <input name="name" placeholder="Name" />
      <input name="email" type="email" placeholder="Email" />
      <input name="phone" placeholder="Phone" />
      <input name="password" type="password" placeholder="Password" />
      {state?.error && <p role="alert">{state.error}</p>}
      <button disabled={pending}>Create account</button>
    </form>
  );
}
