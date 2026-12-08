import Link from 'next/link';

export type ProductCardProps = { id: string; name: string; price: number; image: string };

export function ProductCard({ id, name, price, image }: ProductCardProps) {
  return (
    <Link href={`/products/${id}`} className="block rounded border p-2">
      <img src={image} alt={name} className="aspect-square w-full object-cover" />
      <p className="mt-2 text-sm">{name}</p>
      <p className="font-semibold">{price.toFixed(2)} EGP</p>
    </Link>
  );
}
