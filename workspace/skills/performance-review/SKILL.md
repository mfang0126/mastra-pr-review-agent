---
name: performance-review
description: Review changed code for meaningful performance regressions and resource risks.
---

# Performance Review

Flag meaningful regressions and resource risks introduced by the PR.

- N+1 queries, unbounded scans, missing indexes, and oversized payloads.
- Blocking I/O in async paths, repeated network calls, and missing caching where it changes cost materially.
- Memory leaks, unbounded concurrency, missing timeouts, and resource exhaustion.
- Algorithmic regressions that matter for the expected input size.

Include a realistic workload or trigger for each finding.
