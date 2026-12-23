// Session tokens are signed by the auth provider; verifySession returns the user or null.
export async function verifySession(token: string): Promise<{ id: string; email: string } | null> {
  const res = await fetch(`${process.env.AUTH_URL}/session`, { headers: { authorization: `Bearer ${token}` } });
  return res.ok ? res.json() : null;
}
