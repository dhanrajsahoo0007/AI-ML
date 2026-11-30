"""Settings. Production overrides some of these per environment; tests use the defaults."""
from datetime import date
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# The day the sample in data/ was exported. The command-line tool treats it as today.
SNAPSHOT_DATE = date(2026, 3, 18)

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100

# Codes as the library system stores them. The words people see belong to the front end.
GENRES = ("children", "fantasy", "fiction", "history", "mystery", "poetry", "science", "scifi")
FORMATS = ("audiobook", "book", "dvd", "large_print")
