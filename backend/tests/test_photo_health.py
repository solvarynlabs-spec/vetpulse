"""The model's answer is checked before it reaches the breeder."""
import json

import pytest

from app.photo_health import clean


def ans(**k):
    return json.dumps({"animal": True, "usable": True, "summary": "ok", "signs": [], "possible": [], "dangers": [], "advice": [], **k})


def test_no_disease_without_a_visible_sign():
    r = clean(ans(possible=[{"name": "Clavelée", "why": "?", "contagious": True}]))
    assert r["possible"] == [] and r["level"] == "normal"


def test_unusable_photo_gives_no_health_result():
    r = clean(ans(usable=False, signs=[{"part": "œil", "seen": "rouge", "level": "critical"}]))
    assert r["signs"] == [] and r["usable"] is False


def test_contagious_is_critical_and_markdown_is_accepted():
    r = clean("```json\n" + ans(signs=[{"part": "peau", "seen": "nodules", "level": "watch"}], possible=[{"name": "X", "why": "nodules", "contagious": True}]) + "\n```")
    assert r["level"] == "critical" and r["possible"][0]["name"] == "X"


@pytest.mark.parametrize("raw", ["", "je ne sais pas", "{}", '{"animal": "yes"}'])
def test_bad_answers_are_refused(raw):
    with pytest.raises(ValueError):
        clean(raw)
