---
name: security-review
description: Review changed code for concrete security vulnerabilities and unsafe data flows.
---

# Security Review

Look for vulnerabilities introduced by the PR, not generic security advice.

- Injection: SQL, shell, template, HTML, prompt, and log injection.
- Authentication and authorization bypasses, insecure defaults, and missing tenant checks.
- Secrets, tokens, credentials, sensitive data exposure, and unsafe logging.
- Path traversal, SSRF, open redirects, unsafe deserialization, weak randomness, and insecure crypto.
- Missing validation, rate limits, resource bounds, or output encoding.

Only report a security finding when the trigger and impact are explainable from the diff/context.
