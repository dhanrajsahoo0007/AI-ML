"""The hold queue: who is waiting for a title, in what order, and who may be offered a copy now.

Placing, pausing and cancelling holds is live (circulation.py). Offering returned copies to the queue is
LARK-325 and is not built. Agreed with the branch managers for LARK-325: an offer lasts OFFER_LASTS, and a
patron collects by checking the copy out.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from .models import Hold, Patron

OFFER_LASTS = timedelta(hours=48)


def eligible(hold: Hold, patron: Patron, now: datetime) -> bool:
    """May this hold be offered a copy right now?

    Paused holds and blocked cards keep their place in the queue. They are skipped, not removed, until the
    pause ends or the card is cleared.
    """
    if hold.status != "waiting" or patron.blocked:
        return False
    return hold.paused_until is None or hold.paused_until <= now


def offer_returned_copy(store, copy, now: datetime):
    """LARK-325: offer a returned copy to the hold queue. Not built yet."""
    raise NotImplementedError("LARK-325: offering returned copies to holds is not built yet")
