import OrdersTable from './OrdersTable';
import { getAllOrders } from './actions';

export default async function OrdersPage() {
  const orders = await getAllOrders();
  return (
    <main className="p-6">
      <h1 className="text-xl font-bold">All orders</h1>
      <OrdersTable data={orders} />
    </main>
  );
}
