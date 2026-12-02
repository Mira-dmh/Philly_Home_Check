# Query timings — label `after_indexes`

Run Wed Dec 02 2026 15:36:02 GMT-0500 (Eastern Standard Time) · 3 run(s) per query · `EXPLAIN (ANALYZE, BUFFERS)` · statement_timeout 300s · read-only session · app cache bypassed

Server: PostgreSQL 18.3 on aarch64-unknown-linux-gnu, compiled by aarch64-unknown-linux-gnu-gcc (GCC) 12.4.0, 64-bit  
PostGIS: POSTGIS="3.6.3 3d12666" [EXTENSION] PGSQL="180" GEOS="3.14.1-CAPI-1.20.5" PROJ="9.5.0 NETWORK_ENABLED=OFF URL_ENDPOINT=https://cdn.proj.org USER_WRITABLE_DIRECTORY=/tmp/proj DATABASE_PATH=/rdsdbbin/postgres-18.3.R2/share/proj/proj.db" (compiled against PROJ 9.5.0) LIBXML="2.12.10" LIBJSON="0.18" LIBPROTOBUF="1.4.0" WAGYU="0.5.0 (Internal)"

| Query | Route | Feature | Params | Execution time (median) | Min | 1st run | Wall (median) | > 15 s |
|---|---|---|---|---|---|---|---|---|
| Q5_resolution_time | `GET /resolution_time/:opa_account_num` | Property report > Violations tab > "How fast problems were resolved" | `["033185300"]` | 1.07 s | 1.04 s | 1.34 s | 1.20 s | no |
| Q6_nearby_incidents_1km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (default 1 km) | `["033185300",1000]` | 0.01 s | 0.01 s | 0.28 s | 0.02 s | no |
| Q6_nearby_incidents_2km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (2 km button) | `["033185300",2000]` | 0.04 s | 0.03 s | 0.11 s | 0.06 s | no |
| Q7_high_violation_properties | `GET /high_violation_properties` | Violations page > "Properties with many violations close to transit" | `[]` | 15.97 s | 15.59 s | 29.68 s | 16.11 s | yes |
| Q9_high_violation_routes | `GET /high_violation_routes` | Transit page > "Routes that pass the most problem properties" | `[]` | 23.57 s | 23.01 s | 23.01 s | 23.86 s | yes |
| Q10_open_violations | `GET /open_violations` | Violations page > "Open violations at an address" / report "Open violations" | `["5400 LINDBERGH BLVD"]` | 0.00 s | 0.00 s | 0.01 s | 0.02 s | no |
| Q11_compare_properties | `GET /compare_properties` | Compare page (two homes side by side) | `["886760975","033185300"]` | 0.50 s | 0.42 s | 1.03 s | 0.74 s | no |

Execution time = "Execution Time" reported by EXPLAIN ANALYZE on the server; wall = round trip measured by this script. Raw plans: one `.txt` file per query in this folder; `indexes.txt` lists the indexes that existed during the run.
