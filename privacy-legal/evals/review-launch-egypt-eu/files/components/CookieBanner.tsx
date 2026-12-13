'use client';
import { useEffect, useState } from 'react';

export function CookieBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(!localStorage.getItem('cookies-ok')), []);
  if (!show) return null;
  return (
    <div className="fixed bottom-0 inset-x-0 bg-black text-white p-4 flex justify-between">
      <p>We use cookies to improve your experience. By continuing to browse you agree to our use of cookies.</p>
      <button onClick={() => { localStorage.setItem('cookies-ok', '1'); setShow(false); }}>Accept</button>
    </div>
  );
}
