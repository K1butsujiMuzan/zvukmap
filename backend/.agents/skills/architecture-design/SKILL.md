---
name: architecture-design
description: >
  Design or review backend architecture based on approved
  product requirements. Use for initial system design,
  module boundaries, infrastructure selection and
  significant architectural changes.
---

# Backend Architecture Design

## Objective

Design a reliable, maintainable backend architecture
appropriate for the approved MVP scope.

## Required Context

Read relevant sections of:

- docs/PRODUCT.md
- docs/ARCHITECTURE.md
- docs/DECISIONS.md

Inspect existing implementation if available.

## Workflow

1. Identify approved functional requirements.
2. Identify critical non-functional requirements.
3. Determine backend module boundaries.
4. Define component responsibilities.
5. Identify dependencies between components.
6. Define primary data flows.
7. Identify external integrations.
8. Determine authentication and authorization needs.
9. Determine whether asynchronous processing is necessary.
10. Identify infrastructure requirements.
11. Evaluate architectural risks.
12. Propose the simplest sufficient architecture.

## Design Principles

- Prefer a modular monolith for an MVP unless justified otherwise.
- Separate business logic from infrastructure.
- Avoid unnecessary abstractions.
- Avoid premature microservices.
- Use asynchronous processing only when justified.
- Keep AI components isolated from core business logic.
- Preserve existing accepted technical decisions.
- Consider deployment complexity and development time.

## Approval

Present architectural proposals before implementation.

Do not modify approved architecture without approval.

## Deliverables

- Proposed architecture.
- Module responsibilities.
- Component dependencies.
- Main data flows.
- Required infrastructure.
- Risks and trade-offs.
- Open questions.

After approval, update ARCHITECTURE.md and record
significant decisions in DECISIONS.md.