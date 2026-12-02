# Query optimization: `before_v2` vs `after`

Generated 2026-12-02 15:44. Median of the server-side "Execution Time" from `EXPLAIN (ANALYZE, BUFFERS)`.

| Query | Route | Feature | Before | After | Speed-up | Reduction | Before > 15 s |
|---|---|---|---|---|---|---|---|
| Q5_resolution_time | `GET /resolution_time/:opa_account_num` | Property report > Violations tab > "How fast problems were resolved" | 0.84 s | 0.37 s | 2.3× | 56 % | no |
| Q6_nearby_incidents_1km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (default 1 km) | 0.15 s | 0.01 s | 16.9× | 94 % | no |
| Q6_nearby_incidents_2km | `GET /nearby_incidents/:parcel_number` | Property report > "Crime nearby" tab (2 km button) | 0.15 s | 0.03 s | 4.5× | 78 % | no |
| Q7_high_violation_properties | `GET /high_violation_properties` | Violations page > "Properties with many violations close to transit" | 20.31 s | 0.23 s | 86.9× | 99 % | yes |
| Q9_high_violation_routes | `GET /high_violation_routes` | Transit page > "Routes that pass the most problem properties" | 23.52 s | 0.00 s | 117583.5× | 100 % | yes |
| Q10_open_violations | `GET /open_violations` | Violations page > "Open violations at an address" / report "Open violations" | 0.50 s | 0.00 s | 2506.0× | 100 % | no |
| Q11_compare_properties | `GET /compare_properties` | Compare page (two homes side by side) | 1.06 s | 0.56 s | 1.9× | 47 % | no |

Queries over 15 s before optimization: Q7_high_violation_properties, Q9_high_violation_routes.

Raw plans: `results/before_v2/` and `results/after/` (one .txt per query; indexes.txt lists the indexes present).

![Execution time before vs after](chart.png)
