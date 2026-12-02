# Query timings — label `before_v2`

Run Wed Dec 02 2026 15:30:42 GMT-0500 (Eastern Standard Time) · 5 run(s) per query · `EXPLAIN (ANALYZE, BUFFERS)` · statement_timeout 300s · read-only session · app cache bypassed

Server: PostgreSQL 18.3 on aarch64-unknown-linux-gnu, compiled by aarch64-unknown-linux-gnu-gcc (GCC) 12.4.0, 64-bit  
PostGIS: POSTGIS="3.6.3 3d12666" [EXTENSION] PGSQL="180" GEOS="3.14.1-CAPI-1.20.5" PROJ="9.5.0 NETWORK_ENABLED=OFF URL_ENDPOINT=https://cdn.proj.org USER_WRITABLE_DIRECTORY=/tmp/proj DATABASE_PATH=/rdsdbbin/postgres-18.3.R2/share/proj/proj.db" (compiled against PROJ 9.5.0) LIBXML="2.12.10" LIBJSON="0.18" LIBPROTOBUF="1.4.0" WAGYU="0.5.0 (Internal)"

| Query | Route | Feature | Params | Execution time (median) | Min | 1st run | Wall (median) | > 15 s |
|---|---|---|---|---|---|---|---|---|
| Q5_resolution_time | `GET /resolution_time/:opa_account_num` | Property report > Violations tab > "How fast problems were resolved" | `["033185300"]` | 0.84 s | 0.80 s | 7.04 s | 0.90 s | no |
| Q6_nearby_incidents_1km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (default 1 km) | `["033185300",1000]` | 0.15 s | 0.15 s | 0.80 s | 0.23 s | no |
| Q6_nearby_incidents_2km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (2 km button) | `["033185300",2000]` | 0.15 s | 0.15 s | 0.15 s | 0.17 s | no |
| Q7_high_violation_properties | `GET /high_violation_properties` | Violations page > "Properties with many violations close to transit" | `[]` | 20.31 s | 19.21 s | 23.69 s | 20.37 s | yes |
| Q9_high_violation_routes | `GET /high_violation_routes` | Transit page > "Routes that pass the most problem properties" | `[]` | 23.52 s | 23.06 s | 23.06 s | 23.65 s | yes |
| Q10_open_violations | `GET /open_violations` | Violations page > "Open violations at an address" / report "Open violations" | `["5400 LINDBERGH BLVD"]` | 0.50 s | 0.48 s | 1.99 s | 0.59 s | no |
| Q11_compare_properties | `GET /compare_properties` | Compare page (two homes side by side) | `["886760975","033185300"]` | 1.06 s | 0.92 s | 1.32 s | 1.13 s | no |

Execution time = "Execution Time" reported by EXPLAIN ANALYZE on the server; wall = round trip measured by this script. Raw plans: one `.txt` file per query in this folder; `indexes.txt` lists the indexes that existed during the run.
