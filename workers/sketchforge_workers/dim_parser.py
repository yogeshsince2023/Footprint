from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

FT_TO_MM = 304.8
IN_TO_MM = 25.4

_SEP_RE = re.compile(r"\s*(?:[xX×*]|\bby\b)\s*")
_FEET_INCH_RE = re.compile(
    r"""^\s*
    (?P<ft>\d+(?:\.\d+)?)
    \s*(?:'|′|\bft\b|\bfeet\b)
    (?:\s*-?\s*(?P<inch>\d+(?:\.\d+)?)\s*(?:"|″|''|\bin\b|\binches\b)?)?
    \s*$""",
    re.VERBOSE | re.IGNORECASE,
)
_METRIC_RE = re.compile(
    r"""^\s*(?P<val>\d+(?:\.\d+)?)\s*(?P<unit>mm|cm|m)\s*$""",
    re.VERBOSE | re.IGNORECASE,
)
_BARE_RE = re.compile(r"""^\s*(?P<val>\d+(?:\.\d+)?)\s*$""")
_NOISE_RE = re.compile(r"[IlO]\d|\d[IlO]")


@dataclass(frozen=True)
class ParsedDimension:
    kind: Literal["single", "pair"]
    values_mm: tuple[float, ...]
    unit_detected: Literal["ft_in", "metric", "bare"]
    confidence: float
    raw: str


def _parse_single(token: str, units_hint: Literal["ft_in", "metric", "none"]) -> tuple[float, Literal["ft_in", "metric", "bare"], float] | None:
    t = token.strip()
    if not t:
        return None
    if _NOISE_RE.search(t):
        return None

    m = _FEET_INCH_RE.match(t)
    if m:
        ft = float(m.group("ft"))
        inch = float(m.group("inch")) if m.group("inch") else 0.0
        if inch >= 12.0:
            return None
        mm = round(ft * FT_TO_MM + inch * IN_TO_MM)
        return float(mm), "ft_in", 0.98

    m = _METRIC_RE.match(t)
    if m:
        val = float(m.group("val"))
        unit = m.group("unit").lower()
        if unit == "mm":
            mm = val
        elif unit == "cm":
            mm = val * 10.0
        else:
            mm = val * 1000.0
        return float(round(mm)), "metric", 0.98

    m = _BARE_RE.match(t)
    if m:
        val = float(m.group("val"))
        if val <= 0:
            return None
        if units_hint == "ft_in" or (units_hint == "none" and val <= 50):
            return float(round(val * FT_TO_MM)), "bare", 0.75 if units_hint == "none" else 0.9
        if units_hint == "metric" and val < 50:
            # e.g. 3.6 in metric context -> metres
            return float(round(val * 1000.0)), "bare", 0.85
        return float(round(val)), "bare", 0.9 if units_hint == "metric" else 0.75

    return None


def parse_dimension(
    text: str,
    units_hint: Literal["ft_in", "metric", "none"] = "none",
) -> ParsedDimension | None:
    """Parse an architectural dimension string (single or W x L pair) into millimetres."""
    cleaned = text.strip()
    if not cleaned:
        return None

    parts = _SEP_RE.split(cleaned)
    if len(parts) == 1:
        res = _parse_single(parts[0], units_hint)
        if res is None:
            return None
        mm, unit, conf = res
        return ParsedDimension(kind="single", values_mm=(mm,), unit_detected=unit, confidence=conf, raw=text)

    if len(parts) == 2:
        p1, p2 = parts
        # Propagate trailing unit if p1 is bare and p2 has an explicit unit (e.g. "12 x 14'" or "3.6 x 4.2m")
        r2 = _parse_single(p2, units_hint)
        if r2 is None:
            return None
        inferred_hint = r2[1] if r2[1] in ("ft_in", "metric") else units_hint
        r1 = _parse_single(p1, inferred_hint)
        if r1 is None:
            return None
        unit = r1[1] if r1[1] != "bare" else r2[1]
        conf = min(r1[2], r2[2])
        return ParsedDimension(
            kind="pair",
            values_mm=(r1[0], r2[0]),
            unit_detected=unit,
            confidence=conf,
            raw=text,
        )

    return None
