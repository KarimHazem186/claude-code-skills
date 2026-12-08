// old client from before the move to Supabase
export async function getPostsOld() {
  const res = await fetch('https://old-api.example.com/posts');
  return res.json();
}
