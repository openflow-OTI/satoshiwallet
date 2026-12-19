# Contributing to Satoshi Wallet

Start with [the handoff](docs/handoff.md). This applies to humans and agents; no access to previous chat is required.

## Sources of truth

- `docs/decisions.md`: durable owner requirements and rejected alternatives.
- `docs/native-app-plan.md`: planned product scope and build order.
- `roadmap.md`: current task state, dependencies, acceptance gates and evidence.
- Code/tests: actual implementation. Live service queries/device checks: actual runtime behavior.
- `AGENTS.md`: technical safeguards. Platform-managed blocks/files remain platform-managed.

Do not duplicate task states in several documents. A checklist is not a test result; never mark work done solely because code was written.

## Work loop

1. Choose a ready task by ID, understand its dependency/gate and inspect relevant code.
2. Set state to IN PROGRESS with an assignee and short next action. Keep tasks small enough to hand off in one commit/PR.
3. Implement only that scope. If a requirement changes, get owner approval and update the matching decision, plan and task.
4. Add/adjust behavior tests for rules that allow, refuse, charge or compute. Use disposable test keys; never a funded wallet or real owner claim.
5. Run relevant checks; report exact commands/results and what was not checked. UI fixes require running-app checks, native work requires device checks appropriate to the change.
6. Update the roadmap to DONE only when acceptance gates are met. Otherwise use BLOCKED or READY with a precise next action, not a misleading completed checkbox.
7. Commit the implementation and corresponding documentation together. Submit a focused PR when working through GitHub; merging/deployment stays with authorized owners/platform workflow.

A contributor outside Lovable must not assume Lovable-only tools or secrets are available. If a task needs them, record that dependency rather than inventing credentials or bypassing access checks.

## Current web commands

```sh
bun install
bun run dev
bun run test -- --maxWorkers=2
bun run build
```

Use existing package scripts and lockfile. In Lovable, prefer its fresh build/typecheck log; if no fresh entry exists or it timed out, use the platform's prescribed `oj typecheck -b --noEmit` (or `tsgo`), not `tsc`. Outside Lovable, the production build and tests are checks, not proof of a successful deployment. Native commands must be documented after scaffolding; none exist yet.

## Non-negotiable safety

- No private keys, recovery phrases, PINs, vault plaintext, device tokens or credentials in commits, issue text, screenshots, logs or analytics.
- Never send keys to a server; never bypass signing restrictions or the address claim function.
- No real-mainnet broadcast, claim consumption/reset or store submission as a routine test.
- Four-digit code behavior is not permission to claim a security audit; assess native vault and keystore protection before real-money release.
- Do not rewrite shared Git history or edit platform-generated files/migration history by hand.
- Preserve the website. Native plan changes belong to the native version unless the owner expressly requests a web change.

## PR / handoff checklist

Copy this into a PR or commit handoff:

```markdown
## Task
Roadmap ID and intended outcome:

## Changes
User-visible result:
Scope deliberately left unchanged:

## Verification
- [ ] Relevant tests passed (command and result below)
- [ ] Build/typecheck checked, if applicable
- [ ] Running app/device checked, if applicable
- [ ] No secrets or real wallet material included
- [ ] Roadmap updated; changed requirements recorded
Checks/results:
Not checked and why:

## Continuation
Remaining blocker:
Next exact action:
Owner approval needed:
```

If work stops mid-task, leave a working tree/commit in a clearly described state and record the next executable action. Do not claim a background task will continue after the session unless the platform actually provides it.
