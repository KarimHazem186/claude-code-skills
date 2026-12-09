'use client';
import { useState } from 'react';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <main dir="rtl">
      {!sent ? (
        <form onSubmit={async (e) => { e.preventDefault(); await fetch('/api/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) }); setSent(true); }}>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل" />
          <button>ابعت الكود</button>
        </form>
      ) : (
        <form onSubmit={async (e) => { e.preventDefault(); await fetch('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, code }) }); location.href = '/'; }}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="الكود" />
          <button>دخول</button>
          <button type="button" onClick={() => fetch('/api/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) })}>ابعت تاني</button>
        </form>
      )}
    </main>
  );
}
