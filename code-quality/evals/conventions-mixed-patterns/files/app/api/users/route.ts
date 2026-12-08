import * as yup from 'yup';
import { db } from '@/lib/db';

const userSchema = yup.object({ name: yup.string().required(), email: yup.string().email().required() });

export async function POST(req: Request) {
  try {
    const body = await userSchema.validate(await req.json());
    const user = await db.user.create({ data: body });
    return Response.json(user);
  } catch (e: any) {
    console.log(e);
    return Response.json({ message: e.message });
  }
}
