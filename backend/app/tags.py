"""Tag normalization: "  Goa__Trip " and "goa-trip" both become "goa trip"."""

import re
import unicodedata

MAX_TAG_LENGTH = 60
_SEPARATORS = re.compile(r"[\s_\-]+")


def normalize_tag(raw: str) -> str:
    text = unicodedata.normalize("NFKC", raw).casefold()
    text = _SEPARATORS.sub(" ", text).strip()
    if not text:
        raise ValueError("Tag cannot be empty")
    if len(text) > MAX_TAG_LENGTH:
        raise ValueError(f"Tag longer than {MAX_TAG_LENGTH} characters")
    return text


def normalize_tags(raw: list[str]) -> list[str]:
    """Normalize and de-duplicate, keeping first-seen order."""
    return list(dict.fromkeys(normalize_tag(t) for t in raw))
