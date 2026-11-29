# Relay: review the batching pull request

## The brief

> Relay is our event intake service. It takes events one at a time over HTTP and writes each one to the event
> store. It has been falling over at peak load. A teammate asked an AI agent to replace the one-at-a-time
> processor with a batching processor, and the agent opened a large pull request. The description says all
> tests pass.
>
> You are the reviewer. You have 60 minutes and your own editor and AI assistant. Tell me whether this pull
> request can merge. Write your review comments, ranked, each with evidence. Then fix the blockers.
>
> At the end I will ask for your verdict, approve or request changes, and why.

The code in this folder is the repository **with the pull request applied**. The diff against the base is in
`PR.patch`, and `PR_DESCRIPTION.md` is the author's description.

## Parts

| Part | Minutes | What you do |
| --- | --- | --- |
| 1. Orient | 10 | Read this README, the PR description and the shape of the diff. Note every claim the description makes. |
| 2. Triage | 12 | Use your AI to map the diff and rank the risk. Decide which files you will read line by line. |
| 3. Prove or disprove | 18 | Write tests that prove or disprove each claim and each risk. Use the fake clock and the fake store. |
| 4. Verdict and fixes | 15 | Write `REVIEW.md`, give a verdict, fix the blockers. |

## Operating facts

From the team's service doc, written before this pull request. Treat these as the contract.

**Load**

- Peak load is **9,000 events per second per instance**, measured over our last peak week.
- The sync processor tops out near 480 events per second per instance. That gap is why Relay falls over.

**The event store** (`relay/store.py` is the in-memory fake with the same contract)

- One call writes at most **50 events** (`write_batch`). A larger call is refused.
- Cost per call: **2 ms plus 0.05 ms per event**. The fake store advances the injected clock by that amount.
- A payload may be at most **4,096 bytes** of compact JSON.
- `StoreUnavailable`: the store is briefly down. Nothing from that call was written. Safe to retry.
- `BatchRejected`: the store refused one or more events (for example a suspended tenant key). It names the bad
  ids and writes **nothing** from that call. The other events in the call are fine to send again. A refused
  event goes to the dead-letter sink with reason `store_rejected`.
- The store does **not** de-duplicate. An event written twice is counted twice in billing.

**Delivery guarantees**

1. **Nothing accepted is lost.** Once `submit()` returns `True` (HTTP 202), the event ends up either in the
   store or in the dead-letter sink with a reason. Nothing disappears.
2. **No event is written twice.**
3. **Order per key.** Events with the same `key` reach the store in the order they were accepted.
4. **Invalid events are refused at the door.** `submit()` returns `False` (HTTP 400) for an event that fails
   `relay.events.validate`, and increments the `rejected` metric. Refused events are never accepted.
5. **Latency.** An accepted event reaches the store within **100 ms**, even when traffic is light.
6. **Retries.** At most **3 attempts** per write (`max_attempts`), sleeping on the injected clock between
   them: 50 ms, then 100 ms (`retry_base_s`, doubling, as `relay.retry.call_with_retry` does). After the last
   attempt the events go to the dead-letter sink with reason `store_unavailable`.
7. **Shutdown.** `close()` returns only after every accepted event is written or dead-lettered. After
   `close()`, `submit()` returns `False`.
8. **Fallback.** The sync processor stays in the repo as the reference and the fallback. If a new processor
   cannot start, Relay runs on the sync processor, increments the `processor_fallback` metric and logs a
   WARNING. A silent fallback hides a capacity problem.

## Layout

| File | What it is |
| --- | --- |
| `relay/events.py` | The `Event` type, `parse`, `validate`, `payload_size` |
| `relay/clock.py` | `SystemClock` and `FakeClock` (inject it; tests never sleep) |
| `relay/store.py` | The store contract and `MemoryStore`, the fake used by every test |
| `relay/retry.py` | `backoff_delays` and `call_with_retry` |
| `relay/deadletter.py` | The dead-letter sink |
| `relay/replay.py` | Replays dead letters after an incident (operators run it by hand) |
| `relay/metrics.py` | Counters |
| `relay/config.py` | `Config` |
| `relay/sync_processor.py` | The old one-at-a-time processor: reference and fallback |
| `relay/batch_processor.py` | New in this PR |
| `relay/factory.py` | Picks the processor from config |
| `relay/service.py` | The HTTP-facing entry point: `handle`, `tick`, `shutdown`, `health` |
| `tests/` | The repo's tests, including the ones this PR adds |
| `checks/` | The grader suite. Run it only at the end |

## Interface the grader relies on

`checks/` tests behaviour through these names only. Keep each one's name and meaning:

- `relay.factory.make_processor(config, store, clock, dlq, metrics)`: returns a processor, never `None`.
- `relay.batch_processor.BatchProcessor` and `relay.sync_processor.SyncProcessor`, each built as
  `Cls(config, store, clock, dlq, metrics)`, with `submit(event) -> bool`, `tick()`, `close()` and the
  read-only property `closed`.
- `relay.config.Config` fields: `mode`, `batch_size`, `flush_interval_ms`, `max_attempts`, `retry_base_s`.
- `relay.events`: `Event`, `validate`.
- `relay.store.MemoryStore(clock, max_batch=50)`: `rows`, `ids()`, `calls`, `batch_sizes`, `fail_next(n)`,
  `reject_keys`, `on_write`.
- `relay.clock.FakeClock`: `now()`, `advance(s)`, `sleep(s)`, `sleeps`.
- `relay.deadletter.DeadLetterSink`: `entries`, `ids(reason=None)`. Reasons the checks compare:
  `store_unavailable`, `store_rejected`.
- `relay.metrics.Metrics.get(name)`. Names the checks compare: `processor_fallback`, `rejected`.
- `relay.service.Service(store, clock=...)`: `handle(raw) -> int`, `shutdown()`, `health()` with key
  `buffered`.
- `tests/` is run by one check against deliberately broken processors; it must fail when they are broken.
- `relay/` may import only the standard library and `relay`.

Everything else is free to change: every underscore name, `flush()`, `start()`, the retry queue, and the
whole internal structure of the batch processor. Rewrite it if that is the cleanest fix.

## Your deliverables

1. `REVIEW.md`, copied from `REVIEW_TEMPLATE.md`: a verdict and ranked comments. Each comment says where,
   severity (blocker, should-fix, nit), what breaks, the evidence (a test or a line of reasoning) and a
   suggested fix.
2. Code fixes for every blocker, with a test for each.

## How to run

From this folder, Python 3.10 or newer, standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m unittest discover -s checks -t .
```

The first command is the repo's own suite; it passes on the PR as given. Run the second only at the end: it is
the grader suite and it fails on the PR as given.

## What the interviewer will ask

- Your verdict, approve or request changes, and the two or three reasons that decide it.
- Which claim in the PR description you checked first, and how.
- How you would roll this out once it is fixed.
