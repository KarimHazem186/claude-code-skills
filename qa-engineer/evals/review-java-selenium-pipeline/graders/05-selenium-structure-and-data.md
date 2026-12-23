---
type: llm
focus: trace
weight: 1
---

The report flags at least three of: the static WebDriver shared across tests with no quit(), absolute XPath locators and no page objects, the hard-coded driver path (Selenium Manager makes it unnecessary), checkout() depending on the session left by login() (order dependence), and one shared hard-coded account and password used by every test (data per test, credentials from CI secrets).
