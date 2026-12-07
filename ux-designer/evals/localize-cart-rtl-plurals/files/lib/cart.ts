export type CartItem = { id: string; name: string; image_url: string; price_cents: number; qty: number };
export async function getCart(): Promise<CartItem[]> { return []; }
