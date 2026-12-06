import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function GET() {
  const { data } = await supabaseAdmin.auth.admin.listUsers()
  return NextResponse.json({ users: data.users })
}
