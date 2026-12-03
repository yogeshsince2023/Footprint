import json
from pathlib import Path

from sketchforge_ml.eval_golden import evaluate_model_pair
from sketchforge_schema.models import HouseModel


def test_eval_golden_perfect_match():
    p = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "models" / "01-1bhk.json"
    hm = HouseModel.model_validate(json.loads(p.read_text(encoding="utf-8")))
    m = evaluate_model_pair(hm, hm)
    assert m.wall_f1_loose == 1.0
    assert m.wall_f1_strict == 1.0
    assert m.room_iou == 1.0
    assert m.opening_f1 == 1.0
    assert m.room_label_acc == 1.0
