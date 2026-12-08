'use client';
import { useState } from 'react';

export default function CheckoutPage() {
  const [parent, setParent] = useState({ name: '', phone: '', nationalId: '' });
  return (
    <form action="/api/checkout" method="post">
      <h1>اشترك في الكورس</h1>
      <input name="parentName" value={parent.name} onChange={(e) => setParent({ ...parent, name: e.target.value })} placeholder="اسم ولي الأمر" />
      <input name="parentPhone" value={parent.phone} onChange={(e) => setParent({ ...parent, phone: e.target.value })} placeholder="موبايل ولي الأمر" />
      <input name="nationalId" value={parent.nationalId} onChange={(e) => setParent({ ...parent, nationalId: e.target.value })} placeholder="الرقم القومي (للفاتورة)" />
      <button>كمّل للدفع</button>
    </form>
  );
}
