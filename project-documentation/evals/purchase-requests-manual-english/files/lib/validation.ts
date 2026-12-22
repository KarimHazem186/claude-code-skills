import { z } from 'zod';

export const QUOTE_REQUIRED_ABOVE_EGP = 50_000;

export const requestSchema = z.object({
  title: z.string().min(5, 'errors.titleShort').max(120),
  justification: z.string().min(20, 'errors.justificationShort'),
  neededBy: z.coerce.date(),
  lines: z.array(z.object({ item: z.string().min(2), qty: z.number().int().positive(), unitPriceEgp: z.number().positive() })).min(1, 'errors.noLines'),
  quotationFile: z.string().optional(),
}).refine((r) => r.lines.reduce((s, l) => s + l.qty * l.unitPriceEgp, 0) <= QUOTE_REQUIRED_ABOVE_EGP || !!r.quotationFile, {
  message: 'errors.quoteRequired',
});
