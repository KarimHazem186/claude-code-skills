import { prisma } from '../lib/db';

export default async function Home() {
  const companies = await prisma.company.findMany({ include: { _count: { select: { employees: true } } } });
  return (
    <main dir="rtl">
      <h1>الشركات</h1>
      <ul>{companies.map((c) => <li key={c.id}>{c.name} ({c._count.employees})</li>)}</ul>
    </main>
  );
}
