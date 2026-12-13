'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';

export async function addToCart(productId: number, cartId: string) {
  await prisma.cartItem.create({ data: { productId, cartId, quantity: 1 } });
  revalidatePath('/cart');
}
