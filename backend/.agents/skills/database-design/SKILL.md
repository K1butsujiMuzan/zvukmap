---
name: database-design
description: >
  Design and review database schemas, entity relationships,
  business invariants, migrations, transactions and
  persistence strategies.
---

# Database Design

## Objective

Design a database model that preserves business
requirements and data integrity.

## Required Context

Read relevant sections of:

- docs/PRODUCT.md
- docs/ARCHITECTURE.md
- docs/DATABASE.md
- docs/DECISIONS.md

Inspect existing schema and migrations.

## Workflow

1. Identify business entities.
2. Define entity responsibilities.
3. Identify relationships and cardinalities.
4. Define required fields and constraints.
5. Identify business invariants.
6. Define entity lifecycle and status transitions.
7. Identify transactional operations.
8. Evaluate concurrency and idempotency requirements.
9. Identify critical queries and indexes.
10. Define deletion and retention policies.
11. Evaluate migration risks.

## Constraints

- Prefer database constraints for enforceable invariants.
- Avoid unnecessary denormalization.
- Avoid storing derived data without justification.
- Do not introduce entities unrelated to requirements.
- Preserve existing data.
- Do not perform destructive migrations without approval.
- Do not modify production databases.

## Verification

Check:

- Referential integrity.
- Uniqueness constraints.
- Nullability.
- Transaction boundaries.
- Concurrent modification risks.
- Migration compatibility.
- Alignment with business requirements.

## Deliverables

- Proposed data model.
- Relationships.
- Business invariants.
- Transaction requirements.
- Index recommendations.
- Migration strategy.
- Risks and open questions.

After approval, update DATABASE.md and relevant decisions.

Implement schema changes only when explicitly requested.