---
name: api-contract
description: >
  Design, document and verify backend API contracts
  for frontend and external application integration.
---

# API Contract

## Objective

Provide consistent, accurate and usable API contracts.

## Required Context

- docs/API.md
- Relevant product requirements.
- Existing controllers and DTOs.
- Authentication configuration.
- OpenAPI specification when available.

## Workflow

1. Identify the required business operation.
2. Define HTTP method and endpoint path.
3. Define authentication requirements.
4. Define authorization requirements.
5. Define request parameters and body.
6. Define response structure.
7. Define validation rules.
8. Define expected error responses.
9. Define pagination or asynchronous behavior if needed.
10. Verify consistency with existing API conventions.
11. Update OpenAPI documentation and API.md.
12. Verify actual implementation against the contract.

## Constraints

- Preserve existing agreed contracts.
- Do not introduce breaking changes without approval.
- Do not expose internal database models unnecessarily.
- Do not expose sensitive information.
- Do not document unimplemented endpoints as working.
- Do not implement frontend code.

## Deliverables

- Endpoint definitions.
- Request and response schemas.
- Authentication requirements.
- Error responses.
- Integration notes.
- Implementation status.