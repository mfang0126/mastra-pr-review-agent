# Style Review Checklist

- Keep control flow understandable and avoid duplicated business rules.
- Validate external input at the boundary and preserve useful error context.
- Prefer bounded work, explicit limits, and cancellation for network or filesystem operations.
- Check tests for the changed behavior, including failure and boundary cases.
