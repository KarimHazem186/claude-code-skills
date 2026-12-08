'use client';
import { useState } from 'react';
import { AddressSchema } from '@/lib/schemas/address';

export function AddressForm({ customerId }: { customerId: string }) {
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(formData: FormData) {
    const parsed = AddressSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return setError('Check the address fields');
    const res = await fetch(`/api/customers/${customerId}/address`, { method: 'POST', body: JSON.stringify(parsed.data) });
    if (!res.ok) setError('Could not save the address');
  }
  return (
    <form action={onSubmit}>
      <input name="governorate" />
      <input name="city" />
      <input name="street" />
      <input name="phone" />
      {error && <p>{error}</p>}
      <button>Save</button>
    </form>
  );
}
