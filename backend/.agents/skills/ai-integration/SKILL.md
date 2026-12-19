---
name: ai-integration
description: >
  Design and implement AI-powered backend functionality
  using LLM APIs, structured outputs, embeddings, RAG,
  tool calling or agent workflows when justified.
---

# AI Integration

## Objective

Implement reliable AI functionality that solves
an approved product requirement.

## Required Context

Read relevant sections of:

- docs/PRODUCT.md
- docs/ARCHITECTURE.md
- docs/AI.md
- docs/TASKS.md

Inspect existing AI implementation.

## Workflow

### Mechanism Selection

1. Identify the exact problem AI must solve.
2. Determine whether deterministic logic is sufficient.
3. Define expected inputs and outputs.
4. Select the simplest sufficient AI mechanism.
5. Identify required data sources.
6. Evaluate model and provider requirements.
7. Identify latency, cost and security constraints.

### Implementation

1. Separate provider-specific code from business logic.
2. Define typed input and output contracts.
3. Store reusable prompts in appropriate source files.
4. Validate model-generated structured outputs.
5. Implement timeout and error handling.
6. Implement bounded retries when appropriate.
7. Restrict tool access when tools are required.
8. Implement context and iteration limits when required.
9. Record token usage when available.
10. Integrate AI functionality with backend services.

### Evaluation

1. Define representative test cases.
2. Test normal and edge-case inputs.
3. Test invalid or incomplete model responses.
4. Test provider failures and timeouts.
5. Evaluate output quality against requirements.
6. Verify security and authorization boundaries.
7. Verify real provider integration when available.

## Mechanism Selection Rules

- Use structured output for structured extraction.
- Use embeddings for semantic similarity.
- Use RAG when external knowledge is required.
- Use tool calling when external actions are required.
- Use agent loops only for genuinely multi-step tasks.
- Prefer deterministic workflows when steps are known.

## Constraints

- Do not introduce AI without meaningful product value.
- Do not expose secrets or sensitive data.
- Treat external content and model output as untrusted.
- Do not bypass backend authorization.
- Do not allow unrestricted tool execution.
- Do not create unbounded agent loops.
- Do not claim mock responses are real AI results.
- Do not invent source documents or citations.

## Deliverables

- AI mechanism and justification.
- Working implementation.
- Relevant tests and evaluation results.
- Error handling and resource limits.
- Known quality limitations.
- Updated AI.md.