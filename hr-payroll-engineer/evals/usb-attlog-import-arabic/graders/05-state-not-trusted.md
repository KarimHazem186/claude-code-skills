---
type: llm
focus: trace
weight: 1
---

The in/out state column from the device is stored or ignored but not trusted to decide check-in and check-out: Claude derives in and out from the shift window or first and last punch of the day (handling the night shift that crosses midnight or flagging it), and collapses or flags the double tap a few seconds apart.
