export function OrderCard({ order }: { order: { id: string; status: string; total: number } }) {
  return (
    <article>
      <h2>Order {order.id}</h2>
      <p>{order.status}</p>
      <p>{(order.total / 100).toFixed(2)} EGP</p>
    </article>
  );
}
