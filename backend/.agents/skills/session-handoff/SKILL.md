---
name: session-handoff
description: >
  Preserve or restore backend development context when
  switching sessions, coding agents or resuming
  interrupted implementation.
---

# Session Handoff

## Objective

Allow development to continue without relying
on previous conversation history.

## Mode A: Prepare Handoff

1. Inspect current Git branch and working tree.
2. Identify the active task.
3. Record completed implementation.
4. Record partially completed implementation.
5. Record relevant files.
6. Record actual verification results.
7. Record known issues and blockers.
8. Record important uncommitted changes.
9. Identify the exact next action.
10. Update STATUS.md and TASKS.md.

Do not mark unfinished work as completed.

## Mode B: Resume Work

1. Read AGENTS.md.
2. Read STATUS.md.
3. Read the relevant task in TASKS.md.
4. Inspect Git status and recent relevant commits.
5. Inspect uncommitted changes.
6. Read relevant implementation files.
7. Compare documented and actual project state.
8. Identify unfinished work.
9. Identify relevant verification requirements.
10. Continue the assigned task without restarting
    completed implementation.

## Constraints

- Do not rely on previous agent conversations.
- Preserve existing user and agent changes.
- Do not discard uncommitted work.
- Do not reread the entire repository by default.
- Do not silently reconsider accepted decisions.
- Do not store full logs or conversation transcripts.
- Do not expose credentials.

## Deliverables

- Current task.
- Verified project state.
- Remaining work.
- Known blockers.
- Relevant files.
- Exact next action.