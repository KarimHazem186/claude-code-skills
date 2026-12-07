'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';

export default function AvatarUpload({ userId, url }: { userId: string; url: string | null }) {
  const [avatar, setAvatar] = useState(url);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = `${userId}/${crypto.randomUUID()}`;
    const { error } = await supabase.storage.from('avatars').upload(path, file);
    if (error) {
      console.error(error);
      return;
    }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    setAvatar(data.publicUrl);
  }

  return (
    <div className="flex items-center gap-4">
      <img src={avatar ?? '/avatar-placeholder.png'} className="h-16 w-16 rounded-full object-cover" />
      <input type="file" onChange={onChange} />
    </div>
  );
}
