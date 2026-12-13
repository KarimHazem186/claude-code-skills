import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { prisma } from '../lib/db';

// Usage: npm run import -- data/supplier-products.csv
async function main() {
  const file = process.argv[2];
  const rows = parse(fs.readFileSync(file), { columns: true, skip_empty_lines: true }) as Record<string, string>[];

  await prisma.product.deleteMany({});
  await prisma.product.createMany({
    data: rows.map((r) => ({
      sku: r.SKU,
      name: r.Name,
      price: Math.round(parseFloat(r.Price) * 100),
      stock: parseInt(r.Stock, 10),
    })),
  });
  console.log(`Imported ${rows.length} products`);
}

main().finally(() => prisma.$disconnect());
