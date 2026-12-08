#!/usr/bin/env python3
"""Build CSVs for SEPTA stops, routes, and stop–route pairs."""
import pandas as pd

from _common import make_parser, require


def main():
    args = make_parser(__doc__).parse_args()
    out = args.output_dir / "septa_cleaned"
    out.mkdir(parents=True, exist_ok=True)

    stops = pd.read_csv(require(args.input_dir / "septa_stops.csv"), dtype=str)
    stops["stop_name"] = stops["stop_name"].str.strip()
    has_xy = stops["latitude"].notna() & stops["longitude"].notna()
    stops["geog"] = ("POINT(" + stops["longitude"] + " " + stops["latitude"] + ")").where(has_xy)
    stops = stops.sort_values("stop_id", kind="stable")
    stops[["stop_id", "stop_name", "geog"]].to_csv(out / "septa_stops_without_srid.csv", index=False)

    stop_routes = pd.read_csv(require(args.input_dir / "septa_stop_routes.csv"), dtype=str)
    stop_routes[["stop_id", "route_id"]].to_csv(out / "stop_routes.csv", index=False)

    routes = stop_routes.drop_duplicates("route_id").rename(
        columns={"route_short_name": "short_name", "route_long_name": "long_name"})
    routes[["route_id", "short_name", "long_name", "route_type"]].to_csv(
        out / "transit_routes.csv", index=False)

    print(f"septa stops: {len(stops):,} rows ({(~has_xy).sum()} without coordinates)")
    print(f"septa stop_routes: {len(stop_routes):,} rows")
    print(f"septa transit_routes: {len(routes):,} rows  ->  {out}")


if __name__ == "__main__":
    main()
