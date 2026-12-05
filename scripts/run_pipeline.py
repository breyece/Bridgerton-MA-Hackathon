#!/usr/bin/env python3
"""Run the factory. Mechanical stages only. Does not call a model.

Stage 03 is kept if it already exists. Pass --refresh-verify to reseed it
from the extract. See CONTEXT.md and ROUTING.md.
"""

from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.argv[0] = str(ROOT / "scripts" / "build_desk.py")
runpy.run_path(str(ROOT / "scripts" / "build_desk.py"), run_name="__main__")
