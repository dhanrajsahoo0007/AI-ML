# SUP-2291: customers refunded twice

- Opened by: Support Operations, 18 November 2026, 08:40 UTC
- Severity: 2 (money out of the door, customers not harmed)
- Assigned to: order-support

## What support saw

Finance's daily refund report for 17 November shows three orders with two refunds each: the same amount, the same
order, a few seconds apart. All three were "never arrived" tickets, all handled by the automatic resolver between
19:50 and 20:00 UTC. The orders are K-10482 (in your sample data), K-10391 and K-10377.

The customers have not complained. We would like the money back before they notice, and we would like this not to
happen again.

## What payments on-call said

> We looked at both refunds for K-10482. They came in with different idempotency keys, so we treated them as two
> refunds, which is what the API is for. Our API was slow from about 19:45 to 20:05 (p99 above 2 seconds while a
> database failover finished). Nothing on our side was down.

## Event log for K-10482

Exported from the shared event log. Times are UTC.

```
2026-11-17T19:52:10.000Z support  ticket.received    ticket=SUP-2291 order=K-10482
2026-11-17T19:52:10.000Z support  refund.requested   order=K-10482 attempt=1 key=rf:K-10482:SUP-2291:1794945130000
2026-11-17T19:52:10.000Z payments refund.created     refund=rf_0001 order=K-10482 amount=39.84 key=rf:K-10482:SUP-2291:1794945130000
2026-11-17T19:52:12.000Z net      timeout            host=payments call=POST /refunds after_s=2.0
2026-11-17T19:52:12.500Z support  refund.requested   order=K-10482 attempt=2 key=rf:K-10482:SUP-2291:1794945132500
2026-11-17T19:52:12.500Z payments refund.created     refund=rf_0002 order=K-10482 amount=39.84 key=rf:K-10482:SUP-2291:1794945132500
2026-11-17T19:52:12.500Z support  refund.done        ticket=SUP-2291 refund=rf_0002 amount=39.84
2026-11-17T19:52:12.500Z support  ticket.resolved    ticket=SUP-2291 action=refund rule=v1-never-arrived reason=never_arrived
```

`python3 -m kettle.system` replays this ticket on the fake network.

## Ask

Find out why this happened, fix it, and add a test that would have caught it.
