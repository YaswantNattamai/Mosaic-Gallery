import pytest

from app.tags import normalize_tag, normalize_tags


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("Goa", "goa"),
        ("  Goa__Trip ", "goa trip"),
        ("goa-trip", "goa trip"),
        ("GOA   TRIP", "goa trip"),
        ("Very-Important", "very important"),
        ("ＲＡＨＵＬ", "rahul"),  # full-width characters
    ],
)
def test_normalize(raw, expected):
    assert normalize_tag(raw) == expected


@pytest.mark.parametrize("raw", ["", "   ", "--__", "x" * 61])
def test_rejects_bad_tags(raw):
    with pytest.raises(ValueError):
        normalize_tag(raw)


def test_dedupes_after_normalizing():
    assert normalize_tags(["Goa Trip", "goa-trip", "Beach"]) == ["goa trip", "beach"]
