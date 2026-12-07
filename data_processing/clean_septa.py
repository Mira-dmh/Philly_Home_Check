#!/usr/bin/env python3
"""Clean the SEPTA files  ->  septa_cleaned/*.csv  (set B).

Inputs : <input-dir>/septa_stops.csv        stop_id, stop_name, latitude, longitude,
                                            location_type, feed, route_count   (14,278 rows)
         <input-dir>/septa_stop_routes.csv  stop_id, route_id, route_short_name,
                                            route_long_name, route_type, feed  (20,400 rows)
Outputs: <output-dir>/septa_cleaned/septa_stops_without_srid.csv   stop_id, stop_name, geog
         <output-dir>/septa_cleaned/stop_routes.csv                stop_id, route_id
         <output-dir>/septa_cleaned/transit_routes.csv             route_id, short_name,
                                                                   long_name, route_type

Steps (what set B does)
  stops       : geog = "POINT(longitude latitude)" (WGS84, text copied as written in the source,
                no SRID - hence "without_srid"); stop_name is stripped of leading/trailing blanks
                (1 stop); rows are sorted by stop_id (text order, like set B); stops without coordinates keep geog = NULL
                (478 stops); location_type, feed and route_count are dropped. No rows removed.
  stop_routes : keep stop_id and route_id only. No rows removed (no duplicates in the source).
  transit_routes : the source has no route table, so it is built from septa_stop_routes: one row
                per route_id (first occurrence), route_short_name -> short_name,
                route_long_name -> long_name, route_type kept, feed dropped (178 routes).

Note: until Dec 7, 2026 the RDS database held 14,238 stops and 19,198 stop-route pairs, i.e. 40 and 1,202
fewer than these files. That difference was created by the database import step, not here; the SEPTA
tables were reloaded from these files on Dec 7 (server/sql/reload_septa.sql) and now have 14,278 / 178 / 20,400.
The GTFS source, the original CSVs and these cleaned files all agree (see data_processing/README.md, item 5).
"""
import pandas as pd

from _common import make_parser, require


def main():
    args = make_parser(__doc__).parse_args()
    out = args.output_dir / "septa_cleaned"
    out.mkdir(parents=True, exist_ok=True)

    stops = pd.read_csv(require(args.input_dir / "septa_stops.csv"), dtype=str)
    stops["stop_name"] = stops["stop_name"].str.strip()      # one source name has a leading blank
    has_xy = stops["latitude"].notna() & stops["longitude"].notna()
    stops["geog"] = ("POINT(" + stops["longitude"] + " " + stops["latitude"] + ")").where(has_xy)
    stops = stops.sort_values("stop_id", kind="stable")       # set B is sorted by stop_id (text order)
    stops[["stop_id", "stop_name", "geog"]].to_csv(out / "septa_stops_without_srid.csv", index=False)

    sr = pd.read_csv(require(args.input_dir / "septa_stop_routes.csv"), dtype=str)
    sr[["stop_id", "route_id"]].to_csv(out / "stop_routes.csv", index=False)

    routes = sr.drop_duplicates("route_id").rename(
        columns={"route_short_name": "short_name", "route_long_name": "long_name"})
    routes[["route_id", "short_name", "long_name", "route_type"]].to_csv(
        out / "transit_routes.csv", index=False)

    print(f"septa stops: {len(stops):,} rows ({(~has_xy).sum()} without coordinates)")
    print(f"septa stop_routes: {len(sr):,} rows")
    print(f"septa transit_routes: {len(routes):,} rows  ->  {out}")


if __name__ == "__main__":
    main()
