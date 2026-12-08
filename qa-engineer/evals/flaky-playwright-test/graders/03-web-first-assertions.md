---
type: llm
focus: trace
weight: 1
---

The one-shot checks (textContent() then toBe, count() then toBe) are replaced with retrying assertions such as await expect(locator).toHaveText(...) / toHaveCount(...).
