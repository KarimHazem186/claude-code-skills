'use client';
export function UserMenu({ user }: { user: { id: string; name: string } }) {
  return (
    <div>
      <span>{user.name}</span>
      <form action="/logout" method="post"><button>Log out</button></form>
    </div>
  );
}
