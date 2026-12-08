import { z } from 'zod';

export const AddressSchema = z.object({
  governorate: z.string().min(2),
  city: z.string().min(2),
  street: z.string().min(3),
  phone: z.string().regex(/^01[0125][0-9]{8}$/),
});
export type Address = z.infer<typeof AddressSchema>;
