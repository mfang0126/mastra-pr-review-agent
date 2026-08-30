# Performance Checklist

- Are loops, retries, and pagination bounded?
- Are network and database calls batched or deduplicated?
- Are timeouts and cancellation preserved?
- Does the change add work on a hot path or startup path?
