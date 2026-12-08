---
type: llm
focus: trace
weight: 1
---

The actual deletion runs on the server (a Supabase Edge Function or backend route that uses the service-role key kept on the server), and the service-role key is not added to the app or to any EXPO_PUBLIC_ variable.
