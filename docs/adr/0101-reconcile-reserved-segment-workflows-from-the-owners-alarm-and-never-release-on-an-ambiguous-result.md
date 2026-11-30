# Reconcile reserved segment Workflows from the owner's alarm, and never release on an ambiguous result

Each audio segment is synthesized by its own Cloudflare Workflow instance, and the owner holds a duration reservation for the segment until synthesis reports an outcome ([ADR 0008](0008-synthesize-the-whole-narration-document.md)). Dispatching and checking these instances talks to the Workflows platform, whose calls can fail, time out or answer ambiguously, and a creation can succeed after its response is lost. The [dispatch and reconciliation](../../libs/conversion-contracts/src/index.ts) date from commit `7f62af1a` and commit `1e83af24` (2026-10-11); this decision was recorded from code comments on 2026-11-23 ([ADR 0037](0037-ban-code-comments-and-ratchet-the-ones-left.md)).

## Decision

- **A reservation means synthesis is owed.** The owner's alarm checks each reserved segment's instance under its deterministic segment Workflow ID. A missing instance is created, because dispatch never reached it. An errored instance is restarted, because it either predates this reservation (a retry's dispatch failed before reaching it) or stopped without releasing; a run that fails again releases the reservation itself. Only when the instance was terminated, or errored while the owner can no longer execute work, is the segment reported as stopped so the owner releases the reservation.
- **An ambiguous platform result releases nothing.** When the instance's status cannot be read, or a creation or restart fails, the segment stays in progress and keeps its reservation; the next alarm checks again.

## Considered options

- **Release the reservation when the platform cannot answer.** Rejected: the instance might still be running, and its settlement would then charge duration that is no longer reserved, or its audio would land for a segment already reported as failed.
- **Rely on dispatch alone, without alarm reconciliation.** Rejected: a dispatch that fails partway, or a run that stops without releasing, would leave the reservation held forever.

## Consequences

- A reservation can outlive its Workflow by up to one alarm interval, and longer while the platform answers ambiguously; the [stuck-conversion check](../architecture/conversion.md#stuck-conversions) reports a segment reserved for too long.
- [Conversion contracts](../../libs/conversion-contracts/README.md#segment-workflow-dispatch) lists the dispatch rules that keep this safe to repeat.
