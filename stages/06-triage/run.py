#!/usr/bin/env python3
"""Run the factory. This stage's contract is CONTEXT.md. Stage 03 edits are kept."""
import runpy
from pathlib import Path
root = Path(__file__).resolve().parents[2]
runpy.run_path(str(root / "scripts" / "run_pipeline.py"), run_name="__main__")
