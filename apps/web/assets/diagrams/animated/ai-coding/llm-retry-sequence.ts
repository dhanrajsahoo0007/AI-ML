import type { SequenceSpec } from "@/components/diagrams/types";

// Three tickets through solution/categoriser/pipeline.py _call_with_retries, each the script of a grader check:
// Step 1, checks.test_part2.TestRetries.test_a_rate_limit_waits_at_least_its_retry_after: FB-21001 gets a 429 with
//   retry_after_s=4.0, then an answer. The backoff for retry 1 is 0.5 s, but the wait is max(0.5, 4.0) = 4.0 s.
// Step 2, test_stops_after_max_attempts_with_doubling_backoff: FB-21002 gets ProviderUnavailable on every call.
//   Three calls (max_attempts), sleeps [0.5, 1.0], then failed / provider_unavailable / category null.
// Step 3, test_a_message_too_long_for_the_model_fails_after_one_call: FB-21011's message is a 9,020-character router
//   log, so the prompt is 2,486 stub tokens (216 system + 2,270 user) against a 2,000-token limit. InvalidRequest is
//   not retryable: one call, no sleep, failed / invalid_request. traps/t2-retry-non-retryable sends it 3 times.
// Every call carries timeout_s=8.0 from Config. Sleeps go to the injected FakeClock, so the checks read them exactly.
const spec: SequenceSpec = {
  kind: "sequence",
  title: "Retry what can succeed, stop on what cannot",
  width: 900,
  lanes: [
    { id: "worker", label: "Worker", icon: "workers", tone: "teal" },
    { id: "clock", label: "FakeClock", icon: "clock", tone: "orange" },
    { id: "llm", label: "StubLLM", icon: "model", tone: "violet" },
  ],
  messages: [
    { from: "worker", to: "llm", label: "FB-21001, call 1, timeout_s=8.0" },
    { from: "llm", to: "worker", label: "429 RateLimited, retry_after_s=4.0", kind: "return" },
    { from: "worker", to: "clock", label: "sleep(4.0): Retry-After beats 0.5" },
    { from: "worker", to: "llm", label: "call 2" },
    { from: "llm", to: "worker", label: "answer: billing", kind: "return" },
    { from: "worker", to: "llm", label: "FB-21002, call 1", step: 2 },
    { from: "llm", to: "worker", label: "503 ProviderUnavailable", kind: "return", step: 2 },
    { from: "worker", to: "clock", label: "sleep(0.5)", step: 2 },
    { from: "worker", to: "llm", label: "call 2", step: 2 },
    { from: "llm", to: "worker", label: "503 again", kind: "return", step: 2 },
    { from: "worker", to: "clock", label: "sleep(1.0): doubled", step: 2 },
    { from: "worker", to: "llm", label: "call 3 of max_attempts 3", step: 2 },
    { from: "llm", to: "worker", label: "503: no attempts left", kind: "return", step: 2 },
    { from: "worker", to: "llm", label: "FB-21011, a 9,020-character router log", step: 3 },
    { from: "llm", to: "worker", label: "400 InvalidRequest: 2,486 tokens", kind: "return", step: 3 },
  ],
  notes: [
    { lane: "worker", text: "ok, billing: 2 calls, one wait of 4.0 s", step: 1, at: 4.5 },
    { lane: "worker", text: "failed, provider_unavailable, no category", step: 2, at: 12.5 },
    { lane: "worker", text: "failed, invalid_request: 1 call, no sleep", step: 3, at: 14.5 },
  ],
  steps: [
    { title: "A rate limit: wait the longer of the backoff and Retry-After", covers: "RateLimited" },
    { title: "An outage that never clears: 3 attempts, 0.5 s then 1 s, then failed", covers: "ProviderUnavailable" },
    { title: "A request that can never succeed: one call, no retry", covers: "InvalidRequest" },
  ],
};

export default spec;
