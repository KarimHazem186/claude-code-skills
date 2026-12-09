import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = process.env.EMAIL_FROM!;

type Order = { id: string; email: string; customerName: string; items: { name: string; qty: number }[]; totalPiasters: number };

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function sendReceipt(order: Order) {
  const total = (order.totalPiasters / 100).toFixed(2);
  const rows = order.items.map((i) => `<li>${escapeHtml(i.name)} × ${i.qty}</li>`).join('');
  const { error } = await resend.emails.send({
    from: FROM,
    to: order.email,
    subject: '🌹🌹 عرض خاص + فاتورة طلبك 🌹🌹',
    html: `
      <div dir="rtl" style="font-family:Tahoma">
        <h2>شكراً يا ${escapeHtml(order.customerName)}!</h2>
        <p>طلبك رقم ${order.id}</p>
        <ul>${rows}</ul>
        <p>الإجمالي: ${total} جنيه</p>
        <hr>
        <h1 style="color:red">خصم 50% على كل البوكيهات!!! اطلب دلوقتي قبل ما العرض يخلص</h1>
        <img src="https://bit.ly/3ward-offer" width="600">
        <a href="https://bit.ly/ward-sale">اضغط هنا</a>
      </div>`,
  });
  if (error) console.error('receipt failed', error.name);
}
