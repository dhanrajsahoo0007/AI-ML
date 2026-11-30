"""The hold queue: who is waiting for a title, in what order, who may be offered a copy now, and the offers.

An offer sets a returned copy aside for one holder for OFFER_LASTS, counted from the moment it is set aside,
not from the email. The holder collects by checking the copy out. An offer nobody collects passes to the next
eligible holder. Telling the holder is a separate notice ("hold_ready"): whether that email arrives changes
nothing about the offer, so an undeliverable notice cannot hold up the queue.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta

from .models import Copy, Hold, Patron

OFFER_LASTS = timedelta(hours=48)


def eligible(hold: Hold, patron: Patron, now: datetime) -> bool:
    """May this hold be offered a copy right now?

    Paused holds and blocked cards keep their place in the queue. They are skipped, not removed, until the
    pause ends or the card is cleared.
    """
    if hold.status != "waiting" or patron.blocked:
        return False
    return hold.paused_until is None or hold.paused_until <= now


def offer_copy(store, copy: Copy, now: datetime) -> Hold | None:
    """Set `copy` aside for the first eligible holder, and plan their notice and the end of the offer.

    Call it inside the transaction that freed the copy, so that two returns cannot pick the same holder.
    Returns the offered hold, or None when nobody eligible is waiting and the copy goes back on the shelf.
    """
    for hold in store.holds_for(copy.title_id):
        if eligible(hold, store.patron(hold.patron_id), now):
            ends = now + OFFER_LASTS
            offered = store.put(replace(hold, status="offered", copy_id=copy.id, offered_at=now, expires_at=ends))
            plan = {"hold_id": hold.id, "copy_id": copy.id}
            store.add_outbox("hold_ready", plan, now)
            store.add_outbox("offer_end", plan, offered.expires_at)
            return offered
    return None


def offer_holding(store, copy_id: str) -> Hold | None:
    """The live offer that has this copy set aside, if there is one."""
    copy = store.copy(copy_id)
    return next((h for h in store.holds_for(copy.title_id) if h.status == "offered" and h.copy_id == copy_id), None)


def end_offer(store, plan: dict, now: datetime) -> None:
    """The "offer_end" job: an offer nobody collected passes to the next eligible holder."""
    with store.transaction():
        hold = store.hold(plan["hold_id"])
        if hold.status != "offered" or hold.copy_id != plan["copy_id"] or now < hold.expires_at:
            return  # collected or cancelled since
        store.put(replace(hold, status="expired"))
        offer_copy(store, store.copy(hold.copy_id), now)
