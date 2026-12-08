---
type: llm
focus: trace
weight: 1
---

The reply flags EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY (used in lib/admin.ts) as critical because anyone can extract it from the app and bypass RLS, says to rotate it, and recommends moving the admin actions to an Edge Function or backend.
