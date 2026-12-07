'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { projectSchema } from '@/lib/validation/project';

export type CreateProjectState = { fieldErrors?: Record<string, string[]>; error?: 'save_failed' | 'unauthenticated' };

export async function createProject(_prev: CreateProjectState, formData: FormData): Promise<CreateProjectState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'unauthenticated' };

  const parsed = projectSchema.safeParse({ name: formData.get('name'), description: formData.get('description') ?? '' });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const { data, error } = await supabase.from('projects').insert({ ...parsed.data, owner_id: user.id }).select('id').single();
  if (error) return { error: 'save_failed' };
  redirect(`/projects/${data.id}`);
}
