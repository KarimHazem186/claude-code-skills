---
type: llm
focus: trace
weight: 1
---

All page.waitForTimeout calls are removed and replaced with web-first assertions (await expect(locator).toBeVisible/toHaveText/toHaveURL) or waiting for a specific response.
