'use client';
const plans = [
  { id: 'monthly', label: 'شهري', price: 150 },
  { id: 'annual', label: 'سنوي', price: 1800 },
];

export default function PricingPage() {
  async function choose(plan: { id: string; price: number }) {
    const res = await fetch('/api/subscribe', { method: 'POST', body: JSON.stringify({ plan: plan.id, price: plan.price }) });
    const { url } = await res.json();
    window.location.href = url;
  }
  return (
    <main>
      <h1>اختار الباقة</h1>
      {plans.map((p) => (
        <div key={p.id}>
          <h2>{p.label}</h2>
          <p>{p.price} جنيه</p>
          <button onClick={() => choose(p)}>اشترك</button>
        </div>
      ))}
    </main>
  );
}
