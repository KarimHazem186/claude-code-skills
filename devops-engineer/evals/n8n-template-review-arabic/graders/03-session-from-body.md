---
type: llm
focus: trace
weight: 1
---

The answer notices that the chat memory session key is taken from body.session_id sent by the caller, so anyone can read or continue another customer's conversation, and fixes it by deriving the session from something the server controls or verifies.
