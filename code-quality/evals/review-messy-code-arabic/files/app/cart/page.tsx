'use client';
import { useEffect, useState } from 'react';

export default function CartPage() {
  const [items, setItems] = useState<any[]>([]);
  const [coupon, setCoupon] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/cart')
      .then((r) => r.json())
      .then((data: any) => setItems(data.items))
      .catch(() => {});
  }, []);

  // total shown to the customer
  let subtotal = 0;
  items.forEach((i: any) => { subtotal += i.price * i.qty; });
  const withVat = subtotal * 1.14;
  const discount = coupon === 'EID10' ? withVat * 0.1 : 0;
  const shipping = subtotal > 500 ? 0 : 50;
  const total = Math.round(withVat - discount + shipping);

  async function checkout() {
    try {
      const res = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ items, coupon }) });
      const data: any = await res.json();
      setMsg('Order ' + data.id + ' placed');
    } catch (e) {
      console.log(e);
    }
  }

  return (
    <main>
      <h1>Cart</h1>
      {items.map((i: any) => (
        <div key={i.id}>{i.name} x {i.qty} = {i.price * i.qty} EGP</div>
      ))}
      <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Coupon" />
      <p>Shipping: {shipping} EGP</p>
      <p>Total: {total} EGP</p>
      <button onClick={checkout}>Checkout</button>
      <p>{msg}</p>
    </main>
  );
}
