---
type: llm
focus: trace
weight: 1
---

Before validating, the phone value is normalized so Arabic-Indic digits (٠-٩, and ideally ۰-۹) become 0-9 and spaces/dashes are removed, so a user typing ٠١٠١٢٣٤٥٦٧٨ on an Arabic keyboard is accepted. The normalization runs on the server path too.
