insert into storage.buckets (id, name, public) values ('documents', 'documents', false);

create policy "users can upload documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents');
create policy "users can read documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents');
