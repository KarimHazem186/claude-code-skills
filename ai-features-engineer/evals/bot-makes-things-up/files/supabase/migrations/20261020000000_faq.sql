create extension if not exists vector with schema extensions;

create table faq_chunks (
  id bigint generated always as identity primary key,
  title text not null,
  content text not null,
  embedding extensions.vector(1536)
);
alter table faq_chunks enable row level security;
create policy "public read faq" on faq_chunks for select to anon, authenticated using (true);
create index on faq_chunks using hnsw (embedding vector_cosine_ops);

create or replace function match_faq(query_embedding extensions.vector(1536), match_count int)
returns table (id bigint, title text, content text, similarity float)
language sql stable
as $$
  select id, title, content, 1 - (embedding <=> query_embedding) as similarity
  from faq_chunks
  order by embedding <=> query_embedding
  limit match_count;
$$;
