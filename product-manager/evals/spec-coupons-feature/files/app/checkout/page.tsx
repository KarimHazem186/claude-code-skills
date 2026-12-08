"use client";
import { useCart } from "@/lib/cart";

export default function Checkout() {
  const { items, total } = useCart();
  async function submit(form: FormData) {
    await fetch("/api/orders", {
      method: "POST",
      body: JSON.stringify({ ...Object.fromEntries(form), items, total }),
    });
  }
  return (
    <form action={submit}>
      <input name="name" placeholder="Name" />
      <input name="phone" placeholder="Phone" />
      <input name="address" placeholder="Address" />
      <input name="deliveryDate" type="date" />
      <p>Total: {total} EGP</p>
      <button>Place order</button>
    </form>
  );
}
