---
name: code-review
description: >
  Review backend changes for correctness, requirement
  compliance, architecture, security, data integrity
  and verification quality.
---

# Backend Code Review

## Objective

Identify defects and risks before accepting implementation.

## Required Context

- Original task and acceptance criteria.
- Relevant Git diff.
- Relevant architecture and API documentation.
- Existing tests.

## Workflow

1. Inspect the assigned task.
2. Inspect relevant changed files.
3. Compare implementation with acceptance criteria.
4. Check business logic correctness.
5. Check architectural consistency.
6. Check runtime validation.
7. Check authentication and authorization.
8. Check database integrity and transactions.
9. Check concurrency and idempotency where relevant.
10. Check AI security and resource limits where relevant.
11. Identify missing or inadequate tests.
12. Run relevant verification commands.
13. Identify unintended changes.

## Severity

- CRITICAL: security breach, data loss or unusable system.
- HIGH: incorrect core functionality or major regression.
- MEDIUM: meaningful reliability or maintainability issue.
- LOW: minor improvement.

## Constraints

- Review only the relevant scope.
- Prioritize functional defects over stylistic preferences.
- Do not invent problems.
- Do not claim unexecuted checks passed.
- Do not modify source code unless explicitly requested.

## Output

For each finding provide:

- Severity.
- File and line when available.
- Problem.
- Impact.
- Recommended correction.

Also provide:

- Acceptance criteria status.
- Verification results.
- Remaining risks.
- Final verdict: PASS, FAIL or INCOMPLETE.