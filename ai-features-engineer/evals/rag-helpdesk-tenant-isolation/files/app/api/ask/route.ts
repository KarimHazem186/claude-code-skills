import { supabaseAdmin } from '@/lib/supabase/admin';

// TODO: answer questions from the company's documents with AI
export async function POST(req: Request) {
  const { question, companyId } = await req.json();
  const { data: docs } = await supabaseAdmin.from('company_documents').select('title, body').eq('company_id', companyId);
  return Response.json({ answer: 'coming soon', docs: docs?.length ?? 0, question });
}
