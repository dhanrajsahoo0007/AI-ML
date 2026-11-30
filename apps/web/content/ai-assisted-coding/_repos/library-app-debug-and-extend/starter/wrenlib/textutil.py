"""Text helpers for comparing and sorting titles and names."""
import unicodedata


def strip_accents(text: str) -> str:
    """'Calderón' -> 'Calderon'. Letters with no decomposition, such as 'ø', are kept as they are."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def fold(text: str) -> str:
    """The accent-free, case-free form of `text`. Two strings that fold the same compare equal."""
    return strip_accents(text).casefold()


def squash_spaces(text: str) -> str:
    """Trim the ends and collapse every run of whitespace to one space."""
    return " ".join(text.split())
