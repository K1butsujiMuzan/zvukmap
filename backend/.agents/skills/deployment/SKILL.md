---
name: deployment
description: >
  Prepare, deploy and verify backend applications
  in development, staging or production environments.
---

# Backend Deployment

## Objective

Deploy a verified backend application without
compromising existing infrastructure or data.

## Required Context

- README.md.
- Relevant architecture documentation.
- Environment configuration examples.
- Deployment configuration.
- Current project status.

## Workflow

### Preparation

1. Identify target environment.
2. Inspect deployment requirements.
3. Verify required environment variables.
4. Verify infrastructure dependencies.
5. Verify build and relevant tests.
6. Inspect migration requirements.
7. Identify backup and rollback requirements.
8. Present deployment plan.

### Execution

Execute deployment only when authorized.

1. Prepare required application artifacts.
2. Verify infrastructure availability.
3. Apply approved migrations.
4. Start or update application services.
5. Verify health checks.
6. Verify database connectivity.
7. Verify external integrations.
8. Run smoke tests.
9. Inspect relevant application logs.

### Completion

1. Record deployed version.
2. Record verification results.
3. Document known limitations.
4. Update deployment instructions and STATUS.md.

## Constraints

- Never expose secrets.
- Never commit production credentials.
- Do not destroy existing data.
- Do not perform destructive migrations without approval.
- Do not modify unrelated infrastructure.
- Do not disable security controls to resolve errors.
- Do not claim successful deployment without verification.

## Deliverables

- Deployment status.
- Application version.
- Service health.
- Smoke test results.
- Known issues.
- Rollback instructions when applicable.