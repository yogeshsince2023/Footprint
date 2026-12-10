import sys
from pathlib import Path

# Tests run against the same bundled copies the skill ships.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "vendor"))
