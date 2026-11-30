"""Every exception larklib raises, or expects from the queue and the provider."""


class CirculationError(Exception):
    """A desk action the rules do not allow: the copy is out, the card is blocked, and so on."""


class NotFound(LookupError):
    """No record with that id."""


class ProviderError(Exception):
    """Base class for errors from the email provider."""


class ProviderUnavailable(ProviderError):
    """The provider refused the call (overloaded or down). Nothing was sent. Safe to try again later."""


class ProviderTimeout(ProviderError):
    """No answer in time. The email may or may not have been sent."""


class AddressRejected(ProviderError):
    """The provider will never send to this address (invalid or suppressed). Trying again cannot help."""


class RetryLater(Exception):
    """Raised by a job handler when a later attempt can succeed. The worker retries the job after a backoff."""

    def __init__(self, reason: str, delay=None):
        super().__init__(reason)
        self.delay = delay


class WorkerCrash(BaseException):
    """Raised by the fakes to stand in for the process dying at that exact point.

    It is a BaseException so that `except Exception` does not swallow it. Never catch it: a real crash gives
    you no chance to clean up.
    """
