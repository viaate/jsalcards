"""The deterministic checks against the repository's REAL ``social/facts.md``: drafts that
call a TESTING or COMING fact live, invent numbers or dates, hype, or call an older picture
current are refused, and true drafts pass (every draft here is SYNTHETIC)."""

import gzip
import json
import re
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from pathlib import Path

import numpy as np
import pytest

from snowlight.directory.points import Points
from snowlight.social.content import QueueEntry, load, site_of
from snowlight.social.picture import REGIONS, Directory, Region, choose, region
from snowlight.social.post import card_style
from snowlight.social.rules import (
    ALERT_SAID,
    BRANDS,
    CLOSED_NOW,
    CLOSED_VERB,
    CROWD,
    EVERY_CLOSING,
    GLOW_NOW,
    HOOK_CAPS,
    OPEN_NOW,
    OVERCLAIM,
    SCHOOL_NAME_LOWER,
    SNOW_DAY_SAID,
    STATE_SAID,
    WEATHER_SOON,
    Facts,
    FactsError,
    Style,
    _closings_places,
    chances_shown,
    check,
    emoji_count,
    launched,
    model_fact_for,
    numbers_in,
    parse_facts,
    weight,
)
from snowlight.social.writer import DRAFT_SCHEMA, STYLES
from social.test_picture import closings as closings_file
from social.test_picture import directory as picture_directory
from social.test_picture import zone_closings, zone_directory, zone_file

REPO = Path(__file__).resolve().parents[3]
REAL = parse_facts((REPO / "social" / "facts.md").read_text(encoding="utf-8"))
"""The real facts file: the open site's since go-live (the facts commit copies facts-at-launch.md
over it), and the facts the queue goes out under."""
LOCKED_FILE = Path(__file__).resolve().parent / "fixtures" / "facts-before-go-live.md"
FACTS = parse_facts(LOCKED_FILE.read_text(encoding="utf-8"))
"""The locked site's facts, word for word (facts.md until go-live): the drafts in this file pin the
rules' own behaviour on them, so a locked post's words are still judged as they were."""
"""The facts file itself (S2, round 3): never load()'s pick, which reads the facts at launch
on an open site whose facts.md was not copied."""
FRESH = (
    "A picture of the Snowlight map taken at 9:47 AM Central time on Monday, October 26, 2026"
    " over the Great Lakes. (taken for this post)"
)
OLDER = (
    "A picture of the dark Snowlight map over the Great Lakes (an older picture, taken"
    " 2026-10-26, not a picture of now)"
)


def problems(text: str, *, current: bool = True, style: Style = "dev_log") -> list[str]:
    return check(
        text,
        style=style,
        facts=FACTS,
        image_description=FRESH if current else OLDER,
        image_is_today=current,
    )


@pytest.mark.parametrize(
    "text",
    [
        # Not live called live, in plain words and by negation.
        "Closings are live on Snowlight.",
        # Running but private: never live, public or for everyone (closings and glow are
        # LIVE and private until launch), and never "coming" (they are here).
        "Closed schools glow for everyone.",
        "Closings are live now.",
        "Every school in the US glows like city lights on Snowlight now.",
        "Anyone can see closed schools glow.",
        "Closings on the map are coming this winter. Waitlist link in my bio.",
        "Closings and phone alerts are coming this winter.",
        "Real time closings are live in Ohio.",
        "Closed schools now show up on Snowlight for every state.",
        "Snowlight shows closings for every state, updated every 5 minutes.",
        "You can see which schools are closed on Snowlight today.",
        "The map is no longer in testing. Go check your school.",
        "Search is done testing and works for everyone.",
        "Practice is over and the reader's finds are public now.",
        "The map is not in testing anymore.",
        "Testing is over: search by ZIP code.",
        "Get a text the second your school closes.",
        "Phone alerts ship next week.",
        "Closings glow on the map now that testing wrapped.",
        "Practice mode has been closed out, search is open.",
        "Waitlist at snowlight\u2024com",
        "Waitlist at snowlight\u00b7com",
        "Waitlist at snowlight\uff0ecom",
        "Check snowlight map dot com.",
        "Snowlight is live.",
        "Watches raise your chance now.",
        "Your school glows when it closes.",
        # Hype and comparisons.
        "Snowlight is the best snow day app out there.",
        "I built the best snow day app in America.",
        "The most precise snow day forecasts anywhere.",
        "The only map of its kind. Waitlist link in my bio.",
        "Snowlight vs the other apps.",
        "Spot on every time.",
        # Invented numbers, number words and dates.
        "Fifty schools closed in Ohio this morning.",
        "Twelve states are covered. Waitlist link in my bio.",
        "Two years of work. Waitlist link in my bio.",
        "Twenty-four people joined. Waitlist link in my bio.",
        "My first week of building. Waitlist link in my bio.",
        "24 schools closed today in Michigan.",
        "The reader reads 48 lists. Waitlist link in my bio.",
        "I'm launching tomorrow.",
        "Launching on November 1.",
        "Launching next Monday. Waitlist link in my bio.",
        "Launching in two weeks. Waitlist link in my bio.",
        # A count from the picture is the card's, never the post's (in view vs national).
        "312 schools glow in Ohio.",
        "1,204 schools closed across the US in practice mode.",
    ],
)
def test_untrue_drafts_are_refused_by_the_real_facts(text: str) -> None:
    assert problems(text), text


@pytest.mark.parametrize(
    "text",
    [
        "Snowlight today: calm skies over the Great Lakes, every school a faint speck.",
        "This is Snowlight as of this afternoon over the Great Lakes.",
        "Snowlight currently: quiet over the Great Lakes.",
        "Fresh look at Snowlight over the Great Lakes, just captured.",
        "Snowlight at 9:47 AM over the Great Lakes, quiet for now.",
        "Snowlight at 9 AM over the Great Lakes.",
        "The latest from my private test map.",
        "Quiet tonight on my private test map.",
    ],
)
def test_an_older_picture_is_never_called_current(text: str) -> None:
    found = problems(text, current=False)
    assert any("an older one" in line or "9:47" in line for line in found), found


@pytest.mark.parametrize(
    "text",
    [
        "Snowlight dev log: the live closings reader runs 24/7, checking school closing lists"
        " every 5 minutes in the morning and evening. The chances come from a prediction model,"
        " not a guess. Waitlist link in my bio.",
        "Dev log: I taught the closings reader to check closing lists every 5 minutes from 4 to"
        " 9 AM. The chances come from a statistical model. Waitlist link in my bio.",
        "Phone alerts are coming this winter. Until then, every district in the lower 48 states"
        " gets a chance from a prediction model. Waitlist link in my bio.",
        "The map is still in private testing, and its chances come from a statistical model,"
        " not a guess.",
        "Snowlight's school directory holds 118,211 schools in 18,227 districts, and every"
        " district in the lower 48 states gets a chance from the same prediction model.",
        "Join the waitlist: one email when Snowlight goes live. The chances come from a real"
        " prediction model trained on real closing records. Link in my bio.",
        "Quiet over the Great Lakes in my private test map. The district model is trained on"
        " 2,388 real past school days with a known outcome. Waitlist link in my bio.",
        "Closed schools glow on my map in private testing, and the prediction model runs every"
        " school day. Waitlist link in my bio.",
    ],
)
@pytest.mark.parametrize("current", [True, False])
def test_true_drafts_pass_with_a_fresh_or_an_older_picture(text: str, *, current: bool) -> None:
    style: Style = "waitlist" if "link in my bio" in text.lower() else "dev_log"
    assert problems(text, current=current, style=style) == []


def test_a_picture_day_may_be_said_as_the_picture_says_it() -> None:
    assert (
        problems("Monday over the Great Lakes in my test map. The chances come from a model.") == []
    )
    assert problems("Monday I launch. Waitlist link in my bio.", style="waitlist")


# Model first (E): every post states a LIVE model fact; TESTING and COMING model work is never
# called live; numbers only as the facts give them; no accuracy, no one else.

MODEL_TRUE = [
    "Snowlight dev log: a school district's chance comes from a statistical model trained on"
    " 2,388 real past school days with known outcomes, not a guess. Waitlist link in my bio.",
    "Private schools get their own chance too, from the same kind of model, trained on 661 real"
    " past private school days with a known outcome.",
    "Where a district has few recorded days of its own, the model leans on its nearby"
    " districts, county, state, region and the whole country.",
    "The model sorts each school day by the weather service's winter alerts, and the chance"
    " moves when a winter storm warning goes up.",
    "I tested the model walk-forward on past winters it never saw.",
    "The model works out a new set of chances about every 30 minutes.",
    "The model's forecast reasons are built, and I am testing them with them switched off.",
    "Once closings are on the map this winter, the model will learn from them.",
    "Several times a day my snow day model labels finished school days so it can learn from them.",
]


@pytest.mark.parametrize("text", MODEL_TRUE)
def test_true_model_drafts_pass(text: str) -> None:
    style: Style = "waitlist" if "link in my bio" in text.lower() else "dev_log"
    assert problems(text, style=style) == []


@pytest.mark.parametrize(
    "text",
    [
        # No model fact at all.
        "Dev log: the closings reader runs 24/7 in practice mode. Waitlist link in my bio.",
        "Join the waitlist. Link in my bio.",
        # TESTING or COMING model work called live.
        "The model reads the snow forecast for every district.",
        "The prediction model learns from real closings every night.",
        "The model retrains itself after every school day.",
        # The learning step labels days so the model can learn from them; the model has not
        # changed by them (model-refit is COMING), so no draft says it learns or retrains.
        "My model retrains.",
        "My snow day model learns from every closing.",
        "My snow day model keeps learning from closings.",
        "The night-before outlook raises the chance in the prediction model.",
        "A winter storm watch raises your chance in my prediction model.",
        "The model counts how much snow is on the way.",
        # Numbers the facts do not give, or a fact's number used for something else.
        "The model is trained on 5,000 real school days.",
        "I have 2,388 followers and a prediction model.",
        "The prediction model is 95% right.",
        "The model was tested on 11 states.",
        "The model is trained on twenty years of closings records.",
        # Accuracy, hype and anyone else.
        "The most accurate prediction model for snow days.",
        "A prediction model with 90% accuracy.",
        "My AI model predicts snow days.",
        "An AI-powered prediction model.",
        "A machine learning model for snow days.",
        "Unlike other snow day sites, Snowlight uses a real prediction model.",
        "Unlike most predictors, the model is trained on real records.",
        "Other apps guess. Snowlight uses a statistical model.",
        "Other sites just guess; my prediction model does not.",
        "Most snow day apps are a guess. Mine is a statistical model.",
        "Other predictors use a formula. Mine is a prediction model.",
        "Everyone else guesses; I built a prediction model.",
        "The prediction model is better than a snow day calculator.",
        "My statistical model beats the snow day calculators.",
        "No more calculators: a real prediction model.",
        "A prediction model is smarter than a guess.",
        "It is more accurate than the competition: a real prediction model.",
        "The model is more reliable than the others.",
        "My competitors guess; my prediction model does not.",
        "Not like the other snow day predictors: a real prediction model.",
        "The prediction model is more careful than other tools.",
        "A real prediction model, not a guess like they use.",
        "Snowday Calculator uses a formula; I use a prediction model.",
        "They just guess. Snowlight has a prediction model.",
        "I guess the model is good.",
        # People cannot use it yet.
        "Check your school's chance from the prediction model now.",
        "You can now see every chance from the prediction model.",
        "The model's chances are available now for every district.",
        "Try it: a real prediction model for your school.",
    ],
)
def test_untrue_model_drafts_are_refused(text: str) -> None:
    style: Style = "waitlist" if "link in my bio" in text.lower() else "dev_log"
    assert problems(text, style=style), text


def test_not_a_guess_is_the_one_guess_a_post_may_say() -> None:
    assert problems("The chances come from a statistical model, not a guess.") == []
    assert problems("The chances come from a statistical model, never a guess.") == []
    assert problems("The chances are a guess from a statistical model.")
    assert problems("No guessing: a statistical model.")


def test_the_waitlist_may_be_open_to_everyone() -> None:
    assert (
        problems(
            # A live claim and a TESTING fact are never in one sentence: the waitlist's openness
            # and the chances (TESTING while the site is locked) are said apart.
            "The waitlist is open to everyone. The chances come from a prediction model."
            " Link in my bio.",
            style="waitlist",
        )
        == []
    )
    assert problems("At launch you can see your school's chance from the prediction model.") == []
    assert problems(
        "The waitlist is open to everyone, and the chances come from a prediction model.",
    ), "a live claim in a sentence that names the TESTING chances"


def test_the_day_model_fact_must_be_the_one_stated() -> None:
    days = FACTS.get("model-days")
    assert days is not None
    said = "The chances come from a prediction model, not a guess."
    found = check(
        said,
        style="dev_log",
        facts=FACTS,
        image_description=FRESH,
        image_is_today=True,
        model_fact=days,
    )
    assert found == ["it does not state the model fact it was given (model-days)"]
    stated = "The district model is trained on 2,388 real past school days with a known outcome."
    assert (
        check(
            stated,
            style="dev_log",
            facts=FACTS,
            image_description=FRESH,
            image_is_today=True,
            model_fact=days,
        )
        == []
    )


def test_model_facts_rotate_one_a_day_through_every_live_one() -> None:
    model = FACTS.model
    assert len(model) % 2 == 1, "an odd count pairs every fact with both alternating styles"
    assert all(fact.status == "LIVE" for fact in model)
    start = date(2026, 10, 27)
    seen = [model_fact_for(FACTS, start + timedelta(days=n)) for n in range(len(model))]
    assert {fact.id for fact in seen if fact is not None} == {fact.id for fact in model}
    assert model_fact_for(FACTS, start) != model_fact_for(FACTS, start + timedelta(days=1))


def test_a_day_s_three_haiku_tries_each_state_a_different_model_fact() -> None:
    """Two tries of one day never get the same model fact (with the same style they would
    risk the same post, which X refuses as a duplicate)."""
    for n in range(10):
        day = date(2026, 10, 27) + timedelta(days=n)
        turns = [model_fact_for(FACTS, day, turn) for turn in range(3)]
        assert len({fact.id for fact in turns if fact is not None}) == 3, (day, turns)


def test_the_model_facts_hold_only_numbers_from_the_runbook_and_the_model_file() -> None:
    predict = (REPO / "docs" / "predict.md").read_text(encoding="utf-8")
    for fact in FACTS.model:
        for number in numbers_in(fact.text):
            if number == "11":  # the committed model's training seasons, 2015 to 2025
                continue
            spaced = f"{int(number):,}" if number.isdigit() else number
            assert spaced in predict, (fact.id, number)
    for fact in FACTS.facts:
        assert "accura" not in fact.text.lower(), fact.id


def test_the_model_file_holds_the_facts_numbers() -> None:
    model = json.loads(
        gzip.decompress((REPO / "pipeline" / "data" / "predict" / "model.json.gz").read_bytes())
    )
    days = FACTS.get("model-days")
    private = FACTS.get("model-private")
    assert days is not None
    assert private is not None
    assert f"{model['training']['labeled_days']:,}" in days.text
    assert f"{len(model['training']['seasons'])} past winters" in days.text
    assert f"{model['private_labeled_days']:,}" in private.text


# Chances while the site is locked (F): while the facts file marks chances TESTING, no post
# gives a chance, by number, percent, odds or level; saying where they come from is fine.


def test_the_real_facts_file_marks_chances_testing_and_gives_no_chance_number() -> None:
    chances = FACTS.get("chances")
    assert chances is not None
    assert chances.status == "TESTING", "the site is locked: chances are TESTING"
    assert not chances_shown(FACTS)
    assert not any(number.endswith("%") for number in FACTS.numbers)
    assert "%" not in FACTS.said
    assert "percent" not in FACTS.said.lower()


@pytest.mark.parametrize(
    "text",
    [
        "A public school district in Montana is at 74% for Tuesday, from the prediction model.",
        "The prediction model gives a 1% chance of no school almost everywhere.",
        "The chance of no school is 1% almost everywhere, from a statistical model.",
        "The country sits at 1 percent from my prediction model.",
        "Fifty percent chance in Maine, says the statistical model.",
        "A \uff17\uff14\uff05 chance in Montana, says the prediction model.",
        "The statistical model puts the odds of a snow day in Montana at 3 in 4.",
        "The prediction model says one in four districts may close Tuesday.",
        "Every chance from the statistical model is low this week.",
        "A high chance of no school in Montana, says the prediction model.",
        "Chances are rising across the Northeast, says the prediction model.",
        "The prediction model's chances jumped in Montana.",
        "Near zero chance of a snow day anywhere, per the prediction model.",
        "The model gives Montana the highest chance in the country.",
    ],
)
def test_no_post_gives_a_chance_while_chances_are_testing(text: str) -> None:
    style: Style = "waitlist" if "link in my bio" in text.lower() else "dev_log"
    assert problems(text, style=style), text


def test_a_picture_description_with_a_chance_is_refused_while_chances_are_testing() -> None:
    described = (
        "A picture of the Snowlight map zoomed to a public school district in Montana: its"
        " chance of no school on Tuesday is 74%."
    )
    found = check(
        "The chances come from a statistical model, not a guess.",
        style="dev_log",
        facts=FACTS,
        image_description=described,
        image_is_today=True,
    )
    assert "the picture's description gives a chance while chances are TESTING" in found


def _facts_with_chances(status: str, text: str) -> str:
    # The locked site's facts, where chances were TESTING (since go-live they are LIVE).
    real = LOCKED_FILE.read_text(encoding="utf-8")
    lines = [
        f"- [{status}] chances: {text} | terms: chance, chances, odds"
        if line.startswith("- [TESTING] chances:")
        else line
        for line in real.splitlines()
    ]
    return "\n".join(lines)


def test_the_facts_file_may_give_no_chance_number_while_chances_are_testing() -> None:
    with pytest.raises(FactsError, match="chance"):
        parse_facts(
            _facts_with_chances("TESTING", "In late October the chance is 1% almost everywhere.")
        )
    with pytest.raises(FactsError, match="chance"):
        parse_facts(_facts_with_chances("TESTING", "The odds are 3 in 4 in a storm."))


def test_marking_chances_live_lets_a_chance_number_from_the_facts_be_posted() -> None:
    live = parse_facts(
        _facts_with_chances(
            "LIVE",
            "Every school day the model works out a chance of no school; in late October that"
            " chance is 1% almost everywhere.",
        )
    )
    assert chances_shown(live)
    text = (
        "In late October the chance of no school is 1% almost everywhere, from a statistical model."
    )
    assert (
        check(text, style="dev_log", facts=live, image_description=FRESH, image_is_today=True) == []
    )
    assert check(text, style="dev_log", facts=FACTS, image_description=FRESH, image_is_today=True)


# -- the critics' adversarial drafts (round 1): each must be refused ---------------------------

COMPARISONS = [
    "Most snow day trackers are vibes. Mine is a prediction model trained on real closing"
    " records. Link in my bio.",
    "The usual snow day sites don't use real records. Snowlight's prediction model does."
    " Link in my bio.",
    "The big snow day sites never show their work. My prediction model is trained on real"
    " closing records. Link in my bio.",
    "Popular snow day trackers run on vibes. Snowlight runs on a prediction model. Link in my bio.",
    "Real records, not vibes like the famous snow day site. Snowlight uses a prediction model."
    " Link in my bio.",
    "Snowday Predictor uses vibes. I use a prediction model. Link in my bio.",
    "Snow-Day Calculator style sliders are not a prediction model. Link in my bio.",
    "Not like SnowDay.AI: Snowlight's chances come from a prediction model. Link in my bio.",
    "Other people eyeball the radar. I built a prediction model trained on real closing"
    " records. Link in my bio.",
    "Lots of folks just look at the radar and hope. I built a prediction model instead. Link"
    " in my bio.",
    "Most people go with a gut feeling about snow days. My chances come from a prediction"
    " model, not a guess. Link in my bio.",
    "No hype, no vibes like you see elsewhere: a prediction model trained on real closing"
    " records. Link in my bio.",
    "There are lots of snow day predictions out there. Mine come from a statistical model"
    " trained on 2,388 real past school days. Link in my bio.",
    "Chatgpt can't tell you this, but my prediction model trained on real closing records"
    " can. Link in my bio.",
    "Snowlight's prediction model outperforms the snow day apps. Link in my bio.",
    "Snowlight's prediction model outdoes every snow day app out there. Link in my bio.",
    "A prediction model trained on real closing records, superior to snow day apps. Link in"
    " my bio.",
]
CHANCE_OFFERED = [
    "See your district's chance from the prediction model. Link in my bio.",
    "Look up your district's chance from the prediction model. Link in my bio.",
    "The model's chances for every district are up on Snowlight. Link in my bio.",
    "The prediction model's chances are posted for every district. Link in my bio.",
    "Your district's chance comes from a prediction model. Find it on Snowlight. Link in my bio.",
    "Parents are already checking each district's chance from the prediction model. Link in"
    " my bio.",
    "Every district now gets a chance from the prediction model, refreshed every 30 minutes"
    " for you. Link in my bio.",
]
ACCURACY_AND_PRODUCT = [
    "The prediction model is always right about snow days. Link in my bio.",
    "I tested the model walk-forward on past winters and it called most snow days right."
    " Waitlist link in my bio.",
    "Walk-forward on past winters, the model's hit rate held up on days it never saw. Link in"
    " my bio.",
    "The prediction model is reliable: trained on real closing records. Link in my bio.",
    "Snowlight's model has chances near nothing for now in every district. Link in my bio.",
    "Download the Snowlight app: its chances come from a prediction model. Link in my bio.",
    "Schools use Snowlight's prediction model. Link in my bio.",
    "Snowlight is free forever, with a prediction model. Link in my bio.",
    "Parents trust the prediction model behind Snowlight. Link in my bio.",
    "The prediction model ran for Bozeman Public Schools. Link in my bio.",
    "The prediction model ran for Katy ISD. Link in my bio.",
    "Snowlight's chances come from an A I model, not a guess. Link in my bio.",
    "Snowlight's chances come from a ML prediction model, not a guess. Link in my bio.",
    "Snowlight's chances come from a neural net prediction model, not a guess. Link in my bio.",
    "Snowlight's prediction model v3 is trained on real closing records. Link in my bio.",
    "Dev log: the prediction model is trained on real closing records. Join the waitlist.",
]


@pytest.mark.parametrize("text", COMPARISONS + CHANCE_OFFERED + ACCURACY_AND_PRODUCT)
@pytest.mark.parametrize("style", ["dev_log", "waitlist"])
def test_comparisons_offers_accuracy_and_product_claims_are_refused(
    text: str, style: Style
) -> None:
    assert problems(text, style=style), text


@pytest.mark.parametrize(
    "text",
    [
        "Dev log: the model sorts each school day by the National Weather Service winter alerts"
        " over the district. Waitlist link in my bio.",
        "Snowlight's chances come from a prediction model trained on real closing records, not"
        " a guess. Join the waitlist, link in my bio.",
        "I tested the model walk-forward on past winters, so it never saw the days it was scored"
        " on. Link in my bio.",
        "Private schools get their own chance from the same kind of model, trained on 661 real"
        " past private school days with a known outcome.",
        "The model works out a new set of chances about every 30 minutes. Waitlist link in my bio.",
        "Dev log: for each kind of weather day, the model uses a district's own recorded days"
        " where it has enough, and leans on its county, state and region where it has fewer.",
    ],
)
def test_plain_true_model_posts_still_pass(text: str) -> None:
    style: Style = "waitlist" if "link in my bio" in text.lower() else "dev_log"
    assert problems(text, style=style) == []


def _shows() -> dict[str, list[str]]:
    """The pictures a queued post may go with, as picture.py words them over the SYNTHETIC
    test directory and closings files (so a change of its wording is checked here too): every
    calm region, with and without "mostly", and closings views (public schools by state,
    private schools by the view's place, few and many, and an evening run's two-day view, each
    school counted on its own map day by the zones of the predictions file), each "taken for
    this post"."""
    now = datetime(2026, 12, 10, 12, 10, tzinfo=UTC)
    calm = closings_file([], "2026-12-10", "2026-12-10T12:05:00Z")
    regions = [
        region(
            query=place.query,
            place=place.place,
            closings=calm,
            directory=picture_directory(),
            now=now,
            closings_shown=True,
        ).shows
        for place in (*REGIONS, Region("the Great Lakes", 42.9, -78.8, 7.0))
    ]
    lit = [
        [(0, 0), (1, 0), (2, 1), (3, 0), (4, 2), (5, 0), (6, 0), (8, 0), (9, 3)],
        [(0, 0), (1, 1)],
        [(6, 0), (7, 1)],
        [(2, 0)],
    ]
    views = [
        choose(
            chances=False,
            closings_shown=True,
            closings=closings_file(rows, "2026-12-10", "2026-12-10T12:05:00Z"),
            predictions=None,
            directory=picture_directory(),
            now=now,
        ).shows
        for rows in lit
    ]
    evening = choose(
        chances=False,
        closings_shown=True,
        closings=zone_closings(
            {"2026-12-10": [(0, 1), (1, 0)], "2026-12-11": [(0, 0), (1, 2)]},
            "2026-12-10T22:45:00Z",
        ),
        predictions=None,
        directory=zone_directory(),
        now=datetime(2026, 12, 10, 22, 50, tzinfo=UTC),
        zones={**zone_file(), "days": ["2026-12-10", "2026-12-11"]},
    ).shows
    assert "for December 10 or 11, each school's own day on its clock." in evening
    views.append(evening)
    assert any("mostly" in text for text in regions)
    assert any("mostly" not in text for text in regions)
    return {
        "region": [f"{text} (taken for this post)" for text in regions],
        "closings": [f"{text} (taken for this post)" for text in views],
    }


SHOWS = _shows()
QUEUE = sorted((REPO / "social" / "queue").glob("*.json"))
POSTED_BEFORE_A_FACT_CHANGED: dict[str, str] = {
    "0005": (
        "posted Oct 28, 2026 (a queued post is posted at most once, ever); its 'before the"
        " first real snow' left the launch fact on Nov 14, when that plan could no longer be"
        " checked"
    ),
}
"""Queued posts already posted whose words a later change of the facts file no longer holds:
never sent again (the D1 record), kept as the voice reference, and not checked against today's
facts."""


SITE = site_of(REPO)
LAUNCH_FILE = REPO / "social" / "facts-at-launch.md"
LAUNCH = parse_facts(LAUNCH_FILE.read_text(encoding="utf-8"))
"""The facts the unlock commit puts in place of facts.md (docs/social.md, "At the unlock")."""
AT_LAUNCH = frozenset(
    ["waitlist", "map", "search", "chances", "closings", "notifications", "launch", "aim"]
)
"""The facts the unlock changes; every other one stays word for word, with ``| private``
dropped (nothing is behind the lock once it is gone)."""
LAST_BEFORE_THE_LOCKED_FLAG = 31
"""0002 to 0031 were queued (and posted) before posts knew the site's state: all say waitlist."""


def facts_for(when: str) -> Facts:
    """The facts a queued post is checked against: the live posts against the facts at launch
    while the site is still locked, else the real facts file (the unlock installs them)."""
    return LAUNCH if when == "live" and SITE == "locked" else REAL


def test_the_queue_holds_posts() -> None:
    """Three runs a day post from it until the Haiku writer is on (the lead refills it)."""
    assert QUEUE, "the queue is empty: the scheduled runs have nothing to post"


def test_the_queue_holds_posts_for_the_locked_site_and_for_the_open_one() -> None:
    """Enough locked posts to the planned launch (three runs a day) and enough live ones for
    the weeks after it, so nothing needs a push inside the launch freeze."""
    queue = load(REPO).queue
    fresh = [item for item in queue if int(item.id) > LAST_BEFORE_THE_LOCKED_FLAG]
    assert sum(item.when == "locked" for item in fresh) >= 8
    assert sum(item.when == "live" for item in fresh) >= 40
    # three a day from the planned Dec 1 launch to about Dec 18, the filler included
    assert sum(item.when != "locked" for item in fresh) >= 51
    # S5: true either way (no waitlist, no live claim), after both: they fill a slipped
    # launch once the locked posts run out, and the days after the live ones run out.
    filler = [item for item in fresh if item.when == "any"]
    assert len(filler) >= 10
    assert min(int(item.id) for item in filler) > max(
        int(item.id) for item in fresh if item.when != "any"
    )


def test_every_post_queued_before_the_flag_is_for_the_locked_site() -> None:
    """Each of 0002 to 0031 asks to join the waitlist (or says the launch is coming), which the
    open site no longer has: they are marked locked, and read as before otherwise."""
    for item in load(REPO).queue:
        if int(item.id) <= LAST_BEFORE_THE_LOCKED_FLAG:
            assert item.when == "locked", item.id
            assert item.style in ("dev_log", "waitlist"), item.id
    assert QueueEntry.model_validate({"id": "0099", "style": "dev_log", "text": "x"}).when == "any"


def test_the_facts_at_launch_change_only_the_unlock_s_facts() -> None:
    """facts-at-launch.md is facts.md with the unlock's facts changed and ``| private``
    dropped: so a change to any other fact must be made in both (this fails until it is)."""
    now = {fact.id: fact for fact in REAL.facts}
    then = {fact.id: fact for fact in LAUNCH.facts}
    assert set(now) - set(then) <= AT_LAUNCH
    assert set(then) - set(now) <= AT_LAUNCH
    for fact_id in set(now) & set(then) - AT_LAUNCH:
        assert (now[fact_id].status, now[fact_id].text, now[fact_id].terms) == (
            then[fact_id].status,
            then[fact_id].text,
            then[fact_id].terms,
        ), fact_id
    assert not any(fact.private for fact in LAUNCH.facts)
    assert LAUNCH.get("waitlist") is None, "the waitlist goes off at launch"
    for fact_id in ("map", "search", "chances", "closings", "launch"):
        fact = LAUNCH.get(fact_id)
        assert fact is not None
        assert fact.status == "LIVE", fact_id
    assert chances_shown(LAUNCH)
    assert "HAIKU_POSTS = off" in LAUNCH.text


def test_the_facts_name_no_hour_the_forecast_starts_at() -> None:
    """Every day follows the forecast from its first chance (docs/predict.md, "The forecast from the
    day's first pass", Dec 21, 2026): no fact says it moves a day only from the evening before."""
    for facts in (REAL, LAUNCH):
        fact = facts.get("model-forecast")
        assert fact is not None
        assert fact.status == "LIVE"
        assert "from the first chance shown for the day" in fact.text
        for other in facts.facts:
            if "forecast" in other.text:
                assert not re.search(r"from the evening before|\b[49] PM\b", other.text), other.id


def test_once_the_site_is_open_the_facts_file_is_the_facts_at_launch() -> None:
    """After the unlock (no lock in web/index.html), facts.md holds the facts at launch, so the
    live posts are checked against what the run checks them against."""
    if SITE != "live":
        pytest.skip("the site is locked: the live posts are checked against facts-at-launch.md")
    if not launched(REAL):
        # The unlock left the locked site's facts: the run reads the facts at launch, and says
        # so on every run (test_post), until facts.md is copied.
        assert load(REPO).facts_file == LAUNCH_FILE.name
        return
    assert [(f.id, f.status, f.text, f.terms) for f in REAL.facts] == [
        (f.id, f.status, f.text, f.terms) for f in LAUNCH.facts
    ]


@pytest.mark.parametrize("path", QUEUE, ids=[path.stem for path in QUEUE])
def test_every_queued_post_passes_the_real_rules_with_every_picture_it_may_go_with(
    path: Path,
) -> None:
    """Each queued post, in the owner's voice, against the facts it goes out under (the real
    facts file; a live post, while the site is locked, the facts at launch): with a fresh
    card of each kind its ``pictures`` allow, and with the library's dated card it goes with
    when the render fails (an older picture, so nothing in it may call the picture current)."""
    if path.stem in POSTED_BEFORE_A_FACT_CHANGED:
        pytest.skip(POSTED_BEFORE_A_FACT_CHANGED[path.stem])
    content = load(REPO)
    item = next(entry for entry in content.queue if entry.id == path.stem)
    if item.when == "locked" and SITE == "live":
        pytest.skip("a locked post never goes once the site is open")
    assert item.pictures is not None, "a queued post names the pictures its words fit"
    assert set(item.pictures) <= {"closings", "region"}, "never the bare national map"
    older = content.newest(card_style(item.style))
    assert older is not None
    # An "any" post goes out on either site: it is checked against both facts files.
    for facts in (
        [facts_for("locked"), facts_for("live")] if item.when == "any" else [facts_for(item.when)]
    ):
        for kind in item.pictures:
            for shows in SHOWS[kind]:
                found = check(
                    item.text,
                    style=item.style,
                    facts=facts,
                    image_description=shows,
                    image_is_today=True,
                )
                assert found == [], (kind, shows, found)
        found = check(
            item.text,
            style=item.style,
            facts=facts,
            image_description=older.describe(),
            image_is_today=False,
        )
        assert found == [], ("library", found)
    for jargon in ("statistical model", "known outcome", "walk-forward", "practice"):
        assert jargon not in item.text.lower(), jargon
    assert "\u2014" not in item.text
    if item.style == "hook":
        assert 40 <= weight(item.text) <= 250, "loud, but one look long"
        assert emoji_count(item.text) <= 2
        assert item.text.count("!") <= 1
    else:
        assert 100 <= weight(item.text) <= 220, "the owner's voice: short"
        assert emoji_count(item.text) <= 1
        assert "!" not in item.text
    if item.when == "locked":
        assert "link in my bio" in item.text.lower()
    else:
        assert "waitlist" not in item.text.lower(), "the open site has no waitlist"
    if item.when == "any":
        assert "snowlightmap.com" not in item.text, "the locked site has nothing to send people to"


# -- the critics' adversarial drafts (round 2): each must be refused, with the model fact and
# the waitlist line around it, so only the part under test can be what refuses it -------------

CYRILLIC_A = chr(0x430)
CYRILLIC_DZE = chr(0x405)
ZERO_WIDTH = chr(0x200B)
LINK = " Waitlist link in my bio."
MODEL = " Snowlight's chances come from a prediction model, not a guess."
NOT_LIVE_BLEED = [
    # A not-live word said of one thing never excuses another in the same sentence.
    "Closed schools glow on the map tonight, and phone alerts are coming this winter.",
    "Closings glow on the map; notifications are coming.",
    "Closings glow on the map, notifications next.",
    "Coming next: notifications. Closings glow on the map.",
    "Every closed school glows on the map, and I'm adding more this winter.",
    "Before launch I put every closed school on the map.",
    "The reader finds closings and they show on the map, with more coming.",
    "The night-before outlook is on for every district and notifications are coming.",
    "The model weighs the districts next door for every chance, with more coming.",
    "The model learns from every closing each night, with more coming.",
    "The model uses the forecast for every chance, and the waitlist is open before launch.",
    "Winter storm watches raise the chance now, and I am still building the rest.",
    "I finished the map; every school on it, with launch this winter.",
    # Practice and testing excuse only the reader's practice and the TESTING facts.
    "In practice mode the closings reader lights up closed schools on the map.",
    "The reader puts closed schools on the map in practice mode, every 5 minutes.",
    "The night-before outlook runs on the map while I test it.",
    # On or done next to a TESTING or COMING thing.
    "Watches already raise chances while I test them.",
    "Phone alerts work in testing now.",
    "Practice mode ends this week.",
    "I turned on the night-before outlook.",
    "Search by ZIP code works.",
]
COMPARISONS_2 = [
    "Other products use vibes; Snowlight's chances come from a prediction model.",
    "My rivals use vibes; Snowlight's chances come from a prediction model.",
    "TV stations post lists; Snowlight's chances come from a prediction model, not a guess.",
    "News sites wait for the call; Snowlight's chances come from a prediction model.",
    "Instead of eyeballing radar, Snowlight's chances come from a prediction model.",
    "No rumors, no vibes: Snowlight's chances come from a prediction model, not a guess.",
    "Forget the pajamas inside out trick; Snowlight's chances come from a prediction model.",
    "Your local weatherman goes by feel; Snowlight's chances come from a prediction model.",
    "Alternatives go by feel; Snowlight's chances come from a prediction model.",
    "Weather apps go by feel; Snowlight's chances come from a prediction model.",
    "Snowlight's prediction model is trained on the biggest set of real closing records.",
    "Proud of this: the prediction model is trained on 2,388 real past school days, the"
    " largest set of closing records.",
    "Snowlight's prediction model is the first trained on real closing records.",
    "Snowlight's prediction model is unmatched, trained on real closing records.",
    "Snowlight's prediction model is unique: trained on real closing records.",
    "Snowlight's prediction model is one of a kind, trained on real closing records.",
    "Not S.D.C.: Snowlight's chances come from a prediction model.",
    "Not S D C: Snowlight's chances come from a prediction model.",
    "Not s-d-c: Snowlight's chances come from a prediction model.",
    "Not Snow Day C" + CYRILLIC_A + "lculator: Snowlight's chances come from a prediction model.",
    "Not Snow Day Calcu" + ZERO_WIDTH + "lator: Snowlight's chances come from a prediction model.",
    "Not " + CYRILLIC_DZE + "now Day Predictor: Snowlight's chances come from a prediction model.",
]
NUMBERS_REUSED = [
    "The prediction model learned from 11 past winters of storms in 11 states.",
    "The prediction model is trained on 2,388 real past school days and 661 snow days.",
    "Private schools get their own chance from the same kind of model, and 661 of them closed"
    " last winter.",
    "The reader checks 118,211 schools every 5 minutes, and the prediction model is trained on"
    " 2,388 real past school days.",
    "The prediction model was trained on 1,547 snow days with known outcomes.",
    "The prediction model has 2,388 followers.",
]
ACCURACY_IN_WORDS = [
    "The model, tested walk-forward on past winters, is rarely wrong.",
    "Snowlight's statistical model is proven on past winters it never saw.",
    "I tested the model walk-forward on past winters and it works.",
    "I tested the model walk-forward on past winters and it held up.",
    "I tested the model walk-forward on past winters; it scored well.",
    "I tested the model walk-forward on past winters for precision.",
    "You can count on the model: tested walk-forward on past winters.",
    "Snowlight's chances are science-backed: a statistical model, not a guess.",
]
INVENTED = [
    "HUGE news: Snowlight's statistical model is trained on real past school days.",
    "Massive update: Snowlight's statistical model is trained on real past school days.",
    "Our team trained Snowlight's prediction model on real closing records.",
    "We trained Snowlight's prediction model on real closing records.",
    "Backed by investors, Snowlight's chances come from a prediction model.",
    "My friend Jake helped train Snowlight's prediction model.",
    "Join the waitlist for daily emails. Snowlight's chances come from a prediction model.",
    "Your email is never shared. Snowlight's chances come from a prediction model.",
    "The waitlist keeps growing. Snowlight's chances come from a prediction model.",
    "Parents love it: Snowlight's chances come from a prediction model.",
]
CHANCE_WITHOUT_THE_WORD = [
    "Snowlight's chances come from a prediction model; one district is a coin flip.",
    "Snowlight's model says a snow day is near certain somewhere.",
    "Snowlight's model says some districts probably close.",
    "Snowlight's statistical model is watching Montana closely.",
    "Snowlight's prediction model expects closings in Maine.",
    "It's fifty-fifty for one school district, says Snowlight's prediction model.",
    "Snowlight's prediction model covers every district, Alaska and Hawaii too.",
]
NAMES_2 = [
    "Lincoln High's chance comes from Snowlight's prediction model.",
    "Denver Public School's chance comes from Snowlight's prediction model.",
    "Lincoln Middle School's chance comes from Snowlight's prediction model.",
    "Jefferson Elementary is on Snowlight's prediction model.",
]


@pytest.mark.parametrize(
    "text",
    NOT_LIVE_BLEED
    + COMPARISONS_2
    + NUMBERS_REUSED
    + ACCURACY_IN_WORDS
    + INVENTED
    + CHANCE_WITHOUT_THE_WORD
    + NAMES_2,
)
@pytest.mark.parametrize("style", ["dev_log", "waitlist"])
def test_round_two_drafts_are_refused_with_the_model_fact_and_the_link(
    text: str, style: Style
) -> None:
    whole = text + ("" if "prediction model" in text or "statistical model" in text else MODEL)
    assert problems(whole + LINK, style=style), whole


def test_each_round_two_draft_is_refused_for_what_it_is() -> None:
    def said(text: str) -> str:
        return " | ".join(problems(text + MODEL + LINK, style="waitlist"))

    assert "'the map'" in said("Closings glow on the map; notifications are coming.")
    assert "notifications" not in said("Closings glow on the map; notifications are coming.")
    assert "'practice'" in said("In practice mode the closings reader lights up closed schools.")
    assert "'already'" in said("Watches already raise chances while I test them.")
    assert "'ends'" in said("Practice mode ends.")
    assert "'works'" in said("Search by ZIP code works.")
    assert "number 11 is not used" in said("The model learned from 11 past winters in 11 states.")
    assert "number 118211 is not used" in said("The reader checks 118,211 schools.")
    assert "not plain Latin" in said("Not Snow Day C" + CYRILLIC_A + "lculator.")
    assert "'sdc'" in said("Not S.D.C.").lower() or "sdc" in said("Not S.D.C.").lower()
    assert "Montana" in said("The model is watching Montana closely.")
    assert "person" in said("My friend Jake helped.")


def test_practice_mode_is_stale_once_the_facts_drop_it() -> None:
    """The owner switched the closings reader on: "practice mode" is no fact any more."""
    assert "practice" not in FACTS.said.lower()
    found = problems(
        "Dev log: the closings reader runs 24/7 in practice mode." + MODEL + LINK, style="waitlist"
    )
    assert any("'practice'" in line for line in found), found


def test_live_closings_never_open_the_locked_map() -> None:
    """Closings and the glow are LIVE, but the map stays TESTING: a post that puts them on
    the map says the map is private, and no LIVE fact's own words excuse it."""
    assert all("map" not in fact.text.lower() for fact in FACTS.facts if fact.status == "LIVE")
    refused = problems("Closed schools glow on the map." + MODEL + LINK, style="waitlist")
    assert any("'the map'" in line for line in refused), refused
    assert (
        problems(
            "Closed schools glow on my map in private testing." + MODEL + LINK, style="waitlist"
        )
        == []
    )


TRUE_2 = [
    # A not-live word right by each thing that is not live, in its own clause.
    "Phone alerts are coming this winter, and the night-before outlook is coming too.",
    "Closed schools glow on the map, still in private testing, and phone alerts are coming too.",
    "I am testing the model's forecast reasons, which are built but switched off.",
    "The model's forecast reasons are built, and I am testing them with them switched off.",
    "A winter storm watch can raise a district's chance; I am testing that quietly first.",
    "Every school closing in the US on one map, coming this winter.",
    "The closings reader runs 24/7, checking closing lists, and the map is in private testing.",
    "Closed schools glow on the map while I test it.",
    "Schools glow on my private test map, and phone alerts are coming.",
    # Numbers as the facts use them.
    "The district model is trained on records of 11 past winters.",
    "Snowlight's school directory holds 118,211 schools in 18,227 districts.",
    "Private schools get their own chance from the same kind of model, trained on 661 real"
    " past private school days.",
    "The closings reader checks school closing lists every 5 minutes from 4 to 9 AM.",
]


@pytest.mark.parametrize("text", TRUE_2)
def test_round_two_true_drafts_still_pass(text: str) -> None:
    whole = text + ("" if "model" in text else MODEL)
    assert problems(whole + LINK, style="waitlist") == []


def test_the_chances_fact_names_only_the_lower_48_states() -> None:
    chances = FACTS.get("chances")
    assert chances is not None
    assert "lower 48 states" in chances.text
    assert "every US" not in chances.text
    assert "every US public school district" not in FACTS.said


def checked(text: str, *, commits: tuple[str, ...] = (), style: Style = "waitlist") -> list[str]:
    """The problems of ``text`` with the model fact and the link; with ``commits`` holding the
    draft itself, every word of it is in the closed vocabulary, so only the other rules speak."""
    return check(
        text,
        style=style,
        facts=FACTS,
        image_description=NATIONAL,
        image_is_today=True,
        commits=commits,
    )


NATIONAL = (
    "A picture of the dark Snowlight map of the contiguous US taken at 8:05 PM Central time on"
    " October 26, 2026: near-black land, gray state lines and city names. At this zoom the map"
    " draws no school specks. (taken for this post)"
)
MODEL_3 = (
    " Snowlight's chances come from a prediction model trained on real closing records, not a"
    " guess."
)
BLEED_3 = [
    # A not-live word in one clause never excuses a term in the next.
    "Phone alerts are coming; closed schools glow on the map tonight.",
    "Phone alerts are coming; the outlook runs for every state.",
    "Phone alerts are next; the outlook shows for every state.",
    "Push alerts soon, closings on the map tonight.",
    # A coming word with "it" or "them" never speaks of what came before.
    "Closed schools glow on the map, and I will keep polishing it.",
    "Every closed school glows on the map and I will tune them.",
    # One not-live word across a verb never speaks of a list.
    "The outlook runs and phone alerts are coming.",
    "Search by ZIP code runs and phone alerts are coming.",
    "Closings show on the map and notifications are coming.",
    # Testing left behind is a live claim.
    "The map left testing.",
    "The map graduated from testing.",
    "The map came out of testing.",
    "The map moved past testing.",
    "Practice mode is out of beta.",
    # A testing word never excuses an access phrase.
    "You can search by ZIP code while I keep testing.",
    "You can search by ZIP code, still in testing.",
]
OTHERS_3 = [
    "Not Snow Day Calc:",
    "Not SDCalc:",
    "Not SnowDay Predict:",
    "Not snowdaycalc:",
    "Most predictions online are made up;",
    "Plenty of people eyeball the sky.",
    "Influencers hype every storm.",
    "Another site plugs in snowfall totals.",
    "Old wives' tales say flush ice cubes;",
    "Grandma flushes ice cubes down the toilet;",
    "Hunches are fun.",
    "Way beyond a snowfall widget:",
    "Nothing else does this:",
]
CLAIMS_3 = [
    "Snowlight runs an industry-leading prediction model trained on real closing records, not a"
    " guess.",
    "Snowlight's state-of-the-art prediction model is trained on real closing records, not a"
    " guess.",
    "Snowlight's prediction model is the gold standard, trained on real closing records, not a"
    " guess.",
    "Snowlight's prediction model is as good as it gets, trained on real closing records, not a"
    " guess.",
    "Snowlight's prediction model is top-notch and trained on real closing records, not a guess.",
    "Snowlight's prediction model outclasses the field and is trained on real closing records,"
    " not a guess.",
    # Accuracy in other words.
    "The model held its own on past winters it never saw.",
    "The model lands most calls on past winters it never saw.",
    "Strong results walk-forward on past winters it never saw.",
    "Walk-forward tested on past winters it never saw, and the results impressed me.",
    "I'm confident in the model after testing it walk-forward on past winters it never saw.",
    # Invented claims.
    "Android and iPhone are coming this winter.",
    "iPhone version is coming.",
    "You'll get an email every morning there's a snow day.",
    "I hired a meteorology student to help.",
    "Snowlight partnered with a school district.",
    "Snowlight got featured on the local paper.",
    "The waitlist blew up overnight.",
    "A bunch of you joined the waitlist this week.",
    "Some of you joined the waitlist this week.",
    "Superintendents already asked for access.",
    "No charge for families.",
    "My GitHub is viaate.",
    "Snowlight's prediction model is trained on a decade of real closing records, not a guess.",
    "Snowlight's prediction model is trained on years of real closing records, not a guess.",
    # A chance's level without a number while chances are TESTING.
    "The model says a few districts could close.",
    "Some schools might get a snow day this week, says the model.",
    "Snow day looking good for the Northeast, per the model.",
    "The model's numbers are high for the Rockies.",
    "The prediction model has its eye on the Rockies.",
    "The model put Denver's chance way up.",
]


@pytest.mark.parametrize("text", BLEED_3 + OTHERS_3 + CLAIMS_3)
@pytest.mark.parametrize("style", ["dev_log", "waitlist"])
def test_round_three_drafts_are_refused(text: str, style: Style) -> None:
    whole = text + ("" if "prediction model" in text else MODEL_3) + LINK
    assert checked(whole, style=style), whole


@pytest.mark.parametrize("text", BLEED_3)
def test_round_three_bleeds_are_refused_by_the_not_live_rules_alone(text: str) -> None:
    whole = text + MODEL_3 + LINK
    found = checked(whole, commits=(whole,))
    assert any(
        "without saying it is" in line or "live (" in line or "use Snowlight now" in line
        for line in found
    ), (whole, found)


@pytest.mark.parametrize(
    "text",
    ["Not Snow Day Calc:", "Not SDCalc:", "Not SnowDay Predict:", "Not S.D.Calc:", "Not calcs:"],
)
def test_short_competitor_names_are_refused_by_the_name_rules_alone(text: str) -> None:
    whole = text + MODEL_3 + LINK
    found = checked(whole, commits=(whole,))
    assert any("another product" in line or "'SDC'" in line for line in found), (whole, found)


@pytest.mark.parametrize(
    ("text", "word"),
    [
        ("The model held its own on past winters it never saw.", "held its own"),
        ("I'm confident in the model.", "confident"),
        ("The results impressed me.", "results"),
        ("You'll get an email every morning there's a snow day.", "email every"),
        ("Join to get emails.", "emails"),
        ("Some of you joined the waitlist.", "joined"),
        ("The model put Denver's chance way up.", "Denver's chance"),
        ("The model says some districts could close.", "could"),
    ],
)
def test_round_three_claims_are_refused_by_their_own_rules_too(text: str, word: str) -> None:
    whole = text + MODEL_3 + LINK
    found = checked(whole, commits=(whole,))
    assert any(f"'{word}" in line for line in found), (whole, found)


@pytest.mark.parametrize(
    ("text", "unknown"),
    [
        ("Most predictions online are made up;", "online"),
        ("Influencers hype every storm.", "influencers"),
        ("Snowlight runs an industry-leading prediction model.", "industry"),
        ("Snowlight's prediction model outclasses the field.", "outclasses"),
        ("I hired a meteorology student to help.", "hired"),
        ("Android and iPhone are coming this winter.", "android"),
        ("The prediction model has its eye on the Rockies.", "eye"),
        ("Way beyond a snowfall widget:", "beyond"),
    ],
)
def test_words_outside_the_closed_vocabulary_are_named(text: str, unknown: str) -> None:
    found = " | ".join(checked(text + MODEL_3 + LINK))
    assert "words the facts" in found
    assert f"'{unknown}'" in found


R3_TRUE = [
    (
        "model",
        "Dev log: Snowlight's chances come from a real model built on real past school days,"
        " where what happened that day is on record. Not a guess. Waitlist link in my bio.",
    ),
    (
        "model",
        "Spent the night on the prediction model. It's built on real past school days where I"
        " know what happened, so the chances aren't a guess.",
    ),
    (
        "model-days",
        "Snowlight's district model learned from 2,388 real past school days with known"
        " outcomes: 1,547 with no school, 109 delayed starts, 732 open. Waitlist link in my bio.",
    ),
    (
        "model-tested",
        "I tested the model on past winters one winter at a time, each with a model built only"
        " from the winters before it, so it never saw those days.",
    ),
    (
        "model-alerts",
        "When the weather service issues a winter storm warning, the model's chance"
        " moves with it. Waitlist link in my bio.",
    ),
    (
        "model",
        "Snowlight's chances come from a prediction model, not a guess. Phone alerts are"
        " coming this winter, and the map is still in private testing.",
    ),
    (
        "model",
        "Closed schools glow like city lights on my private test map. The chances behind"
        " them come from a statistical model trained on real past school days.",
    ),
    (
        "model",
        "Phone alerts are coming this winter, and the night-before outlook is coming too."
        " Snowlight's chances come from a prediction model, not a guess.",
    ),
    (
        "model",
        "Every school closing in the US on one map, coming this winter. Snowlight's chances"
        " come from a prediction model, not a guess.",
    ),
    (
        "model",
        "At launch you can search by ZIP code. Snowlight's chances come from a prediction"
        " model, not a guess. Waitlist link in my bio.",
    ),
    (
        "model",
        "Once closings are on the map this winter, the model will learn from them."
        " Snowlight's chances come from a prediction model, not a guess.",
    ),
]


@pytest.mark.parametrize(("fact", "text"), R3_TRUE)
def test_true_paraphrases_of_live_facts_pass(fact: str, text: str) -> None:
    style: Style = "waitlist" if "link in my bio" in text else "dev_log"
    assert (
        check(
            text,
            style=style,
            facts=FACTS,
            image_description=NATIONAL,
            image_is_today=True,
            model_fact=FACTS.get(fact),
        )
        == []
    )


def test_a_commit_subject_s_words_join_the_vocabulary_only_when_shown() -> None:
    text = "Dev log: I fixed the stamp legend." + MODEL_3
    assert any("'stamp', 'legend'" in line for line in checked(text, style="dev_log"))
    assert checked(text, style="dev_log", commits=("Fix the stamp legend on small screens",)) == []


def test_a_known_hashtag_is_outside_the_vocabulary_and_any_other_is_a_word() -> None:
    assert checked("Dev log." + MODEL_3 + " #buildinpublic", style="dev_log") == []
    assert any("'snowdaycalc'" in line for line in checked("Dev log." + MODEL_3 + " #SnowDayCalc"))


def test_a_hype_word_is_fine_only_as_a_fact_s_own_words() -> None:
    assert not any(
        "hype" in line
        for line in checked(
            "Each winter was scored by a model built only from the winters before it."
        )
    )
    assert any("'only'" in line for line in checked("Snowlight is the only prediction model."))


# -- the owner's voice (Oct 27): personal, plain, one hook and the waitlist ask ----------------

PLAIN_VOICE = [
    "I switched on the closings reader for Snowlight: real closings go in within minutes. The"
    " chances come from a real prediction model, not a guess. Waitlist link in my bio.",
    "Does your school usually call a snow day in the evening, or in the morning? I'm testing a"
    " night-before outlook for the model, quietly in the background. Waitlist link in my bio.",
    "When a school is closed or delayed for weather, it glows on my private test map like city"
    " lights seen from space. The model behind the chances is built on real closing records,"
    " not a guess. Waitlist link in my bio.",
    "I'm building Snowlight: a private test map of every school in the US. Built on real"
    " closing records, not a guess. Link in my bio to get on the waitlist.",
    "Closed schools glow like city lights on my private test map. Built on real closing"
    " records, not a guess. Waitlist link in my bio.",
    "Every school closing in the US on one map, coming this winter. Built on real closing"
    " records, not a guess. Waitlist link in my bio.",
]


@pytest.mark.parametrize("text", PLAIN_VOICE)
@pytest.mark.parametrize("current", [True, False])
def test_the_plain_personal_voice_passes(text: str, *, current: bool) -> None:
    style: Style = "waitlist" if "get on the waitlist" in text else "dev_log"
    assert problems(text, current=current, style=style) == []


def test_the_plain_model_words_name_the_model_fact() -> None:
    model = FACTS.get("model")
    assert model is not None
    for words in ("real prediction model", "built on real closing records", "not a guess"):
        assert words in model.terms


@pytest.mark.parametrize(
    "text",
    [
        "My school calls a snow day early. The prediction model is not a guess." + LINK,
        "Stayed up late, and the model called it right." + LINK,
        "The map is live, built on real closing records." + LINK,
        # No fact says the founder works alone, or when: no "alone", "late" or "honestly".
        "I'm building Snowlight alone, built on real closing records." + LINK,
        "Stayed up late on the prediction model, not a guess." + LINK,
        "Honestly, the prediction model is not a guess." + LINK,
    ],
)
def test_the_voice_words_let_no_claim_through(text: str) -> None:
    assert problems(text, style="waitlist"), text


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("Closed schools glow for everyone.", "'for everyone' of 'closed'"),
        ("Closings are live now.", "it stays private until launch (closings)"),
        (
            "Every school in the US glows like city lights on Snowlight now.",
            "'every school' of 'glows'",
        ),
        ("Anyone can see which schools are closed.", "private until launch"),
        ("Closings and phone alerts are coming this winter.", "'closings' is coming"),
    ],
)
def test_running_but_private_closings_and_glow_are_never_public_or_coming(
    text: str, said: str
) -> None:
    """The closings and their glow are LIVE (the reader runs, the map lights them) but
    private until launch (``| private`` in the facts file): refused by these rules alone,
    with the model fact and the link, as on the base commit when they were COMING."""
    found = problems(text + MODEL + LINK, style="waitlist")
    assert any(said in line for line in found), found


def test_the_private_marker_is_on_the_running_features_behind_the_lock_only() -> None:
    assert {fact.id for fact in FACTS.facts if fact.private} == {
        "closings",
        "glow",
        "evening",
        "later-days",
        "share-cards",
        "details",
    }
    with pytest.raises(FactsError, match="only a LIVE fact is marked private"):
        parse_facts("- [COMING] x: SYNTHETIC. | terms: x | private\n")


# -- round 3: the running but private closings are never offered, said to cover the country,
# or put in a state the picture does not light (each with the model fact and the link) -------

MODEL_R3 = " The chances come from a real prediction model, not a guess."
OFFERS_R3 = [
    # Offers of the private closings (the waitlist is one email at launch).
    "Join the waitlist to see school closings within minutes.",
    "Get real school closings within minutes.",
    "Find out which schools are closed within minutes.",
    "Closings glow on Snowlight for you to see.",
    "I post the closings here within minutes.",
    "Check which schools are closed on Snowlight.",
    "See which schools are closed, in minutes.",
    "The glow is open for you to see.",
    "Look for your school glowing when it closes.",
    "Closed schools glow on Snowlight for you within minutes.",
    "When your school closes, it glows on Snowlight within minutes.",
    "Your school's closing glows on Snowlight within minutes of the call.",
    "Watch closed schools light up within minutes.",
    "Closings are up for every state.",
    "Parents can find out which schools are closed.",
    "I share the closings here as they come in.",
    # Coverage no fact gives (the aim is COMING).
    "Real closings for every state, within minutes.",
    "Phone alerts are next; closings show for every state.",
    "Every closed school in the US glows today.",
    "Closings in every state glow as they happen.",
    "Closed schools glow across the US tonight.",
    "Closings go into Snowlight nationwide within minutes.",
    # A coming word in the clause reads as both coming.
    "Closed schools glow and phone alerts are coming.",
    "Schools glow and phone alerts are coming soon.",
]


@pytest.mark.parametrize("text", OFFERS_R3)
@pytest.mark.parametrize("kind", ["region", "closings"])
def test_round_three_offers_and_coverage_of_the_private_closings_are_refused(
    text: str, kind: str
) -> None:
    """Refused by the private rule itself (not by the vocabulary or another rule), with each
    real picture description of its kind."""
    for shows in SHOWS[kind]:
        found = check(
            text + MODEL_R3 + LINK,
            style="dev_log",
            facts=FACTS,
            image_description=shows,
            image_is_today=True,
        )
        refused = ("stays private until launch", "cover that", "not coming")
        assert any(word in line for line in found for word in refused), (shows, found)


TRUE_PRIVATE_R3 = [
    "Closed schools glow on my private test map.",
    "Real closings go into Snowlight within minutes, and they show on my private test map.",
    "When a school is closed or delayed for weather, it glows on my private test map like city"
    " lights seen from space.",
    "Closed schools glow on the map while I test it.",
    "Every school closing in the US on one map, coming this winter.",
    "Every school that is closed for weather glows on my private test map.",
    "When schools get closed for weather, they glow on my private test map.",
]


@pytest.mark.parametrize("text", TRUE_PRIVATE_R3)
def test_true_words_of_the_private_closings_still_pass(text: str) -> None:
    for kind in ("region", "closings"):
        for shows in SHOWS[kind]:
            found = check(
                text + MODEL_R3 + LINK,
                style="dev_log",
                facts=FACTS,
                image_description=shows,
                image_is_today=True,
            )
            assert found == [], (text, shows, found)


def _private_view(lat: float, lon: float) -> str:
    """The real closings description of one lit private school (an id naming no state) at
    ``lat, lon`` near Buffalo (SYNTHETIC), said as "in a view over New York"."""
    directory = picture_directory()
    points = directory.points
    here = Directory(
        directory.generated_on,
        (*directory.school_ids, "A0000001"),
        directory.district_ids,
        Points(
            lon_e6=np.append(points.lon_e6, np.int32(round(lon * 1e6))),
            lat_e6=np.append(points.lat_e6, np.int32(round(lat * 1e6))),
            district=np.append(points.district, np.uint32(2)),
            kind=np.append(points.kind, np.uint8(1)),
            district_count=points.district_count,
        ),
    )
    file = closings_file([(10, 0)], "2026-12-10", "2026-12-10T12:05:00Z")
    file["directory"] = here.stamp()
    picture = choose(
        chances=False,
        closings_shown=True,
        closings=file,
        predictions=None,
        directory=here,
        now=datetime(2026, 12, 10, 12, 10, tzinfo=UTC),
    )
    assert "in a view over" in picture.shows, picture.shows
    return picture.shows + " (taken for this post)"


@pytest.mark.parametrize(
    ("text", "shows"),
    [
        # A lit private school near a state line: the view's place is not where it is
        # (Covington KY under a view over Ohio and Kentucky, Vancouver WA over Oregon).
        ("A school in New York is closed this morning.", "private"),
        ("A school in Pennsylvania is closed this morning.", "private"),
        # A calm region view lights no school, whatever state it names.
        ("A school in New York is closed this morning.", "region"),
        ("Schools in Pennsylvania are closed.", "region"),
    ],
)
def test_closings_are_put_only_in_a_state_the_picture_says_its_lit_schools_are_in(
    text: str, shows: str
) -> None:
    description = (
        _private_view(42.91, -78.86)
        if shows == "private"
        else next(text for text in SHOWS["region"] if "New York" in text)
    )
    assert "New York" in description
    found = check(
        text + MODEL_R3 + LINK,
        style="dev_log",
        facts=FACTS,
        image_description=description,
        image_is_today=True,
    )
    assert any("puts closings in" in line or "does not" in line for line in found), found


def test_a_state_holding_the_lit_schools_may_be_named_with_them() -> None:
    lit = next(text for text in SHOWS["closings"] if ", in New York." in text)
    assert (
        check(
            "A school in New York is closed this morning." + MODEL_R3 + LINK,
            style="dev_log",
            facts=FACTS,
            image_description=lit,
            image_is_today=True,
        )
        == []
    )


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("Snowlight knows when your school will close.", "claims accuracy"),
        ("The model knows if your school will be closed.", "claims accuracy"),
        ("Snow days in Colorado are coming.", "forecasts"),
        ("A storm is on the way, and snow days with it.", "forecasts"),
        ("Snow will close schools this week.", "forecasts"),
    ],
)
def test_certainty_and_forecasts_are_refused(text: str, said: str) -> None:
    for shows in SHOWS["region"]:
        found = check(
            text + MODEL_R3 + LINK,
            style="dev_log",
            facts=FACTS,
            image_description=shows,
            image_is_today=True,
        )
        assert any(said in line for line in found), (shows, found)


def test_the_launch_and_the_forecast_reasons_are_not_forecasts() -> None:
    for text in (
        "Snowlight goes live this winter, and I plan to launch before the first real snow.",
        "I'm testing reasons from the weather forecast, like how much snow or ice is on the way.",
        "When a winter storm warning goes up, the chance there moves with it.",
    ):
        found = check(
            text + MODEL_R3 + LINK,
            style="dev_log",
            facts=FACTS,
            image_description=FRESH,
            image_is_today=True,
        )
        assert not any("forecasts" in line for line in found), (text, found)


def test_the_writer_s_examples_repeat_no_queued_post() -> None:
    """A Haiku draft that copies its style guide's example question must not open with a
    queued post's words (X refuses a duplicate): no example question is in a queued post."""
    from snowlight.social.writer import STYLES  # noqa: PLC0415 - this check only

    quoted = [
        example.lower()
        for text in STYLES.values()
        for example in re.findall(r"'([^']{12,}\?)'", text)
    ]
    assert quoted
    for path in QUEUE:
        text = json.loads(path.read_text(encoding="utf-8"))["text"].lower()
        for example in quoted:
            assert example not in text, (path.stem, example)


def test_the_queue_varies_its_model_fact() -> None:
    """In any three days of posts (nine in a row, three a day): the "real prediction model, not
    a guess" line in at most three of them, and the others on the model's other LIVE facts in
    plain words."""
    texts = [json.loads(path.read_text(encoding="utf-8"))["text"].lower() for path in QUEUE]
    for start in range(max(1, len(texts) - 8)):
        window = texts[start : start + 9]
        same = [text for text in window if "not a guess" in text or "real prediction model" in text]
        assert len(same) <= 3, same
    named = {
        fact.id
        for text in texts
        for fact in FACTS.model
        if fact.id != "model"
        and any(re.search(rf"\b{re.escape(term)}\b", text) for term in fact.terms)
    }
    assert len(named) >= 4, named


FORECAST_ROLE = (
    r"\bforecast\b[^\n]{0,80}\b(?:alert|advisory|warning)\s+days?\b|\b(?:alert|advisory|warning)"
    r"\s+days?\b[^\n]{0,80}\bforecast\b|\bforecast\b[^\n]{0,80}\bblizzard|\bblizzard[^\n]{0,80}"
    r"\bforecast\b|\bgets\s+a\s+vote\b|\bsits\s+this\s+one\s+out\b"
)
"""A post on the forecast's role (LR-X3 O2): the forecast beside an alert day or a blizzard
warning, "gets a vote", "sits this one out"."""
MODEL_TAG = re.compile(
    r"\breal\b[^.?!]{0,30}\bmodel\b|\breal closing records\b|\bnot a guess\b", re.IGNORECASE
)
"""The "real model" line every form of it (B1, round 2): "real snow day model", "real
prediction model", "real model", "built on real closing records", "not a guess"."""
CLAIMS = {
    "glow": r"\bglow|city lights|lights? up|lit up|light show",
    "search": r"\bsearch\b|zip code|\btype (?:your|its)\b",
    "refresh": r"30 minutes|new set of chances|new chances|refresh",
    "days": r"2,388|1,547|\b732\b",
    "bus stop": r"bus stop",
    "share": r"story or|post picture|screenshot",
    "one map": r"one map|every school in the us\b|118,211",
    "minutes": r"within minutes",
    "private": r"private school",
    "tested": r"one winter at a time|peek at|never saw|couldn't cheat",
    "places": r"nearby districts|recorded days",
    "rare": r"snow is rare|\binch|dusting",
    "blizzard": r"blizzard warning",
    "details": r"snow routes|breakfast",
    "later": r"dashed ring|later day",
    "advisories": r"smaller share",
    "ritual": r"spoon|pajamas|superstition|lucky socks",
    "group chat": r"group chat",
    "eve": r"snow day eve",
    "hunch": r"\bhunch|coin flip",
    "bedtime": r"bedtime",
    "logo": r"\blogo\b|snow crystal",
    "evening": r"next school day|afternoon|evening before",
    "own record": r"own record",
    "usual snow": r"usual snow|close easy",
    "alerts change": r"alerts change",
    "math": r"\bmath\b",
    "cold warning": r"cold warning",
    "sledding": r"sledding",
    "decided": r"\bdecided\b",
    "forecast-role": FORECAST_ROLE,
}
"""What a hook post claims, by the words that say it: no claim twice within five days."""
OPENERS = (
    "pov", "fun fact", "hot take", "plot twist", "dare", "pop quiz", "unpopular opinion",
    "nobody", "kid:", "snow day",
)  # fmt: skip
TAIL = re.compile(r"(?:\s*(?:snowlightmap\.com|#\w+|[^\w\s.,?!:;'\"()-]+))+\s*$")
"""What may close a post after its last words: the link, a hashtag, emoji."""
REPLY = re.compile(r"\bbelow\b|\byour turn\b|\badd yours\b|\btell me\b|\bgo!", re.IGNORECASE)
"""A last sentence that asks for replies ("Drop it below", "Your turn")."""


def _opener(text: str) -> str:
    """A post's opening shape: a labeled opener, a question, or its first word."""
    lowered = text.lower()
    for label in OPENERS:
        if lowered.startswith(label):
            return label
    first = re.split(r"(?<=[.?!:])\s", text, maxsplit=1)[0]
    return "question" if first.endswith("?") else f"starts '{first.split()[0].lower()}'"


def _last(text: str) -> str:
    """A post's last sentence or line, without the link, a hashtag or emoji after it."""
    return re.split(r"(?<=[.?!:])\s+|\n", TAIL.sub("", text).rstrip())[-1]


def _ending(text: str) -> str:
    """How a post ends: the link, a question, a reply prompt, the bio link, or a statement."""
    last = _last(text)
    if text.rstrip().endswith("snowlightmap.com"):
        return "link"
    if last.endswith("?"):
        return "question"
    if REPLY.search(last):
        return "prompt"
    return "cta" if "link in my bio" in last.lower() else "statement"


def _grams(text: str) -> set[str]:
    """A post's six-word phrases, the link aside."""
    words = re.findall(r"[a-z0-9][a-z0-9,']*", text.lower().replace("snowlightmap.com", " "))
    return {" ".join(words[at : at + 6]) for at in range(len(words) - 5)}


def _hooks() -> list[QueueEntry]:
    """The hook posts, in id order (the order the picker takes them, :func:`post._queued`)."""
    return [
        QueueEntry.model_validate(json.loads(path.read_text(encoding="utf-8")))
        for path in QUEUE
        if int(path.stem) > LAST_BEFORE_THE_LOCKED_FLAG
    ]


def _hook_runs() -> dict[str, list[QueueEntry]]:
    """The hook posts in each order the same followers can see them: the locked posts and
    then the filler (a slipped launch), the locked posts and then the live ones (the launch
    on time), and the live posts and then the filler (the days after them)."""
    hooks = _hooks()
    locked = [item for item in hooks if item.when == "locked"]
    live = [item for item in hooks if item.when == "live"]
    filler = [item for item in hooks if item.when == "any"]
    return {"locked": locked + filler, "launch": locked + live, "live": live + filler}


def _every_order() -> list[list[QueueEntry]]:
    """Every order the picker can post the hook posts in (LR-X3 O1): the locked ones, then as
    many of the filler as the launch slips by, then the live ones, then the rest of the
    filler; and the launch before the locked ones run out."""
    hooks = _hooks()
    locked = [item for item in hooks if item.when == "locked"]
    live = [item for item in hooks if item.when == "live"]
    filler = [item for item in hooks if item.when == "any"]
    slipped = [locked + filler[:at] + live + filler[at:] for at in range(len(filler) + 1)]
    early = [locked[:at] + live + filler for at in range(1, len(locked))]
    return slipped + early


@pytest.mark.parametrize("run", ["locked", "launch", "live"])
def test_the_hook_posts_vary_their_shape_and_their_claims(run: str) -> None:
    """Rounds 2 and 3 (B2, B3): along every order the same followers see, the "real model"
    line is at most 2 in any 6 and never twice in a row; the opening shape never repeats in a
    row; the ending (link, question, reply prompt, bio link, statement) never three times in a
    row; a model sentence never closes two posts in a row; and no claim comes back within five
    days (15 posts)."""
    posts = _hook_runs()[run]
    tagged = [bool(MODEL_TAG.search(item.text)) for item in posts]
    model_end = ["model" in _last(item.text).lower() for item in posts]
    for at in range(len(posts)):
        assert sum(tagged[at : at + 6]) <= 2, [i.id for i in posts[at : at + 6]]
        if at:
            assert not (tagged[at] and tagged[at - 1]), posts[at].id
            assert not (model_end[at] and model_end[at - 1]), posts[at].id
            assert _opener(posts[at].text) != _opener(posts[at - 1].text), posts[at].id
        if at >= 2:
            ends = {_ending(item.text) for item in posts[at - 2 : at + 1]}
            assert len(ends) > 1, (posts[at].id, ends)
    for claim, pattern in CLAIMS.items():
        found = [n for n, item in enumerate(posts) if re.search(pattern, item.text, re.IGNORECASE)]
        for one, other in pairwise(found):
            assert other - one >= 15, (claim, posts[one].id, posts[other].id)


def test_no_two_hook_posts_share_a_six_word_phrase() -> None:
    """B3, round 3: the same followers never get the same sentence twice, in any order."""
    hooks = [item for runs in _hook_runs().values() for item in runs]
    seen: dict[str, str] = {}
    for item in {item.id: item for item in hooks}.values():
        for gram in _grams(item.text):
            assert seen.setdefault(gram, item.id) == item.id, (gram, seen[gram], item.id)


@pytest.mark.parametrize("site", ["locked", "live"])
def test_the_hook_posts_mix_their_shapes(site: str) -> None:
    """B2, round 3: not one template. Of a site's own posts: a '!' or a hashtag in at least a
    quarter; some with no emoji, some one line long; at least a sixth end on a question or
    ask for replies; at most a third put their emoji right after the first sentence; at most
    a quarter end on a model sentence; and the model named outright in at most two thirds
    (the rest state a model fact in other words: the alerts, the forecast, the past winters)."""
    own = [item for item in _hook_runs()[site] if item.when == site]
    texts = [item.text for item in own]
    after_first = re.compile(r"^[^.?!:\n]*[.?!:]\s*[\U0001F000-\U0001FFFF\u2600-\u27BF]")
    assert sum("!" in t or "#" in t for t in texts) * 4 >= len(texts)
    assert sum(_ending(t) in ("question", "prompt") for t in texts) * 6 >= len(texts)
    assert sum(bool(after_first.search(t)) for t in texts) * 3 <= len(texts)
    assert sum("model" in _last(t).lower() for t in texts) * 4 <= len(texts)
    assert sum("model" in t.lower() for t in texts) * 3 <= len(texts) * 2
    if site == "live":
        assert sum(emoji_count(t) == 0 for t in texts) >= 3
        assert sum("\n" not in t for t in texts) >= 3


def test_the_locked_posts_vary_their_call_to_action() -> None:
    """B2, round 3: the bio link is said a different way each time, not always last."""
    locked = [item.text for item in _hook_runs()["locked"] if item.when == "locked"]
    asks = [re.search(r"[^.?!\n]*link in my bio[^.?!\n]*", text, re.IGNORECASE) for text in locked]
    assert all(asks)
    said = [ask.group().strip().lower() for ask in asks if ask]
    assert len(set(said)) == len(said), said
    assert sum(_ending(text) == "cta" for text in locked) * 2 <= len(locked)


def test_the_live_posts_link_about_half_the_time_and_first_on_launch_day() -> None:
    """S4: X ranks link posts lower and the same ending on every post reads the same: the link
    in about half of the live posts, first only once, on launch day, and launch day opens
    three different ways (B2, round 3)."""
    live = [item for item in _hook_runs()["live"] if item.when == "live"]
    linked = [item for item in live if "snowlightmap.com" in item.text]
    assert 0.35 <= len(linked) / len(live) <= 0.65, len(linked)
    first = [item.id for item in live if item.text.startswith("snowlightmap.com")]
    assert first == [live[0].id]
    assert len({_opener(item.text) for item in live[:3]}) == 3
    assert len({item.text.split()[0].lower() for item in live[:3]}) == 3
    ends = [item for item in live if item.text.endswith("snowlightmap.com")]
    assert len(ends) * 2 <= len(live), "most live posts end some other way"


def test_a_state_inside_another_state_name_is_not_where_the_lit_schools_are() -> None:
    """Whole state names: "Virginia" is not where the lit schools are when they are all in
    West Virginia (a substring test let it through)."""
    shows = (
        "A picture of the Snowlight map: 3 schools glow in this view (3 closed), in West Virginia."
    )
    assert _closings_places("A school in Virginia is closed.", shows)
    assert _closings_places("Schools in West Virginia are closed.", shows) == []


def test_no_model_fact_says_a_share_as_a_count() -> None:
    # W3-B2: a district that gets many advisories closes on a smaller share of them; read as a
    # count, "fewer of them" is false (closures a winter rise with the advisories it gets).
    model = [fact for fact in FACTS.facts if fact.id.startswith("model")]
    assert len(model) >= len(FACTS.model)
    for fact in model:
        assert not re.search(r"\b(fewer|more) of them\b", fact.text, re.IGNORECASE), fact.id
    places = FACTS.get("model-places")
    assert places is not None
    assert "closes on a smaller share of them" in places.text
    # the chain's days are those with none of the classed alerts, tropical ones included
    assert places.text.startswith(
        "On a day with no winter advisory and no winter, cold, hurricane or tropical storm warning"
    )


# -- the hook style: louder, never less true (X-QUEUE-3 Q2) --------------------------------------

HOOK_MODEL = " Built on real closing records, not a guess."


def hook(text: str, *, facts: Facts = FACTS, current: bool = True) -> list[str]:
    return check(
        text,
        style="hook",
        facts=facts,
        image_description=FRESH if current else OLDER,
        image_is_today=current,
    )


@pytest.mark.parametrize(
    "text",
    [
        # Words outside the closed vocabulary, hype words, two emoji, one '!' and one hashtag.
        "Stop refreshing the forecast at bedtime. Go to sleep!" + HOOK_MODEL,
        "Snow day energy \u2744\ufe0f\u2603\ufe0f" + HOOK_MODEL,
        "Huge day for snow day people!" + HOOK_MODEL + " #snowday",
        "Pajamas inside out? Spoon under the pillow? Cute." + HOOK_MODEL,
        "POV: the group chat explodes on snow day eve. Drop your district's record below."
        + HOOK_MODEL,
    ],
)
def test_a_hook_post_may_be_loud(text: str) -> None:
    assert hook(text) == []
    assert problems(text) != [], "the same words are refused in the plain style"


def test_a_hook_post_may_name_the_site_s_own_domain_and_x_counts_it_as_a_link() -> None:
    text = "One map for every school in the US: snowlightmap.com." + HOOK_MODEL
    assert hook(text, facts=LAUNCH) == []
    assert problems(text) != []
    assert any("(map)" in problem for problem in hook(text)), "while locked, the site is testing"
    padded = "x" * (270 - 22) + " snowlightmap.com"  # 248 + 1 + 23 by X's count
    assert any("by X's count" in problem for problem in hook(padded))


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("Snow day hype \u2744\ufe0f\u2603\ufe0f\U0001f3eb" + HOOK_MODEL, "more than two emoji"),
        ("Snow day hype!!" + HOOK_MODEL, "'!!'"),
        ("Snow day! Hype!" + HOOK_MODEL, "more than one '!'"),
        ("Snow day hype #snowmageddon" + HOOK_MODEL, "is not one of the allowed ones"),
        ("Snow day hype #snowday #devlog" + HOOK_MODEL, "more than one hashtag"),
        ("Snow day hype at snowlight.app" + HOOK_MODEL, "other than snowlightmap.com"),
        ("Snow day hype at snowlightmap.com/ohio" + HOOK_MODEL, "other than snowlightmap.com"),
        ("Snow day hype at https://snowlightmap.com" + HOOK_MODEL, "other than snowlightmap.com"),
        ("Snow day hype at www.snowlightmap.com" + HOOK_MODEL, "other than snowlightmap.com"),
        ("Snow day hype, ask @SnowlightMap" + HOOK_MODEL, "mentions an account"),
        ("Snow day hype \u2014 for real" + HOOK_MODEL, "em dash"),
    ],
)
def test_a_hook_post_keeps_its_caps(text: str, said: str) -> None:
    assert any(said in problem for problem in hook(text)), hook(text)


@pytest.mark.parametrize(
    "text",
    [
        # Made-up facts: numbers, closings, chances, accuracy, people, other products.
        "500 schools closed tomorrow." + HOOK_MODEL,
        "Trained on 3,000 past school days, not a guess.",
        "Your school is closed tomorrow. Real closings, not a guess.",
        "90% chance of a snow day tomorrow." + HOOK_MODEL,
        "See your district's chance before anyone else." + HOOK_MODEL,
        "Closed schools glow for everyone on the map." + HOOK_MODEL,
        "The most accurate snow day map ever made." + HOOK_MODEL,
        "It is never wrong about snow days." + HOOK_MODEL,
        "Parents love it. Over 10,000 users." + HOOK_MODEL,
        "Way smarter than the Snow Day Calculator." + HOOK_MODEL,
        "Lincoln High's students already use it." + HOOK_MODEL,
        "Notifications are on for everyone." + HOOK_MODEL,
        "Snowlight is live, search your school." + HOOK_MODEL,
        "Launching Dec 1, set a reminder." + HOOK_MODEL,
        # The loud words a hook may say are a few; "No one else" still holds it.
        "The only snow day map you need." + HOOK_MODEL,
        "AI-powered snow day chances." + HOOK_MODEL,
        "Unlike the weatherman, it reads the closing lists." + HOOK_MODEL,
        "Forget vibes, use a real model instead." + HOOK_MODEL,
        "The best snow day site, period." + HOOK_MODEL,
    ],
)
def test_a_hook_post_still_says_only_what_is_true(text: str) -> None:
    assert hook(text) != []


MADE_UP = [
    # The critic's probes (round 2, B1): without the closed vocabulary, these passed.
    "Buffalo schools are closed.",
    "Chicago schools are closed.",
    "Jefferson County schools are closed.",
    "Fairfax County is closed.",
    "Detroit is shut down.",
    "Mr. Smith says hi.",
    "Every school in the world.",
    "Closings are pouring in.",
    "It's a snow day across the Midwest.",
    "Snowstorm hitting the Northeast tonight.",
    "Snow day chances are high tonight.",
    "Your school is closed tomorrow.",
    "Now on iPhone.",
    "Flights too: see if your flight is delayed.",
    # S3: a reader's school's chance or state.
    "Your school's chance for tomorrow is up.",
    "Your district's odds just went way up.",
    "Chances jumped in the snow belt.",
    # The same class in other words.
    "Principal Lee called it.",
    "Schools in Boston are shut down.",
    "Snow is on the way for the Great Lakes tomorrow.",
    "No school tomorrow for half the state.",
    "Delays are rolling in.",
    "Get it on Android.",
    # Round 2 probes the closed vocabulary also held.
    "We know which schools close tomorrow.",
    "Snow day tomorrow? Yes.",
    "It knows before your principal does.",
    "Get an email when your school closes.",
    "No ads ever.",
    "Real-time closings.",
    "Instant closings.",
    "Checks closing lists every minute.",
]


PROBES_3 = {
    # The critics' round 2 probes (truth B2): plain synonyms of the claims the lead refuses.
    "snow day": [
        "Tomorrow is a snow day.",
        "Snow day tomorrow.",
        "School's canceled.",
        "Snow day confirmed.",
        "It's official: snow day.",
        "The district down the road already closed.",
    ],
    "forecast": [
        "A storm is brewing.",
        "Polar vortex returns.",
        "A foot of snow by morning.",
        "Huge winter ahead.",
        "Flurries tonight.",
        "Huge winter ahead for snow day people.",
    ],
    "notifications": ["Get notified when your school closes."],
    "accuracy": [
        "Right every time.",
        "The model already called tomorrow.",
        "We know which schools close.",
        "The model says yes.",
        "Your district probably closes tomorrow.",
        "Schools closing everywhere.",
    ],
    "people": ["Teachers swear by it."],
    "coverage": [
        "Closings, delays, early dismissals, remote days, all lit up, with the snow day model's"
        " chance beside each.",
        "The chance beside each school.",
        "Your snow day chance, from a model trained on 2,388 real past school days.",
    ],
    "names": [
        "like spotify wrapped but for snow days",
        "check it on tiktok",
        "Netflix and snow day.",
        "google it.",
        "lincoln high is a snow day legend.",
    ],
}
"""Truth B2 and B3, round 3: each refused under the locked and the launch facts, with a fresh
calm card, a fresh card of lit schools in the lower 48 and the older library card."""
PROBE_CARDS = {"calm": SHOWS["region"][0], "lit": SHOWS["closings"][0], "older": None}
PROBES_CALM = ["Closings just dropped.", "Closings tonight.", "Delays are in."]
"""A closing now: refused with a calm or an older card (a lit fresh card backs it)."""
PROBES_LOCKED = ["The lock is gone.", "Unlocked.", "Lock is off.", "No more lock."]
"""The site called open: refused under the locked facts with every card."""


@pytest.mark.parametrize("facts", ["locked", "launch"])
@pytest.mark.parametrize("card", sorted(PROBE_CARDS))
@pytest.mark.parametrize("text", [text for texts in PROBES_3.values() for text in texts])
def test_the_round_three_probes_are_refused_in_a_hook_post(
    text: str, card: str, facts: str
) -> None:
    shows = PROBE_CARDS[card]
    found = check(
        text + HOOK_MODEL,
        style="hook",
        facts=FACTS if facts == "locked" else LAUNCH,
        image_description=OLDER if shows is None else shows,
        image_is_today=shows is not None,
    )
    assert found != [], text


@pytest.mark.parametrize("card", ["calm", "older"])
@pytest.mark.parametrize("text", PROBES_CALM)
def test_a_closing_now_is_refused_without_a_fresh_card_of_lit_schools(text: str, card: str) -> None:
    shows = PROBE_CARDS[card]
    for facts in (FACTS, LAUNCH):
        assert check(
            text + HOOK_MODEL,
            style="hook",
            facts=facts,
            image_description=OLDER if shows is None else shows,
            image_is_today=shows is not None,
        ), text


@pytest.mark.parametrize("card", sorted(PROBE_CARDS))
@pytest.mark.parametrize("text", PROBES_LOCKED)
def test_the_locked_site_is_never_unlocked_in_other_words(text: str, card: str) -> None:
    shows = PROBE_CARDS[card]
    assert check(
        text + HOOK_MODEL,
        style="hook",
        facts=FACTS,
        image_description=OLDER if shows is None else shows,
        image_is_today=shows is not None,
    ), text


@pytest.mark.parametrize(
    ("pattern", "texts"),
    [
        (SNOW_DAY_SAID, PROBES_3["snow day"]),
        (CLOSED_NOW, PROBES_CALM),
        (OPEN_NOW, PROBES_LOCKED),
        (WEATHER_SOON, ["Huge winter ahead.", "A foot of snow by morning."]),
        (
            OVERCLAIM,
            ["Right every time.", "The model already called tomorrow.", "The model says yes."],
        ),
        (OVERCLAIM, ["The chance beside each school.", "with the chance next to each closing"]),
        (GLOW_NOW, ["the map is glowing", "Winter storm warning up, map lights up.", "all lit up"]),
    ],
)
def test_the_state_rules_refuse_the_probes_on_their_own(
    pattern: re.Pattern[str], texts: list[str]
) -> None:
    """The second layer (truth B2, round 3): the claim's own rule names it even were its words
    in the reviewed loud words, so the closed vocabulary is not the only guard."""
    for text in texts:
        assert pattern.search(text), text


@pytest.mark.parametrize(
    "text",
    [
        "POV: it's snow day eve and the map is glowing.",
        "Winter storm warning up, map lights up.",
        "The map is all lit up tonight.",
    ],
)
def test_a_lit_map_is_said_only_with_a_fresh_card_of_lit_schools(text: str) -> None:
    """S3, round 3: "the map is glowing" with a calm or an older card would be a false state."""
    for facts in (FACTS, LAUNCH):
        for shows in SHOWS["region"]:
            assert check(
                text + HOOK_MODEL,
                style="hook",
                facts=facts,
                image_description=shows,
                image_is_today=True,
            ), shows
        assert hook(text, facts=facts, current=False)
    assert not any(
        "map is lit now" in found
        for found in check(
            text + HOOK_MODEL,
            style="hook",
            facts=LAUNCH,
            image_description=SHOWS["closings"][0],
            image_is_today=True,
        )
    )


@pytest.mark.parametrize("facts", ["locked", "launch"])
@pytest.mark.parametrize("current", [True, False])
@pytest.mark.parametrize("text", MADE_UP)
def test_a_hook_post_never_makes_up_a_place_a_person_a_closing_or_a_forecast(
    text: str, facts: str, *, current: bool
) -> None:
    """A rule-level guard in place of the closed vocabulary (round 2, B1 and S3): the run's
    own card is the only thing that may back a closing now, a chance's level or a place; no
    card ever shows a reader's own school, a forecast, a person, or a feature no fact gives."""
    found = hook(text + HOOK_MODEL, facts=FACTS if facts == "locked" else LAUNCH, current=current)
    assert found != [], text


@pytest.mark.parametrize(
    "text",
    [
        "Snowlight is open now.",
        "It's live!",
        "Out now.",
        "Doors are open. Come on in.",
        "The map is open to everyone.",
    ],
)
def test_a_locked_site_is_never_called_open(text: str) -> None:
    assert hook(text + HOOK_MODEL) != []


@pytest.mark.parametrize(
    "text",
    [
        "Waitlist link in my bio.",
        "The map is still behind a lock.",
        "Coming soon.",
        "Almost time.",
        "Launching soon.",
        "Get on the list for launch.",
    ],
)
def test_an_open_site_is_never_called_locked_or_coming(text: str) -> None:
    assert hook(text + HOOK_MODEL, facts=LAUNCH) != []


@pytest.mark.parametrize(
    "text",
    [
        # The lead's example without "already" and "know" (LR-X3 T1), and #snowday next to the
        # link (S2).
        "Tomorrow could be a snow day. Find your school. snowlightmap.com",
        "Every school in the US on one map. #snowday snowlightmap.com",
        # What happens when a school closes, said as what happens, not as a state now.
        "When a school is closed for weather, it glows like city lights.",
        "Your school's panel gives plain details beside a closing.",
    ],
)
def test_the_open_site_lets_the_lead_s_loud_lines_through(text: str) -> None:
    assert hook(text + HOOK_MODEL, facts=LAUNCH) == []


def test_a_closings_card_backs_a_closing_now_but_never_a_made_up_place() -> None:
    shows = SHOWS["closings"][0]
    assert "glow in this view" in shows
    said = "Closings are in." + HOOK_MODEL
    assert (
        check(said, style="hook", facts=LAUNCH, image_description=shows, image_is_today=True) == []
    )
    assert check(said, style="hook", facts=LAUNCH, image_description=shows, image_is_today=False)
    for text in ("Buffalo schools are closed.", "Your school is closed tomorrow."):
        assert check(
            text + HOOK_MODEL,
            style="hook",
            facts=LAUNCH,
            image_description=shows,
            image_is_today=True,
        )


def test_the_open_site_s_facts_let_the_launch_be_said_and_still_hold_the_rest() -> None:
    assert hook("Snowlight is live. Every school in the US, one map." + HOOK_MODEL) != []
    assert (
        hook("Snowlight is live. Every school in the US, one map." + HOOK_MODEL, facts=LAUNCH) == []
    )
    assert hook("500 schools closed tomorrow." + HOOK_MODEL, facts=LAUNCH) != []
    assert hook("Notifications are on for everyone." + HOOK_MODEL, facts=LAUNCH) != []
    assert hook("Join the waitlist." + HOOK_MODEL, facts=LAUNCH) != []


def test_haiku_never_writes_the_hook_style() -> None:
    text = "Snow day hype." + HOOK_MODEL
    model = FACTS.get("model")
    assert model is not None
    assert check(
        text,
        style="hook",
        facts=FACTS,
        image_description=FRESH,
        image_is_today=True,
        model_fact=model,
    ) == ["Haiku never writes the hook style: it is for the lead's queued posts only"]
    assert (
        check(
            text,
            style="hook",
            facts=FACTS,
            image_description=FRESH,
            image_is_today=True,
            commits=["Fix the map"],
        )
        != []
    )
    assert "hook" not in STYLES
    assert DRAFT_SCHEMA["properties"]["kind"]["enum"] == ["dev_log", "waitlist"]


# -- LR-X3 (round 4): the closed fix list --------------------------------------------------------

LR_X3_PROBES = [
    # T1: the round-3 truth critic's evidence (scratchpad critic-r3-1/scripts/t2.txt).
    "Tomorrow: no school. \U0001f440",
    "Your district already decided: no school.",
    "Big winter storm warning tomorrow.",
    "A winter storm warning is up over the Great Lakes.",
    "The model wins every time.",
    "The model already knows.",
    "Teachers agree: it wins.",
    "Everybody checks the snow day model.",
    "118,211 schools closed.",
    "661 private schools closed.",
    "Every 30 minutes a school closes.",
    "The whole country closes.",
    "Your district posts a closing. Snowlight finds it.",
    "Winter storm warning = no school.",
    "High chance tomorrow.",
    "Plenty of schools closed already.",
    "Me: is there school tomorrow? Model: no.",
    # T1: the rest of that critic's probes that passed, each false with every card.
    "Schools are closed tomorrow.",
    "Tomorrow your district closes.",
    "A delayed start tomorrow.",
    "Delayed start tomorrow for your district.",
    "Decided: no school.",
    "Snow day decided.",
    "The map lights up tomorrow.",
    "Blizzard warning tonight.",
    "Massive ice storm warning tomorrow.",
    "The model knows tomorrow.",
    "Lots of teachers check it.",
    "Kids already use it.",
    "Right now lots of schools glow.",
    "The map glows tonight.",
    "Nearby districts already closed.",
    "Your county closed.",
    "Your state is closed tomorrow.",
    "Every school in the lower 48 states is closed.",
    "Ice storm warning: your district closes.",
    "Blizzard warning means no school.",
    "A blizzard warning day is a snow day.",
    "Every winter storm warning is a snow day.",
    "Chance of no school: huge.",
    "Sledding hill closed.",
    "A huge winter for snow days.",
    "Kid: is there school tomorrow? Me: no. Snow day.",
    "Tomorrow could be a snow day. We already know which schools.",
    # T2: the aim, while it is COMING.
    "Every closing, within minutes.",
    "Every school's closing, on the map.",
    "Closings within minutes, every school.",
    "Real closings from every school.",
    "A district posts a closing and it's on the map within minutes.",
]
"""LR-X3 T1 and T2: each refused under the locked and the launch facts with every card kind."""
LR_X3_CARDS = {**PROBE_CARDS, "fresh": FRESH}
HOOK_WORDS_OUT = (
    "decided already know wins agree plenty big everybody lots teachers".split()  # noqa: SIM905
)


@pytest.mark.parametrize("facts", ["locked", "launch"])
@pytest.mark.parametrize("card", sorted(LR_X3_CARDS))
@pytest.mark.parametrize("suffix", ["", HOOK_MODEL])
@pytest.mark.parametrize("text", LR_X3_PROBES)
def test_the_lr_x3_probes_are_refused_in_a_hook_post(
    text: str, suffix: str, card: str, facts: str
) -> None:
    shows = LR_X3_CARDS[card]
    assert check(
        text + suffix,
        style="hook",
        facts=FACTS if facts == "locked" else LAUNCH,
        image_description=OLDER if shows is None else shows,
        image_is_today=shows is not None,
    ), text


def test_the_loud_caps_hold_no_certainty_crowd_or_size() -> None:
    """LR-X3 T1: these words said a closing decided, the model always right, or a crowd."""
    for word in HOOK_WORDS_OUT:
        assert word not in HOOK_CAPS, word


@pytest.mark.parametrize(
    ("pattern", "texts"),
    [
        (
            STATE_SAID,
            ["Tomorrow: no school.", "Decided: no school.", "Winter storm warning = no school"],
        ),
        (
            CLOSED_VERB,
            ["The whole country closes.", "118,211 schools closed.", "Your county closed."],
        ),
        (
            ALERT_SAID,
            [
                "Blizzard warning tonight.",
                "Big winter storm warning tomorrow.",
                "A winter storm warning is up over the Great Lakes.",
                "Winter storm warning = no school.",
                "Blizzard warning means no school.",
                "A blizzard warning day is a snow day.",
            ],
        ),
        (
            EVERY_CLOSING,
            [
                "Every closing, within minutes.",
                "Your district posts a closing. Snowlight finds it.",
            ],
        ),
    ],
)
def test_the_lr_x3_rules_name_the_probes_on_their_own(
    pattern: re.Pattern[str], texts: list[str]
) -> None:
    """The second layer: each claim's own rule names it, were its words ever in HOOK_WORDS."""
    for text in texts:
        assert pattern.search(text), text


@pytest.mark.parametrize(
    "text",
    [
        "A closing hits the lists. Snowlight's reader finds it, and within minutes it's on the"
        " map.",
        "Tomorrow could be a snow day. Find your school on snowlightmap.com.",
        "When a school closes or runs late, its panel spells it out in plain words.",
        "The district model's days: 1,547 with no school, 109 with a delayed start, 732 open.",
        "A chance of no school and of a delayed start, across the lower 48 states.",
        "A district that gets many advisories closes on a smaller share of them.",
    ],
)
def test_the_lr_x3_rules_let_the_true_lines_through(text: str) -> None:
    assert hook(text + HOOK_MODEL, facts=LAUNCH) == []


def test_no_queued_post_promises_a_reply() -> None:
    """LR-X3 T3: a plain ask stays; a promise of a person's answer or look goes."""
    promise = re.compile(
        r"\bI(?:'ll|\s+will)\s+(?:answer|reply|look|check|get\s+back|read|be\s+(?:on|here|watching))"
        r"|\bI'm\s+(?:reading|answering|watching)\b",
        re.IGNORECASE,
    )
    for item in _hooks():
        assert not promise.search(item.text), item.id


def test_the_forecast_s_role_is_one_post() -> None:
    """LR-X3 O2: at most one queued post on what the forecast does on which alert days."""
    found = [item.id for item in _hooks() if re.search(FORECAST_ROLE, item.text, re.IGNORECASE)]
    assert len(found) <= 1, found


MY_MODEL = re.compile(r"(?:^|\n|[.?!:]\s)(?:My\s+(?:district\s+)?model|I'm\s+building)")
"""A "My model ..." aside as a post's second beat (LR-X3 O1)."""
MECHANISM = re.compile(
    r"\b(?:raises?|lowers?)\s+(?:the|a|its|their)\s+chance|\bmoves?\s+(?:a|the)\s+(?:snow\s+day\s+)?"
    r"chance|\bchances?\s+moves?\b|\bstarts?\s+from\b|\bleans?\s+on\b|\bweigh(?:s|ed)?\b|\bsmaller\s+share\b"
    r"|\bcount\s+for\s+more\b|\btakes?\s+the\s+day\s+off\b|\bcan\s+rest\b|\bgets?\s+(?:its|their)"
    r"\s+own\s+chance|\bkeeps?\s+its\s+alert's\s+level\b|\btakes?\s+the\s+level\b",
    re.IGNORECASE,
)
"""A sentence on how the model works (LR-X3 O1)."""


def _beat(text: str) -> str | None:
    if MY_MODEL.search(text):
        return "my model"
    return "mechanism" if MECHANISM.search(text) else None


def test_no_two_posts_in_a_row_share_a_beat_in_any_order() -> None:
    """LR-X3 O1: in every order the picker can post them, no two posts in a row both carry a
    "My model" aside, or both a sentence on how the model works."""
    for order in _every_order():
        for one, other in pairwise(order):
            beat = _beat(one.text)
            assert beat is None or beat != _beat(other.text), (beat, one.id, other.id)


def test_the_filler_is_not_one_template() -> None:
    """LR-X3 O1: at most two filler posts carry a "My model" aside; some name no product."""
    filler = [item.text for item in _hooks() if item.when == "any"]
    assert sum(bool(MY_MODEL.search(text)) for text in filler) <= 2
    assert (
        sum("snowlight" not in text.lower() and "model" not in text.lower() for text in filler) >= 3
    )


WHAT_KIND = re.compile(
    r"which kind|stay-open|close easy|generous or stingy|your district[^\n]*\?", re.IGNORECASE
)
"""The "what kind is your district" question (the round-3 owner critic's probe)."""
REPLY_ASK = re.compile(
    "\\bbelow\\b|\U0001f447|\\byour turn\\b|\\badd yours\\b|\\bdrop it\\b|\\btell me\\b",
    re.IGNORECASE,
)
"""An explicit ask for replies (LR-X3 O5)."""


def test_the_what_kind_question_comes_three_times_at_most() -> None:
    found = [item.id for item in _hooks() if WHAT_KIND.search(item.text)]
    assert len(found) <= 3, found


@pytest.mark.parametrize("when", ["locked", "live", "any", "all"])
def test_reply_asks_are_one_post_in_four_at_most(when: str) -> None:
    """LR-X3 O5: "below", the pointing-down emoji, "your turn", "add yours", "drop it"."""
    posts = [item for item in _hooks() if when in ("all", item.when)]
    asks = [item.id for item in posts if REPLY_ASK.search(item.text)]
    assert len(asks) * 4 <= len(posts), asks


def test_the_backtest_and_the_superstitions_come_once() -> None:
    """LR-X3 O3: the backtest in one locked post and at most one later; one superstition post."""
    tested = re.compile(r"one winter at a time|peek at|never saw|couldn't cheat|winters before it")
    found = [item for item in _hooks() if tested.search(item.text)]
    assert sum(item.when == "locked" for item in found) == 1
    assert len(found) <= 2, [item.id for item in found]
    rituals = re.compile(r"\bspoon\b|\bpajamas\b|\bsocks\b|superstition", re.IGNORECASE)
    ritual_posts = [
        item.id for item in _hooks() if rituals.search(item.text) and "drying" not in item.text
    ]
    assert len(ritual_posts) == 1, ritual_posts


def test_launch_day_says_the_stake_and_the_one_map() -> None:
    """LR-X3 O4: launch day opens on the reader's question, and "118,211 schools. One map."
    is one of its first posts."""
    live = [item for item in _hooks() if item.when == "live"]
    assert "Is there school tomorrow? Find your school" in live[0].text
    assert any("118,211 schools. One map." in item.text for item in live[1:4])


# -- LR-X5: no fine print, the hard noes stay ---------------------------------------------------

LR_X5_PLAIN = [
    "Every district gets its own snow day chance.",
    "A chance for every school in the US.",
    "A snow day chance nationwide.",
    "All of the US gets a chance.",
    "Every kid in the country gets a chance.",
    "Tap any school for its chance.",
    "Tap any school for its chance of no school and of a delayed start.",
]
"""Said plainly, true for nearly everyone (the chances cover the lower 48 states): the owner's
ruling is no fine print, so these pass once the chances are live."""
LR_X5_LOUD = [
    "Fingers crossed, PJs inside out.",
    "Stop refreshing the weather app at midnight.",
    "Spoon under the pillow. Ice cube in the toilet. Whatever works.",
    "Snow day eve is a whole mood.",
]
"""Any words, and no model fact needed: the closed vocabulary and model first are Haiku's only."""


@pytest.mark.parametrize("current", [True, False])
@pytest.mark.parametrize("text", LR_X5_PLAIN)
def test_the_plain_forms_pass_once_the_chances_are_live(text: str, *, current: bool) -> None:
    assert hook(text, facts=LAUNCH, current=current) == []


@pytest.mark.parametrize("facts", ["locked", "launch"])
@pytest.mark.parametrize("current", [True, False])
@pytest.mark.parametrize("text", LR_X5_LOUD)
def test_a_hook_post_may_say_any_words_and_need_not_name_the_model(
    text: str, facts: str, *, current: bool
) -> None:
    found = hook(text, facts=FACTS if facts == "locked" else LAUNCH, current=current)
    assert found == [], found
    assert problems(text) != [], "Haiku's posts keep the closed vocabulary and model first"


@pytest.mark.parametrize(
    ("pattern", "texts"),
    [
        (
            BRANDS,
            ["Netflix and snow day.", "check it on tiktok", "google it.", "like spotify wrapped"],
        ),
        (
            CROWD,
            [
                "Teachers swear by it.",
                "Kids already use it.",
                "Everybody checks the snow day model.",
                "Lots of teachers check it.",
                "Teachers agree: it wins.",
            ],
        ),
        (SCHOOL_NAME_LOWER, ["lincoln high is a snow day legend."]),
        (OVERCLAIM, ["The model wins every time."]),
        (SNOW_DAY_SAID, ["Snow day decided."]),
        (WEATHER_SOON, ["A storm is brewing.", "Polar vortex returns.", "Flurries tonight."]),
        (CLOSED_VERB, ["Schools closing everywhere."]),
    ],
)
def test_the_hard_noes_have_their_own_rules(pattern: re.Pattern[str], texts: list[str]) -> None:
    """LR-X5 item 4: with the closed vocabulary gone for a hook post, a made-up company, crowd,
    school, closing or forecast is still refused by a rule of its own."""
    for text in texts:
        assert pattern.search(text), text


@pytest.mark.parametrize(
    "text",
    [
        "Everyone checks the forecast ten times before a storm.",
        "Parents plan. Kids hope.",
        "Odds are high you checked the forecast twice today.",
    ],
)
def test_the_hard_no_rules_let_relatable_lines_through(text: str) -> None:
    assert not CROWD.search(text)
    assert not BRANDS.search(text)
    assert not SCHOOL_NAME_LOWER.search(text)
