import { z } from 'zod';
export const projectSchema = z.object({
  name: z.string().trim().min(2, 'name_too_short').max(60, 'name_too_long'),
  description: z.string().trim().max(500, 'description_too_long').optional().default(''),
});
