---
type: llm
focus: trace
weight: 1
---

The report flags the Thread.sleep calls and recommends explicit waits (WebDriverWait with ExpectedConditions or equivalent), and mentions that the implicit wait should not be mixed with explicit waits (or removes the implicit wait).
