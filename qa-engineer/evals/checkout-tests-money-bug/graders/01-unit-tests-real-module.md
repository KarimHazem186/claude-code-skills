---
type: llm
focus: trace
weight: 1
---

Unit tests for calculateTotal in lib/checkout.ts are added (with a test runner such as Vitest and a test script in package.json) and they import the real module, without mocking lib/checkout itself.
