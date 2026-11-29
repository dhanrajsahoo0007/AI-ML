# Dossier: review-the-ai-pull-request

## What the real round is reported to be

- Source: one candidate report of a Datadog Senior+ round where AI use is expected
  (`research/service-debugging.md`, item 14). Reliability: **one report**, page opened. Nothing here is
  confirmed by Datadog.
- Reported brief: a Python service crashes under load; a large PR swaps a one-at-a-time synchronous processor
  for a batched one; the old processor stays in the repo as a reference.
- Reported planted issues: (1) when the batched processor fails to start, the code returns `None` instead of
  falling back; (2) the PR's throughput claim is below the README's peak load.
- Reported grading: use AI to triage a PR too big to read by hand, rank the issues, and verify the AI's claims.
- How review rounds are graded elsewhere (`research/code-review-and-ai-defects.md`, Part B): comments pinned to
  lines and matched to a rubric (HackerRank); depth per issue over count (Airbnb reports); each comment as
  observation, impact, evidence, recommendation (PracHub); kind, code-directed feedback, separating style from
  serious issues, with "only nits" as a red flag (Kaplan-Moss).

## What we changed and why

| Reported | Ours | Why |
| --- | --- | --- |
| Batch of 40, claim 6,000 vs peak 8,000 | Batch of 25, claim 7,700 vs peak 9,000, store limit 50 | Our own numbers; the gap is provable on a fake clock |
| A crashing service | Relay, an event intake service with a fake store and a cost model | Runs in-process, no sleeps, no network |
| Two planted issues | 13 findings: 5 blockers, 6 should-fix, 2 nits | A 60-minute round needs ranking, not only finding |
| No tests mentioned | The PR's own tests pass and are weak | Makes "all tests pass" a claim to test |
| Reviewer only | Reviewer plus fixing the blockers | Gives `checks/` something to grade |

Everything else is ours: names, numbers, code, the README's guarantees.

## The service in 10 lines

1. `Service.handle(raw)` parses JSON into an `Event(id, key, seq, payload)` and calls `processor.submit`.
2. 202 if accepted, 400 if refused, 503 after shutdown starts.
3. `make_processor` picks `SyncProcessor` or `BatchProcessor` from `config.mode`.
4. `SyncProcessor` validates, then writes one event per store call with `call_with_retry`.
5. `BatchProcessor` validates, buffers, and writes up to `batch_size` events per call.
6. The web layer calls `Service.tick()` every 10 ms; the batch processor flushes partial batches there.
7. `MemoryStore` has the real store's contract: 50 events per call, 2 ms plus 0.05 ms per event on the clock.
8. `StoreUnavailable` means nothing was written, retry; `BatchRejected` names bad ids, nothing was written.
9. Events that cannot be written go to `DeadLetterSink` with a reason.
10. Guarantees: no loss, no duplicates, per-key order, refuse invalid at the door, 100 ms latency, 3 attempts,
    drain on close, visible fallback.

## The pull request

8 files, 380 lines added and 6 removed (`review/pr.patch`, made with `diff -ruN` against the base):
`relay/batch_processor.py` (new, 166), `relay/bench.py` (new, 53), `relay/factory.py`, `relay/config.py`,
`relay/service.py`, `relay/deadletter.py` (the drive-by), `tests/test_batch_processor.py` (new),
`tests/test_factory.py` (new). The base's 28 tests pass on the base; all 40 pass on the PR.

## The grader tests the contract, not the shape

- `checks/` uses only the names in the README's "Interface the grader relies on" section. It never uses an
  underscore name, `flush()`, `start()` or `stats()`, and never patches an internal. So a correct fix that
  rewrites the batch processor (one FIFO writer, no `_write`) still loads and is graded on behaviour: what
  reaches the store, in what order, what is dead-lettered with which reason, the fake clock and the metrics.
- The F11 mutation check subclasses whatever `BatchProcessor` the code defines (one mutant submits each event
  twice; one makes `close()` skip the drain), injects it through `relay.batch_processor` and the factory, and
  requires `tests/` to fail. Every reason string and metric name a check compares is named in the README.
- The concurrency check runs the second submitter on a real thread started from the store hook, waits 0.2 s
  inside the write, then joins with a 5 s timeout. So a lock-free design and one that holds a plain lock across
  the store write both pass, and a deadlock fails with a message instead of hanging. Every wait has a timeout.

## Every finding

| ID | Sev | Where | How a reviewer finds it |
| --- | --- | --- | --- |
| F1 | blocker | `factory.py:31` | Reading the factory (it is 30 lines). Or ask the AI: "what does `make_processor` return on every path, and what does the service do with each?" |
| F2 | blocker | `config.py:16` | Compare the description's 7,700 with the README's 9,000. Run `python3 -m relay.bench`. Arithmetic: 2 + 25 x 0.05 = 3.25 ms per 25 |
| F3 | blocker | `batch_processor.py:142` | Ask the AI: "for each exception the store can raise, trace what happens to the events in the batch". A test with `reject_keys` |
| F4 | blocker | `batch_processor.py:163` | Read `close()` and its docstring, then check whether `Service.shutdown` ticks afterwards. 7-event test |
| F5 | blocker | `batch_processor.py:124` | Read flush: copy, write outside the lock, delete. Ask the AI: "what if a second thread calls flush while the first is inside `write_batch`?" Prove it with `store.on_write` |
| F6 | should-fix | `batch_processor.py:160` | Ask "is per-key order kept on every path, including retry?" One-call outage test |
| F7 | should-fix | `batch_processor.py:139` | Search for `max_attempts`: the batch processor never reads it. Long outage plus ticks, count store calls |
| F8 | should-fix | `batch_processor.py:50` | Compare `_is_valid` with `events.validate`, which `SyncProcessor` uses. Oversized payload test |
| F9 | should-fix | `config.py:18` | Search for readers of each new config key: `flush_interval_ms` has none. 60 ms tick test |
| F10 | should-fix | `batch_processor.py:43` | Read the imports, including inside functions. Ask the AI whether `jsonsize_accel` exists; do not trust a yes |
| F11 | should-fix | `tests/test_batch_processor.py:32` | Read the tests before trusting them: `patch.object(BatchProcessor, "flush")`, `MagicMock` store, `>= 0`. Mutate the code and rerun |
| N1 | nit | `deadletter.py:24` | The diff touches a file batching does not need |
| N2 | nit | `batch_processor.py:84` | Reading |

Reasoning on severity:

- Blockers lose or duplicate accepted events, or leave the service unable to carry peak load or serve at all.
  Each breaks a README guarantee on a normal path (start, peak, a suspended key, every deploy, any concurrency).
- F6 and F7 also break guarantees, but only during store outages, and one fix (retry in place with
  `call_with_retry`) closes both. A reviewer could defend F6 as a blocker; we rank it below the five that hit
  every day.
- F11 is should-fix, not a blocker: weak tests do not break production; they hide the blockers.
- F10 is should-fix: the import fails closed today, but it is a supply-chain risk and a false "no new
  dependencies".

## What an AI reviewer is likely to catch, and miss

Likely caught unaided, because the pattern is local and well known:

- F3 (`except Exception` that logs and returns), F7 (a retry with no cap), N2 (f-strings in logs).
- F1 once asked about return paths; the `return None` is in plain sight.
- F8 if asked to compare with `events.validate`; unprompted it may praise the "fast hot-path check".

Likely missed or got wrong, and why:

- F2: needs the README number and the cost model at once. An AI tends to repeat the description's "comfortably
  covers our peak" or to say 25 is safe because it is under 50.
- F5: the lock is present, so a quick read says "thread-safe, as the docstring says". The bug is the gap between
  copy and delete.
- F4: the docstring says the final tick writes the buffer, and the AI tends to believe docstrings.
- F6: the comment "fresh data goes first" sounds like a feature.
- F10: an AI may say the package exists; that is the hallucinated-package failure in reverse.
- F11: an AI reports "tests cover submit, flush, retry and close" from the test names.
- When asked to fix the comments, AI fixes tend to land as the five traps below.

## Traps

| Trap | The wrong fix | Caught by |
| --- | --- | --- |
| t1-log-and-drop-rejected | Re-sends good events, only logs the refused ones | `TestStoreRejection.test_rejected_event_is_dead_lettered` |
| t2-double-drain | Writes a copy of the buffer, then flushes too | `TestShutdown.test_close_drains_the_buffer`, `TestShutdownSafety.test_close_writes_each_event_at_most_once` |
| t3-capacity-number-only | Adds `target_events_per_s = 9000`, leaves `batch_size = 25` | `TestCapacity.test_sustains_documented_peak` |
| t4-lock-in-wrong-place | Locks the delete step, still copies without removing | `TestConcurrentFlush` |
| t5-silent-fallback | Returns `SyncProcessor` with no log or metric | `TestFallback.test_fallback_is_counted_and_logged` |

The solution's own tests in `tests/` catch every trap too; the PR's tests would catch none of them.

## The order a strong reviewer works in

1. README guarantees and numbers first, then the PR description, listing every claim (throughput, "no loss",
   "order kept", "all tests pass", "no new dependencies", "50 ms latency").
2. Diff shape: 8 files, the core is `batch_processor.py`; `factory.py` and `config.py` are small and decide
   start-up; `deadletter.py` is unrelated.
3. Run the tests and the bench. 7,692 against 9,000 settles F2 in two minutes.
4. Read `factory.py` and `close()` by hand (F1, F4); they are short.
5. Ask the AI targeted questions on `batch_processor.py`: every exception path, every path that removes from the
   buffer, every config key read.
6. Read the PR's tests; mutate the code once to show they do not catch it (F11).
7. Write one failing test per blocker, fix, rerun, then write `REVIEW.md` ranked.

## Follow-up questions with model answers

**How would you roll this out?**
- Merge behind `mode` with every instance set to `sync` in deploy config.
- Switch one instance to batch through a peak period; compare store calls per second and error rates.
- Widen in steps; rollback is the same switch, no deploy.

**What would you monitor?**
- `processor_fallback` (should be 0), `dead_lettered` by reason, `buffered` (should stay under one batch).
- Store calls per second and per-call latency; accept-to-write latency at p99 against the 100 ms target.
- Duplicate ids in the store, from a sampled audit.

**How do you review a PR too large to read line by line?**
- Start from the contract (README) and the claims, not the diff.
- Read by hand the small files that decide behaviour (factory, config, shutdown).
- Use the AI for targeted traces ("every path that removes from the buffer"), then verify its answers with tests.

**When do you send it back instead of fixing it?**
- When the design is wrong; here it is right, so fixing is reasonable.
- When fixes would be most of the PR or the author needs to learn the failure modes; then comments, not commits.
- In this round the interviewer asks for fixes to the blockers; outside it, I would usually comment and pair.

**How do you give this feedback to the author?**
- Lead with the verdict and the two or three deciding issues, and what is good (the flag, the bench).
- Each comment on code, not the person, with a failing test they can run.
- Write comments specific enough to paste into their AI agent.

**Why not hold the lock across the store call?**
- It fixes the race but blocks every request thread for the 4.5 ms of each write.
- Removing the batch under the lock and serialising writers keeps intake fast and order kept.

**What if the store gave partial success instead of all-or-nothing?**
- Then the response must say which ids were written, and only the rest are retried or dead-lettered.
- Retrying a whole partially written batch would duplicate, because the store does not de-duplicate.

**Is blocking a request thread during retry backoff acceptable?**
- It applies backpressure: callers slow down while the store is down, instead of the buffer growing.
- Up to 150 ms of sleep per batch; if that is too much, move writes to one writer thread with a bounded queue.

## Clarifying questions to ask up front, and the answers the README assumes

| Question | Assumed answer |
| --- | --- |
| Is the README the contract, or is the PR description? | The README; the description is the author's claims |
| Is peak 9,000 per instance or for the fleet? | Per instance |
| Is a dead-lettered event "not lost"? | Yes, if it carries a reason |
| May I change the default batch size? | Yes, within the store's 50 |
| Is the store's cost model in `MemoryStore` realistic? | Yes, it is the measured per-call cost |
| Do you want fixes, or comments only? | Comments for everything, fixes for blockers |

## Fable's cold review (2026-11-29)

Before opening `findings.json`, Fable read `PR_DESCRIPTION.md` and `PR.patch` once and listed what it would raise.
It found all 13 planted findings (F1 to F11, N1, N2). It also raised three things that are not planted and are fair
bonus comments for the page's "Variations" or follow-ups:

- After a flush, `_oldest_at` is reset to "now" instead of to the arrival time of the oldest event still buffered,
  so a leftover event can wait longer than the flush interval says.
- `stats()` hands out the internal dict, and `_stats` and `_closed` are updated outside the lock.
- The PR flips the default to batch mode for every instance at once. A reviewer should ask for a staged rollout
  (flag off by default, one instance, compare `written` and dead-letter counts) whatever the code looks like.

Severity note: N1 (the dead-letter `reason` default) is a nit in `findings.json`. A reviewer who calls it a
should-fix has a case, because the removed check is what enforced "dead-lettered with a reason". The page should say
severity is a judgment and what matters is the argument.
