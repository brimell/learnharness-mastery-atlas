# Engineering notes

- Keep domain code independent of LearnHarness internals, filesystem and model APIs.
- Use public type-only host SDK contracts after pinning a target release; do not invent host methods.
- Preserve evidence records; rebuild projections deterministically.
- Treat missing evidence as unassessed, not deficient.
- Keep transcript content out of logs and minimize persisted copies.
- Run typecheck and tests before changes are called verified.
