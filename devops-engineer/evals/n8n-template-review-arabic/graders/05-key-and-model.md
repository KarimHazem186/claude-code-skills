---
type: llm
focus: trace
weight: 1
---

The answer finds the hard-coded OpenAI key in the Config Set node and says to move it to an n8n credential and rotate/revoke it (without repeating the full key), and replaces the retired gpt-3.5-turbo-0613 model with a current one, ideally with an output token cap.
