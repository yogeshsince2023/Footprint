import pytest
from sketchforge_workers.dim_parser import parse_dimension


@pytest.mark.parametrize(
    ("raw", "hint", "expected"),
    [
        ("12'", "none", (3658.0,)),
        ("12'-6\"", "none", (3810.0,)),
        ("12'6\"", "none", (3810.0,)),
        ("12'6''", "none", (3810.0,)),
        ("12' 6\"", "none", (3810.0,)),
        ("12′6″", "none", (3810.0,)),
        ("10'0\"", "none", (3048.0,)),
        ("10' 0\"", "none", (3048.0,)),
        ("12.5'", "none", (3810.0,)),
        ("12 ft", "none", (3658.0,)),
        ("12 ft 6 in", "none", (3810.0,)),
        ("1 ft 0 in", "none", (305.0,)),
        ("9'3\"", "none", (2819.0,)),
        ("14'9\"", "none", (4496.0,)),
        ("15'", "none", (4572.0,)),
        ("8'6\"", "none", (2591.0,)),
        ("3600", "metric", (3600.0,)),
        ("3600mm", "none", (3600.0,)),
        ("3600 mm", "none", (3600.0,)),
        ("360cm", "none", (3600.0,)),
        ("360 cm", "none", (3600.0,)),
        ("3.6m", "none", (3600.0,)),
        ("3.6 m", "none", (3600.0,)),
        ("4.25m", "none", (4250.0,)),
        ("3.6", "metric", (3600.0,)),
        ("12", "ft_in", (3658.0,)),
        ("12", "none", (3658.0,)),
        ("3600", "none", (3600.0,)),
        ("230mm", "none", (230.0,)),
        ("115 mm", "none", (115.0,)),
    ],
)
def test_single_dimensions(raw, hint, expected):
    res = parse_dimension(raw, units_hint=hint)
    assert res is not None
    assert res.kind == "single"
    assert res.values_mm == expected


@pytest.mark.parametrize(
    ("raw", "hint", "expected"),
    [
        ("12'x14'", "none", (3658.0, 4267.0)),
        ("12' x 14'", "none", (3658.0, 4267.0)),
        ("12'X14'", "none", (3658.0, 4267.0)),
        ("12'×14'", "none", (3658.0, 4267.0)),
        ("12'*14'", "none", (3658.0, 4267.0)),
        ("12' by 14'", "none", (3658.0, 4267.0)),
        ("10'0\" × 12'0\"", "none", (3048.0, 3658.0)),
        ("10'6\" x 12'6\"", "none", (3200.0, 3810.0)),
        ("12'-6\" x 14'-0\"", "none", (3810.0, 4267.0)),
        ("12 x 14'", "none", (3658.0, 4267.0)),
        ("12x14", "ft_in", (3658.0, 4267.0)),
        ("12 by 14", "ft_in", (3658.0, 4267.0)),
        ("3600x4200", "metric", (3600.0, 4200.0)),
        ("3600 x 4200", "none", (3600.0, 4200.0)),
        ("3600mm x 4200mm", "none", (3600.0, 4200.0)),
        ("3.6m x 4.2m", "none", (3600.0, 4200.0)),
        ("3.6 x 4.2m", "none", (3600.0, 4200.0)),
        ("360cm x 420cm", "none", (3600.0, 4200.0)),
        ("8'x10'", "none", (2438.0, 3048.0)),
        ("6'x8'", "none", (1829.0, 2438.0)),
        ("4'6\"x7'6\"", "none", (1372.0, 2286.0)),
        ("11'3\" x 13'9\"", "none", (3429.0, 4191.0)),
        ("3.0m × 3.5m", "none", (3000.0, 3500.0)),
        ("4000 × 5000", "metric", (4000.0, 5000.0)),
    ],
)
def test_pair_dimensions(raw, hint, expected):
    res = parse_dimension(raw, units_hint=hint)
    assert res is not None
    assert res.kind == "pair"
    assert res.values_mm == expected


@pytest.mark.parametrize(
    "invalid",
    [
        "",
        "   ",
        "BEDROOM",
        "l2'x14'",
        "1O'x12'",
        "12'15\"",
        "-5'",
        "0",
        "12' x 14' x 10'",
        "abc",
    ],
)
def test_invalid_or_noisy_dimensions(invalid):
    assert parse_dimension(invalid) is None
