# Review: feat(relay): batching processor

## Verdict

**Request changes.** Batching is the right fix and the shape is close, but as written the PR loses accepted
events in four ways (failed start, a rejected batch, shutdown, overlapping flushes) and its own benchmark shows
7,692 events/s against a documented peak of 9,000. The "all tests pass" claim is true but tells us little: the
new tests mock the store or the unit under test.

## What I checked and how

- **"About 7,700 events/s covers our peak."** `python3 -m relay.bench` prints 7,692; the README peak is 9,000.
  The claim is accurate and the conclusion is wrong. At `batch_size=50` the same bench prints 11,111.
- **"No accepted event is lost."** Disproved four ways; tests below.
- **"Per-key order is kept."** Disproved on the retry path.
- **"All tests pass."** True (35 of 35). I patched `_write` to send every batch twice and `close` to skip the
  drain: the suite still passed, so it does not guard the guarantees.
- **"No new dependencies."** `batch_processor.py` imports `jsonsize_accel`, which is not in the standard
  library or in our dependencies.

## Comments, most serious first

### 1. A failed start returns `None`, so the service crashes on the first request

- **Where:** `relay/factory.py:31`
- **Severity:** blocker
- **What breaks:** if `start()` raises (for example `batch_size` larger than the store allows), the factory
  logs and returns `None`. `Service.handle` then raises `AttributeError` on every request. README guarantee 8
  says we fall back to the sync processor, increment `processor_fallback` and log a WARNING.
- **Evidence:** `checks.test_blockers.TestFallback` (all three tests). A store with `max_batch=5` reproduces it.
- **Suggested fix:** on start failure, log a WARNING that names the fallback, increment `processor_fallback`,
  and return `SyncProcessor(...)`. Make `make_processor` never return `None`.

### 2. The default batch size cannot carry peak load

- **Where:** `relay/config.py:16`
- **Severity:** blocker
- **What breaks:** at 25 events per call, one call costs 3.25 ms, so an instance tops out at 7,692 events/s. The
  README peak is 9,000. We would still fall over at peak, only later.
- **Evidence:** `checks.test_blockers.TestCapacity.test_sustains_documented_peak` (9,000 events take 1.17 s of
  store time). `python3 -m relay.bench` agrees.
- **Suggested fix:** `batch_size = 50`, the store's limit: 4.5 ms per call, 11,111 events/s, about 23 percent
  headroom. Keep the `start()` check so a bad value falls back loudly.

### 3. One rejected event drops the whole batch

- **Where:** `relay/batch_processor.py:142`
- **Severity:** blocker
- **What breaks:** `BatchRejected` falls into `except Exception`, which logs and returns. The store wrote
  nothing, the batch is already gone from the buffer, so one suspended key loses up to 24 good events and the
  bad one never reaches the dead-letter sink. Breaks guarantee 1.
- **Evidence:** `checks.test_blockers.TestStoreRejection` (both tests).
- **Suggested fix:** catch `BatchRejected` by name, dead-letter `exc.bad_ids` with reason `store_rejected`,
  and write the rest again. Anything unexpected goes to the dead-letter sink with a reason, never to a log line
  only.

### 4. `close()` drops everything still in the buffer

- **Where:** `relay/batch_processor.py:163`
- **Severity:** blocker
- **What breaks:** the docstring says the final tick writes the buffer, but `Service.shutdown` never ticks
  again. Up to `batch_size - 1` accepted events are lost on every deploy. Breaks guarantee 7.
- **Evidence:** `checks.test_blockers.TestShutdown.test_close_drains_the_buffer` (7 accepted, 0 written).
- **Suggested fix:** set `_closed` under the lock, then `flush()` until empty, once. Check
  `TestShutdownSafety.test_close_writes_each_event_at_most_once` still passes.

### 5. Two overlapping flushes write the same batch twice and lose the next one

- **Where:** `relay/batch_processor.py:124`
- **Severity:** blocker
- **What breaks:** `flush` copies the front of the buffer, writes it outside the lock, then deletes. A second
  request thread that fills the buffer during the write copies the same front batch: it is written twice and the
  following batch is deleted unwritten. This is a check-then-act race. Breaks guarantees 1 and 2.
- **Evidence:** `checks.test_blockers.TestConcurrentFlush`: the store's `on_write` hook plays the second
  thread, so the interleaving is deterministic. 10 events written twice, 10 lost.
- **Suggested fix:** remove the batch from the buffer under the lock before writing, and let one flush talk to
  the store at a time (a non-blocking `_write_lock` for request threads, blocking for `tick` and `close`).

### 6. Retries reorder events for a key

- **Where:** `relay/batch_processor.py:160`
- **Severity:** should-fix
- **What breaks:** a batch that hit `StoreUnavailable` is re-sent on a later tick, after newer batches for the
  same keys. Breaks guarantee 3 during any outage.
- **Evidence:** `checks.test_should_fix.TestPerKeyOrder.test_retry_keeps_per_key_order` (written order 10-19,
  then 0-9).
- **Suggested fix:** retry in place with `relay.retry.call_with_retry`; comment 7 fixes both.

### 7. The retry queue retries forever with no backoff

- **Where:** `relay/batch_processor.py:139`
- **Severity:** should-fix
- **What breaks:** a failed batch is re-sent on every 10 ms tick until the store recovers: no attempt cap, no
  backoff, no dead-letter. In a long outage this hammers the store and the queue grows without bound. Breaks
  guarantee 6.
- **Evidence:** `checks.test_should_fix.TestRetryPolicy` (21 store calls in 200 ms where 3 are allowed).
- **Suggested fix:** use `call_with_retry(..., attempts=config.max_attempts, base=config.retry_base_s)` and
  dead-letter with `store_unavailable` after the last attempt. Delete the retry queue.

### 8. `_is_valid` re-implements `events.validate`, weaker

- **Where:** `relay/batch_processor.py:50`
- **Severity:** should-fix
- **What breaks:** it checks only id and key, so an oversized payload or a negative `seq` gets a 202 instead of
  a 400. The store then rejects the batch, which feeds comment 3. Breaks guarantee 4.
- **Evidence:** `checks.test_should_fix.TestValidation` (both tests).
- **Suggested fix:** call `relay.events.validate`, as `SyncProcessor` does, and delete `_is_valid` and
  `_payload_size`.

### 9. `flush_interval_ms` is read by nothing; the real wait is 250 ms

- **Where:** `relay/config.py:18` (and the hard-coded `_MAX_WAIT_S` at `relay/batch_processor.py:33`)
- **Severity:** should-fix
- **What breaks:** the description says the setting bounds latency to 50 ms. The code waits 250 ms, above the
  README's 100 ms.
- **Evidence:** `checks.test_should_fix.TestFlushInterval` (nothing written after 60 ms).
- **Suggested fix:** derive the wait from `config.flush_interval_ms` and remove `_MAX_WAIT_S`.

### 10. An import of a package we do not have

- **Where:** `relay/batch_processor.py:43`
- **Severity:** should-fix
- **What breaks:** `jsonsize_accel` is not in the standard library or our dependencies, and I could not
  confirm it exists. If someone installs a package by that name to "turn on the speed-up", we run unknown code
  in the intake path. It only feeds a stats counter.
- **Evidence:** `checks.test_should_fix.TestDependencies` lists it.
- **Suggested fix:** delete the import and the helper; `relay.events.payload_size` already does this.

### 11. The new tests would pass on broken code

- **Where:** `tests/test_batch_processor.py:32`
- **Severity:** should-fix
- **What breaks:** one test patches `BatchProcessor.flush`, the unit under test. Others use a `MagicMock`
  store and loop over its calls (an empty loop passes), or assert `retries >= 0` or nothing at all. So "all
  tests pass" did not catch comments 1 to 9.
- **Evidence:** `checks.test_should_fix.TestRepoTestsCatchBugs`: with `_write` sending every batch twice, or
  `close` skipping the drain, all 35 still pass.
- **Suggested fix:** test against `MemoryStore` and `FakeClock` and assert on `store.ids()` and the dead-letter
  sink. One test per README guarantee.

### 12. Unrelated change to the dead-letter sink

- **Where:** `relay/deadletter.py:24`
- **Severity:** nit
- **What breaks:** nothing today. But `reason` now defaults to `"unknown"` and an empty reason no longer raises,
  which weakens a check the replay runbook relies on.
- **Suggested fix:** revert it here and propose it in its own PR.

### 13. f-strings in log calls

- **Where:** `relay/batch_processor.py:84` (also 138)
- **Severity:** nit
- **What breaks:** the message is formatted even when the level is off, on the hot path.
- **Suggested fix:** `log.info("batch processor started: batch_size=%d", self._batch_size)`.

## What is good and should stay

- Batching behind a `mode` flag with the sync processor kept is the right shape, and `relay/bench.py` makes the
  throughput claim checkable. Keep both.
- `start()` checking the batch size against the store is the right idea; it only needs the fallback in comment 1.

## Rollout I would suggest once fixed

- Deploy with `mode = "sync"` set in every instance's deploy config, then switch one instance to batch.
  Watch `processor_fallback`, `dead_lettered`, `buffered` and store calls per second for a peak period, then
  widen. Rollback is the same config switch.
