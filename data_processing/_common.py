"""Shared helpers for the data_processing scripts (paths + command-line options).

Layout assumed (the repo root is the parent of this folder):

    <repo>/data/original/              raw files (input)
    <repo>/data/final_cleaned/         cleaned files = "set B" (output, created on demand)
    <repo>/data_processing/            these scripts
"""
import argparse
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = REPO_ROOT / "data" / "original"
# NOTE: deliberately NOT data/cleaned, which holds the older repo-pipeline output ("set A").
DEFAULT_OUTPUT = REPO_ROOT / "data" / "final_cleaned"
DEFAULT_CHUNK = 200_000


def make_parser(description, strict_help=None, cutoff=False):
    """Argument parser with the options shared by every cleaning script."""
    p = argparse.ArgumentParser(description=description,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--input-dir", type=Path, default=DEFAULT_INPUT,
                   help="folder with the original files (default: %(default)s)")
    p.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT,
                   help="folder for the cleaned files (default: %(default)s)")
    p.add_argument("--chunksize", type=int, default=DEFAULT_CHUNK,
                   help="rows per chunk for the big CSVs (default: %(default)s)")
    if strict_help:
        p.add_argument("--strict", action="store_true", help=strict_help)
    if cutoff:
        p.add_argument("--cutoff", default=None, metavar="YYYY-MM-DD[THH:MM:SS]",
                       help="drop violations whose violationdate (UTC) is later than this "
                            "timestamp, to reproduce an older snapshot. Off by default. "
                            "The delivered set B corresponds to --cutoff 2026-10-17T18:14:33")
    return p


def require(path):
    path = Path(path)
    if not path.is_file():
        raise FileNotFoundError(f"input file not found: {path}")
    return path
