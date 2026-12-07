#!/usr/bin/env python3
"""Run all four cleaning scripts (properties, violations, incidents, septa) in order.

    python data_processing/run_all.py                       # behaves exactly like set B
    python data_processing/run_all.py --strict              # + drop (0,0) incidents, null bad resolution dates
    python data_processing/run_all.py --cutoff 2026-10-17T18:14:33   # older violations snapshot
    python data_processing/run_all.py --only septa incidents

Inputs default to <repo>/data/original, outputs to <repo>/data/final_cleaned.
"""
import subprocess
import sys
from pathlib import Path

from _common import make_parser

HERE = Path(__file__).resolve().parent
STEPS = {
    "properties": "clean_properties.py",
    "violations": "clean_violations.py",
    "incidents": "clean_incidents.py",
    "septa": "clean_septa.py",
}


def main():
    p = make_parser(__doc__, strict_help="passed to clean_incidents.py and clean_violations.py (see README)",
                    cutoff=True)
    p.add_argument("--only", nargs="+", choices=list(STEPS), help="run only these datasets")
    args = p.parse_args()
    for name in (args.only or STEPS):
        cmd = [sys.executable, str(HERE / STEPS[name]),
               "--input-dir", str(args.input_dir), "--output-dir", str(args.output_dir),
               "--chunksize", str(args.chunksize)]
        if args.strict and name in ("violations", "incidents"):
            cmd.append("--strict")
        if args.cutoff and name == "violations":
            cmd += ["--cutoff", args.cutoff]
        print(f"\n=== {name} ===", flush=True)
        subprocess.run(cmd, check=True)
    print("\nDone ->", args.output_dir)


if __name__ == "__main__":
    main()
