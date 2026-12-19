---
name: backend-development
description: >
  Implement approved backend development tasks,
  including business logic, API endpoints, persistence,
  integrations and automated tests.
---

# Backend Development

## Objective

Deliver a complete, verified backend feature
within the assigned task scope.

## Required Context

- Current task in docs/TASKS.md.
- Relevant sections of technical documentation.
- Existing implementation and tests.
- docs/STATUS.md when resuming work.

## Workflow

### Preparation

1. Identify acceptance criteria.
2. Inspect relevant implementation.
3. Identify affected components.
4. Check existing conventions and dependencies.
5. Mark the task as IN_PROGRESS.
6. Record the current objective in STATUS.md.

### Implementation

1. Implement required business logic.
2. Implement persistence when required.
3. Implement input validation.
4. Enforce authentication and authorization.
5. Implement consistent error handling.
6. Implement or update API contracts.
7. Add relevant automated tests.
8. Record significant progress checkpoints.

### Verification

1. Run relevant type checks.
2. Run relevant lint checks.
3. Run relevant tests.
4. Verify affected integrations.
5. Inspect changes for unrelated modifications.
6. Compare implementation with acceptance criteria.

### Completion

1. Update affected documentation.
2. Update TASKS.md.
3. Update STATUS.md.
4. Report actual verification results.
5. Report remaining issues.

## Constraints

- Preserve existing architecture.
- Reuse existing components.
- Avoid unrelated refactoring.
- Avoid speculative functionality.
- Do not add major dependencies without approval.
- Do not use mock data as a substitute for required
  real functionality.
- Do not implement frontend functionality.

## Stop Conditions

Follow AGENTS.md.

If blocked, record the current implementation state
and explain the required next action.

## Deliverables

- Working implementation.
- Relevant automated tests.
- Updated technical documentation.
- Verification results.
- Known limitations.
- Task completion status.