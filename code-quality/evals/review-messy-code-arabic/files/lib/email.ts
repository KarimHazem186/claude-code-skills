export async function sendOrderEmail(order: any) {
  let subtotal = 0;
  order.items.forEach((i: any) => (subtotal += i.price * i.qty));
  const total = (subtotal * 1.14).toFixed(2);
  const html = `<p>Thanks! Your total is ${total} EGP</p>`;
  try {
    await fetch('https://api.mailer.example/send', {
      method: 'POST',
      body: JSON.stringify({ to: order.email, html }),
    });
  } catch {}
}
