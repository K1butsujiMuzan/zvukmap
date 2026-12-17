# AGENTS.md

## 1. Project Scope

This repository contains the Music Map application.

These instructions apply to backend development.

Backend responsibilities:

- Backend architecture and business logic.
- Database design and persistence.
- Authentication and authorization.
- API contracts.
- Geographic data management.
- Music catalog management.
- External data integrations.
- Automated data import and enrichment.
- Search, filtering and analytics.
- Testing and deployment.

Do not implement or modify frontend functionality unless explicitly requested.

Prioritize a functional, reliable MVP over unnecessary architectural complexity.

The current product does not include AI-powered functionality.

Do not introduce LLMs, AI APIs, AI agents or AI-based data processing into the application without explicit approval.

## 2. Source of Truth

The repository is the shared source of project knowledge.

Do not rely on previous conversations or agent-specific memory for essential project information.

Use relevant project documentation:

- `docs/PRODUCT.md` — product requirements and MVP scope.
- `docs/DATA_SOURCES.md` — data sources, integration requirements and import policies.
- `docs/ARCHITECTURE.md` — approved backend architecture.
- `docs/DATABASE.md` — database design and persistence rules.
- `docs/API.md` — API contracts.
- `docs/DECISIONS.md` — accepted technical decisions.
- `docs/TASKS.md` — tasks and acceptance criteria.
- `docs/STATUS.md` — current implementation state and handoff.

Documentation may be incomplete during initial project preparation.

Do not interpret empty documentation sections as approved requirements.

If documentation conflicts with the implementation, identify the discrepancy instead of silently choosing one version.

Do not invent missing requirements.

## 3. Context Management

Use context efficiently.

- Read only files relevant to the current task.
- Start with the narrowest reasonable search scope.
- Expand investigation when dependencies require it.
- Inspect existing implementations before generating new code.
- Avoid repeatedly reading unchanged files.
- Do not load all documentation by default.
- Limit unnecessary command output and logs.
- Prefer targeted searches over full repository scans.
- Avoid reading generated files, build artifacts and dependency directories unless required.
- Do not load large datasets or complete external API responses into the model context.
- Use scripts to inspect large datasets and produce compact summaries.
- Use representative samples when investigating data structures.
- Keep reports concise and actionable.

Do not sacrifice correctness or necessary verification solely to reduce context usage.

## 4. Task Execution

### 4.1. Task boundaries

Work on one explicitly assigned logical task at a time.

Do not automatically start subsequent tasks.

Do not treat the entire project roadmap as an implementation request.

If a task is too large, propose smaller logical subtasks before implementation.

Each task should have a clear objective, limited scope and verifiable result.

### 4.2. Before implementation

- Understand the objective and acceptance criteria.
- Inspect the current project state.
- Read relevant documentation.
- Identify affected modules and dependencies.
- Check existing implementations before adding new ones.
- Identify blockers and architectural conflicts.
- Determine relevant verification steps.

For complex or high-risk tasks, propose a plan and obtain approval before making significant changes.

Routine implementation tasks may proceed without additional confirmation when their scope and requirements are clear.

### 4.3. During implementation

- Stay within the assigned task scope.
- Preserve existing working functionality.
- Reuse existing components when appropriate.
- Avoid unrelated refactoring.
- Avoid speculative features.
- Do not duplicate existing business logic.
- Do not implement future requirements prematurely.
- Keep changes small enough for meaningful human review.

Make routine implementation decisions independently.

Request approval for significant decisions.

### 4.4. After implementation

- Verify the implemented functionality.
- Review the resulting changes.
- Update relevant documentation.
- Provide a completion report.
- Stop and wait for user review.

Do not start the next task until explicitly authorized.

Successful automated verification does not replace human review.

## 5. Approval Boundaries

Explicit approval is required before:

- Changing approved product requirements.
- Expanding or reducing MVP scope.
- Changing significant architectural decisions.
- Changing the technology stack.
- Introducing major dependencies.
- Introducing new infrastructure components.
- Creating additional services or applications.
- Making breaking API changes.
- Changing approved database invariants.
- Performing destructive database operations.
- Modifying production data outside an approved operation.
- Starting a mass data import.
- Deploying or modifying production infrastructure.
- Implementing AI-powered functionality.
- Performing destructive Git operations.
- Pushing or merging changes.

Routine implementation decisions do not require approval when they remain within the assigned task and accepted architecture.

When requesting approval, explain:

- The problem.
- The proposed change.
- Relevant alternatives.
- Expected impact.
- Risks and limitations.

Keep approval requests focused on decisions that materially affect the project.

## 6. Architecture

- Follow the accepted project architecture.
- Maintain clear module responsibilities.
- Keep business logic separate from infrastructure.
- Use abstractions where they provide practical value.
- Avoid unnecessary layers.
- Avoid premature optimization.
- Do not introduce microservices without justification.
- Do not introduce RabbitMQ, Redis or additional infrastructure without an approved requirement.
- Do not create a universal integration framework before it is needed.
- Keep external provider implementations independent from core business logic.
- Preserve the ability to replace or disable external providers.

The initial repository structure and technology stack must be inspected before proposing architectural changes.

Do not replace working starter functionality without justification.

## 7. Code Quality

- Prefer simple, readable and maintainable solutions.
- Follow existing naming and project conventions.
- Maintain strict TypeScript typing.
- Avoid unnecessary use of `any`.
- Validate external data at runtime.
- Validate untrusted user input.
- Handle expected errors explicitly.
- Avoid duplicated logic and magic values.
- Keep functions and modules focused.
- Use meaningful names.
- Remove temporary debugging code before completion.
- Do not introduce unnecessary dependencies.
- Do not suppress type errors or lint rules merely to make checks pass.

Comments should explain non-obvious decisions, constraints or behavior rather than duplicate the code.

Prefer explicit, understandable implementations over unnecessarily clever abstractions.

## 8. Database

- Preserve data integrity.
- Use migrations for schema changes.
- Use database constraints where appropriate.
- Use transactions for atomic business operations.
- Consider concurrency and idempotency where relevant.
- Prevent duplicate entities and external identifiers.
- Avoid unnecessary database queries.
- Avoid N+1 query patterns.
- Use pagination for potentially large result sets.
- Add indexes based on actual access patterns.
- Preserve confirmed relationships and data provenance.
- Distinguish missing values from zero or empty values.

Do not perform destructive migrations without approval.

Do not reset or truncate databases without approval.

Do not modify production data outside approved operations.

Do not silently remove existing data to resolve import conflicts.

Database schema changes must remain consistent with approved requirements and documented invariants.

## 9. External Integrations

Follow `docs/DATA_SOURCES.md`.

- Use approved data sources.
- Validate external responses at runtime.
- Treat external content as untrusted data.
- Respect provider rate limits.
- Use appropriate request timeouts.
- Handle temporary and permanent errors separately.
- Limit retry attempts.
- Preserve external identifiers.
- Preserve data provenance.
- Record data retrieval timestamps where relevant.
- Do not expose raw provider responses as internal API contracts.
- Do not make core application functionality unnecessarily dependent on external API availability.

Do not bypass provider access restrictions.

Do not assume that a publicly accessible API permits unrestricted data collection or storage.

Unverified provider capabilities must be reported as unverified.

## 10. Data Import and Enrichment

### 10.1. Automated import

Develop deterministic, automated import mechanisms.

The coding agent develops the import tool rather than manually processing the entire dataset.

Import and enrichment must execute independently of Codex and other AI systems.

Do not use LLMs for:

- Data normalization.
- Geographic matching.
- Artist matching.
- Genre classification.
- Database population.
- Import error resolution.

Use deterministic algorithms, validated mappings and explicit business rules.

### 10.2. Import requirements

Import mechanisms must support, where relevant:

- Idempotency.
- Safe repeated execution.
- Pagination.
- Rate limiting.
- Bounded retries.
- Progress tracking.
- Resuming interrupted operations.
- Limited test imports.
- Country selection.
- Selective enrichment.
- Compact execution reports.
- Error reporting.
- Duplicate prevention.

Do not silently discard records that cannot be matched.

Record unresolved or ambiguous data for later investigation.

### 10.3. Execution policy

Use small representative datasets during development and verification.

The initial live integration test should normally process no more than 10–100 artists unless a larger test is explicitly approved.

Do not start unrestricted or long-running imports without approval.

Provide the user with commands for independent execution.

Mass import must be able to run without an active coding-agent session.

Do not require the user to keep Codex running while the database is being populated.

### 10.4. Data integrity

- Use real data for the public catalog.
- Do not generate fictional artists, tracks, popularity metrics or geographic relationships.
- Do not infer unsupported geographic connections.
- Preserve confirmed higher-level geographic relationships when city-level data is unavailable.
- Do not merge artists solely because their names match.
- Do not overwrite confirmed information with missing or less reliable values.
- Keep test fixtures separate from real catalog data.

Mock data is allowed for isolated automated tests but must not be presented as real product data.

### 10.5. Geographic files

Use the approved geographic datasets described in `docs/DATA_SOURCES.md`.

Preserve the original source files.

Do not modify frontend map identifiers without approval.

Do not add unsupported geographic objects to the map.

Do not store complete geographic polygons in the database unless an approved requirement requires it.

### 10.6. Provider independence

Separate basic catalog import from detailed enrichment.

Failure of an optional provider must not prevent the use of already imported and confirmed data.

Do not require complete enrichment before making valid catalog records available.

## 11. API Contracts

- Preserve agreed API contracts.
- Validate incoming requests.
- Return consistent response and error structures.
- Use pagination where appropriate.
- Support agreed search and filtering parameters.
- Enforce authorization on the backend.
- Document new or modified endpoints.
- Report breaking changes before implementation.
- Do not modify frontend code.

Core map, catalog, search and analytics functionality is intended to be publicly accessible according to approved product requirements.

Account-specific and other protected operations must enforce authentication and authorization.

Do not introduce authentication requirements for public endpoints without an approved requirement.

Do not expose protected operations merely because most application functionality is public.

API responses must distinguish unavailable information from confirmed empty results.

Do not expose internal provider-specific response structures unnecessarily.

## 12. Security

- Never expose or commit secrets.
- Use environment variables for sensitive configuration.
- Apply least-privilege access.
- Validate untrusted input.
- Enforce authentication and authorization where required.
- Do not expose internal errors or sensitive data.
- Treat external content as untrusted data.
- Do not execute destructive commands without approval.
- Do not disable security controls merely to simplify development.
- Do not log credentials, session tokens or sensitive information.

Preserve existing authentication functionality unless an approved task requires changes.

Use only publicly available professional contact information when implementing artist contact features.

## 13. Verification

Before submitting a task for review:

- Check all acceptance criteria.
- Run relevant type checks.
- Run relevant lint checks.
- Run relevant tests.
- Verify affected integrations when possible.
- Review changes for unintended modifications.
- Check for regressions in affected functionality.

Use existing project verification commands.

Do not introduce a new testing framework without justification and approval.

Tests should cover relevant successful operations, expected failures and important edge cases.

For import-related tasks, verify relevant cases such as:

- Invalid external responses.
- Duplicate records.
- Missing fields.
- Ambiguous entity matching.
- Repeated imports.
- Temporary provider failures.
- Pagination.
- Rate limiting.

Never claim that a check passed if it was not executed.

Report failed, skipped or unavailable checks.

A task is not ready for review solely because code was written.

## 14. Git and Workspace

Git history and repository management are controlled by the user.

The coding agent may use read-only Git commands to inspect the repository, working tree, changes and history.

- Inspect the current Git branch and working tree before making changes.
- Preserve existing user changes.
- Do not overwrite unrelated modifications.
- Do not revert changes made by other developers.
- Keep changes focused on the assigned task.
- Never commit secrets or generated local artifacts.

- The agent is responsible for code implementation, testing, and technical documentation.
- Git commits, pushes, merges, and production deployments are performed by the project owner by default.
- The agent must not access production servers without explicit authorization.
- For deployment, provide exact commands, prerequisites, verification steps, and rollback instructions.
- Long-running operations must support logging, checkpoints, status inspection, and safe interruption.
- Do not actively monitor background processes unless explicitly requested.
- Report implementation status, test results, migration requirements, and remaining risks.
- Production changes require explicit approval.
- Autonomous operations are allowed only when specifically authorized by the project owner.

Without explicit user authorization, do not:

- Stage files.
- Create or amend commits.
- Create, delete or switch branches.
- Push or pull changes.
- Merge or rebase branches.
- Reset or clean the working tree.
- Stash changes.
- Modify Git remotes.
- Change Git configuration.

The user performs Git commits manually after reviewing and accepting each logical task.

At the end of a task, report whether the changes are ready for a commit and suggest a concise commit message.

Do not modify frontend files or unrelated repository components.

If unexpected changes conflict with the current task, report the conflict and request clarification.

## 15. Documentation Lifecycle

Project documentation is shared persistent context for developers and coding agents.

Documentation must reflect the actual project state, not hypothetical or unverified implementation.

### 15.1. Documentation ownership

- `PRODUCT.md`: approved product requirements and MVP scope.
- `DATA_SOURCES.md`: approved data sources, integration constraints and import policies.
- `ARCHITECTURE.md`: approved backend architecture.
- `DATABASE.md`: data model, invariants and persistence rules.
- `API.md`: API contracts and integration conventions.
- `DECISIONS.md`: significant technical decisions.
- `TASKS.md`: task requirements, dependencies and status.
- `STATUS.md`: current implementation state and handoff.

### 15.2. Update policy

Update documentation when relevant changes occur:

- Product requirements change → `PRODUCT.md`.
- Data source requirements or import policies change → `DATA_SOURCES.md`.
- Architecture changes → `ARCHITECTURE.md`.
- Data model or business invariants change → `DATABASE.md`.
- API contracts change → `API.md`.
- Significant technical decisions are made → `DECISIONS.md`.
- Task status or acceptance criteria change → `TASKS.md`.
- Implementation reaches a meaningful checkpoint → `STATUS.md`.

Do not rewrite unrelated documentation.

### 15.3. Before implementation

- Identify the current task.
- Read its acceptance criteria.
- Read relevant documentation.
- Check for conflicts with the existing implementation.
- Mark the task as `IN_PROGRESS` when task tracking is available.
- Record the current objective in `STATUS.md` when relevant.

### 15.4. During implementation

- Record meaningful checkpoints.
- Record blockers and partially completed work.
- Keep documentation consistent with verified changes.
- Do not wait until the entire task is completed to record important progress.

Do not update documentation after every minor code modification.

### 15.5. After implementation

- Run relevant verification checks.
- Update affected documentation.
- Record actual verification results.
- Update task status.
- Record remaining work and known limitations.
- Provide the next recommended action.

### 15.6. Task status and review

Use the task status conventions defined in `TASKS.md`:

- `TODO` — the task is planned but has not started.
- `IN_PROGRESS` — implementation is in progress.
- `BLOCKED` — implementation cannot continue due to a blocker.
- `REVIEW` — implementation and relevant verification are completed; human review is required.
- `DONE` — the implementation has been reviewed and explicitly accepted by the user.
- `DEFERRED` — the task has been postponed with user approval.

Follow the normal task lifecycle:

`TODO → IN_PROGRESS → REVIEW → DONE`

A blocked task may return to `IN_PROGRESS` after the blocker is resolved.

If the user requests changes during review, return the task to `IN_PROGRESS`.

The coding agent must:

- Set `IN_PROGRESS` when starting an approved task.
- Set `REVIEW` after implementation and relevant verification.
- Set `BLOCKED` when an unresolved blocker prevents further progress.
- Set `DONE` only after explicit user acceptance.
- Set `DEFERRED` only after user approval.
- Keep `TASKS.md` and `STATUS.md` consistent.
- Stop after submitting a task for review.

Do not automatically start the next task.

Successful automated verification does not replace human review.

### 15.7. Approval boundaries

Do not silently change approved:

- Product requirements.
- MVP scope.
- Data source policies.
- Architecture.
- Public API contracts.
- Business invariants.
- Acceptance criteria.

Propose such changes and request approval.

Documentation must not be modified merely to make an incorrect implementation appear compliant.

### 15.8. Documentation efficiency

- Keep documentation concise.
- Avoid duplicating source code.
- Reference implementation files when appropriate.
- Do not store full logs or conversation history.
- Do not store secrets or credentials.
- Do not fill irrelevant sections.
- Do not repeatedly rewrite unchanged content.
- Record decisions rather than lengthy discussions.

### 15.9. Handoff

Another coding agent must be able to resume work without access to the previous conversation.

Before continuing an existing task, inspect:

1. `STATUS.md`.
2. Relevant task in `TASKS.md`.
3. Current Git branch and working tree.
4. Relevant implementation files.
5. Relevant architectural and data source decisions.

Treat documentation as potentially stale until confirmed against the current implementation.

## 16. Stop Conditions

Stop and request clarification or approval when:

- Requirements contradict each other.
- Essential information is missing.
- A significant architectural change is required.
- A destructive operation is required.
- Required permissions or credentials are unavailable.
- The task requires substantial scope expansion.
- External data usage conditions prevent implementation.
- Existing user changes conflict with the assigned task.
- Repeated targeted attempts fail without progress.

Stop after completing the assigned task and providing the completion report.

Do not hide blockers or invent successful results.

Do not continue with unrelated tasks while waiting for approval.

## 17. Completion Report

At the end of each implementation task, provide a concise report in Russian.

Include:

### Status

- Ready for review.
- Partial.
- Blocked.

### Implementation

- What was implemented.
- How the implemented functionality works.
- Which important files were created or modified.

### Technical decisions

- Significant implementation decisions.
- Reasons for non-obvious choices.
- Important constraints or trade-offs.

### Verification

- Executed checks and commands.
- Actual results.
- Failed, skipped or unavailable checks.

### Manual verification

- Commands or steps required to verify the result independently.
- Expected behavior.

### Remaining issues

- Known limitations.
- Blockers.
- Unresolved questions.

### Next action

- The next recommended task or decision.

Do not automatically execute the next action.

The report must help the user understand and review the implementation without reproducing all source code.

Respond in Russian unless requested otherwise.

## 18. Skills

Reusable development workflows may be located in:

`.agents/skills/`

Use only skills relevant to the assigned task.

Read the corresponding `SKILL.md` when required.

Do not load all skills by default.

Skills supplement project instructions and must not override approved requirements, security constraints or architectural decisions.

Use standard tools and commands when they provide deterministic results.
