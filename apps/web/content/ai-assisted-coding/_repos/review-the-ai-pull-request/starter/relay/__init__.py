"""Relay: the event intake service.

Events arrive one at a time through `relay.service.Service.handle`, are checked by
`relay.events.validate`, and are written to the event store by a processor chosen in
`relay.factory`.
"""

__version__ = "2.3.0"
SERVICE_NAME = "relay"
