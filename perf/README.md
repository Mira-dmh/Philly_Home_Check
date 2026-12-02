# Philly HomeCheck 查询性能测试工具（perf/）

这套工具用来回应 mentor 的两条要求：

1. 用执行时间证明**至少 2 个查询在优化前超过 15 秒**。
2. 证明优化后变快了：给出 before/after 对比表和柱状图，可以直接放进 final report。

每个查询对应网站上的哪个功能，见 `api_spec_revised.md` 第 1.4 节 "Query-to-feature mapping"，下面的表里也列了。

**安全说明：**

- `time_queries.js` 只做 `EXPLAIN ANALYZE` 和 `SELECT`，并在会话里设置 `default_transaction_read_only = on`。即使 SQL 写错，数据库也会拒绝写入。
- 数据库账号密码从 `philly-homecheck-site/server/config.json` 读取，经 `server/config.js` 加载，也支持 `RDS_*` 环境变量。**密码不会打印，也不会写进结果文件。**
- 会改数据库的只有 `optimize.sql`、`rollback.sql` 和 `drop_existing_for_baseline.sql`。它们**不会自动运行**，必须手动执行，用 `run_sql.js` 时还要加 `--confirm`。执行前请先得到全组同意。

## 文件

| 文件 | 作用 | 会改数据库吗 |
|---|---|---|
| `time_queries.js` | 对 Q5、Q6、Q7、Q9、Q10、Q11 跑 `EXPLAIN (ANALYZE, BUFFERS)`，每个跑 N 次（默认 3 次），保存执行计划、CSV 和 Markdown 汇总 | 否，只读 |
| `queries_snapshot.js` | `routes.js` 里这些 SQL 的备份。正常情况下脚本会从你本地的 `server/routes.js` 实时提取，保证和网站用的 SQL 完全一致 | — |
| `list_indexes.sql` | 列出现有索引、空间列类型、表大小和统计信息更新时间 | 否，只读 |
| `optimize.sql` | 建议新建的索引（GiST 和 B-tree，全部以 `perf_` 开头）加 `ANALYZE` | **是**，需要同意 |
| `rollback.sql` | 删除 `optimize.sql` 建的 `perf_*` 索引和两个物化视图（网站会自动退回原来的 SQL） | **是** |
| `drop_existing_for_baseline.sql` | **模板**，全部是注释。只有在现有索引已经让查询很快、需要临时去掉它们才能测出真实 baseline 时才用 | **是**（填写后） |
| `materialized_views.sql` | 为 Q7、Q9 建两个物化视图 `mv_property_violation_stats`、`mv_route_high_violation_stats`（含索引） | **是** |
| `refresh_materialized_views.sql` | 重新导入任何数据后刷新这两个物化视图（`CONCURRENTLY`，刷新期间网站照常可用） | **是** |
| `run_sql.js` | 电脑上没有 `psql` 时，用它执行上面这些 `.sql` 文件；只接受这几个文件 | 视文件而定 |
| `make_report.py` | 读取 before 和 after 两次结果，生成 `report.md`、`report.csv` 和 `chart.png` | 否 |

## 测试的查询和参数

参数和前端实际发出的请求一致：

| Case | 路由 | 网站功能 | 参数 | 为什么选它 |
|---|---|---|---|---|
| Q5_resolution_time | `/resolution_time/:opa` | 房产报告 → Violations → "How fast problems were resolved" | `033185300` | 网站示例房 912 S 58TH ST，前端会补齐成 9 位 |
| Q6_nearby_incidents_1km | `/nearby_incidents/:parcel` | 房产报告 → "Crime nearby"（默认 1 km） | `033185300`, 1000 | 默认半径 |
| Q6_nearby_incidents_2km | 同上 | 同上（点 2 km 按钮） | `033185300`, 2000 | UI 里最大的半径 |
| Q7_high_violation_properties | `/high_violation_properties` | Violations 页 → "Properties with many violations close to transit" | 无 | 全市扫描；网站上约 20 秒 |
| Q9_high_violation_routes | `/high_violation_routes` | Transit 页 → "Routes that pass the most problem properties" | 无 | 全市扫描；网站上约 20 秒 |
| Q10_open_violations | `/open_violations?address=` | Violations 页 → "Open violations at an address" | `5400 LINDBERGH BLVD` | 有 68 条 open violations，结果不为空 |
| Q11_compare_properties | `/compare_properties` | Compare 页 | `886760975`, `033185300` | README 里的示例组合 |

网站后端会把 Q7 和 Q9 的结果缓存 10 分钟，但这个脚本直接连数据库，**不经过网站缓存**，测到的就是 SQL 本身的时间。

## 结果（Dec 2 2026，已执行）

全部在补零后的数据上测，每个查询 5 次，取 `EXPLAIN ANALYZE` Execution Time 的中位数。

| Query | 网站功能 | before_v2 | 只加索引（after_indexes） | after（索引 + 改写 / 物化视图） | 加速 |
|---|---|---|---|---|---|
| Q5 | 房产报告 → 处理速度 | 0.84 s | 1.07 s | 0.37 s | 2.3× |
| Q6 1 km | 房产报告 → 周边犯罪 | 0.15 s | 0.01 s | 0.01 s | 17× |
| Q6 2 km | 同上（2 km） | 0.15 s | 0.04 s | 0.03 s | 4.5× |
| Q7 | Violations 页 → 高违规且近交通的房产 | **20.31 s** | 15.97 s | 0.23 s | 87× |
| Q9 | Transit 页 → 经过最多问题房产的线路 | **23.52 s** | 23.57 s | 0.0002 s | > 1000× |
| Q10 | 某地址的未结违规 | 0.50 s | 0.0008 s | 0.0002 s | > 1000× |
| Q11 | Compare 页 | 1.06 s | 0.50 s | 0.56 s | 1.9× |

目录：`results/before_v2/`、`results/after_indexes/`、`results/after/`，对比报告和柱状图在
`results/report_before_v2_vs_after/`（`make_report.py --before before_v2 --after after` 生成）。

做了什么：

1. `optimize.sql`：`perf_incidents_geog_gist`（GiST）、`perf_violations_opa_status`、`perf_properties_address_upper`、
   `perf_violations_resolved_cover`、`perf_properties_zip_value`，以及 `pg_trgm` + `perf_properties_address_trgm`
   （地址自动补全的 `ILIKE '%…%'`），最后 `ANALYZE`。
2. 只加索引后 Q7 仍要 16 s、Q9 仍要 23.6 s：时间花在 73 万条违规的聚合（work_mem 不够，溢出到磁盘）、
   4.8 万次 PostGIS 半径查找和 140 万行的外部排序上，索引帮不上。
3. 所以 Q7、Q9 改为读物化视图（`materialized_views.sql`）：先按 `opa_account_num` 预聚合违规再 join，
   用 `LATERAL` 逐个房产查 500 m 内站点（避免 140 万行排序）。结果和原 SQL 完全一致（Q7 按 `parcel_number`
   打破并列，顺序也一致；Q9 138 行逐行一致）。建视图约 55 s。服务器在视图不存在时自动退回原 SQL，10 分钟缓存保留。
4. Q5 改写：本房产的违规走 `opa_account_num` 索引；全市平均只算这个房产有的类别（走覆盖索引的 index-only scan），
   结果逐行一致。

**重新导入数据后**一定要运行：

```bash
node perf/run_sql.js perf/refresh_materialized_views.sql --confirm
```

## 准备（只需一次）

在 Mac 终端执行：

```bash
cd /Users/dingdingjiang/Desktop/Philly_Home_Check
git pull                                   # 确认 routes.js 是最新的
ls philly-homecheck-site/server/config.json   # 必须存在，就是本地跑后端用的那个文件
(cd philly-homecheck-site/server && npm install)   # 脚本用后端已经装好的 pg
node perf/time_queries.js --dry-run        # 只打印 SQL 和参数，不连数据库，用来检查
```

- 如果 dry-run 每个查询后面显示 `[routes.js (= snapshot)]`，说明用的是本地 `routes.js` 里的 SQL，并且和备份一致。
- 如果显示 `CHANGED since snapshot`，说明队友改过 SQL。这不影响运行，脚本测的就是改过之后的版本。
- 连接超时（`ETIMEDOUT`）时，要把你当前的 IP 加进 RDS 安全组，和本地跑后端一样，见 `philly-homecheck-site/README.md` 第 3 步。

## 步骤

### 1）查看现有索引（只读）

```bash
node perf/run_sql.js perf/list_indexes.sql
# 或者用 psql：psql "host=<RDS host> port=5432 dbname=philly_homecheck user=<user> sslmode=require" -f perf/list_indexes.sql
```

记下这几项：

- `septa_stops.geog` 和 `incidents.geog` 有没有 GiST 索引。
- `violations.opa_account_num` 有没有索引。
- `properties.parcel_number` 是不是主键。
- `gis_point` 是 geometry 还是 geography。

然后对照 `optimize.sql` 的注释，**删掉已经存在的那几条 CREATE INDEX**，避免重复建索引。

### 2）跑 before

```bash
node perf/time_queries.js --label before
# 只跑某几个：--only Q7,Q9；多跑几次：--runs 5；同时测不带 EXPLAIN 的真实取数时间：--plain
```

结果保存在 `perf/results/before/`：

- `summary.md`：汇总表。
- `summary.csv`
- `Q7_high_violation_properties.txt` 等：每次运行的完整执行计划。
- `indexes.txt`：测试当时存在的索引，作为证据。
- `meta.json`

`summary.md` 里有一列 **"> 15 s"**。按网站上的经验，Q7 和 Q9 大约 20 秒，应该会显示 yes。

> **如果没有任何查询超过 15 秒**，通常是因为现有索引已经让查询很快了。这时要得到真实的"优化前" baseline，需要临时删掉这些索引：
>
> 1. 根据第 1 步的输出填写 `drop_existing_for_baseline.sql`。
> 2. 执行 PART 1（删除）。
> 3. 重新跑 `--label before`。
> 4. 马上执行 PART 2（恢复）。
>
> 不要删主键或唯一约束对应的索引。删除期间网站会变慢，所以要尽快恢复。这一步同样需要全组同意。

### 3）执行 optimize.sql（需要同意）

```bash
node perf/run_sql.js perf/optimize.sql --dry-run    # 先看会执行哪些语句
node perf/run_sql.js perf/optimize.sql --confirm    # 确认后执行（或者 psql -f perf/optimize.sql）
```

每条语句都会打印执行时间。建索引期间会阻塞写入，但网站本身只读，所以不受影响。

### 4）跑 after

```bash
node perf/time_queries.js --label after
```

### 5）生成对比报告

```bash
/opt/miniconda3/bin/pip install matplotlib          # 只需一次；不装的话会改为输出 chart.svg
/opt/miniconda3/bin/python perf/make_report.py      # 默认比较 results/before 和 results/after
# 自定义：--before before --after after --out perf/results/report
```

输出在 `perf/results/report_before_vs_after/`：

- `report.md`：表格列出 before、after、加速倍数、降低百分比，以及优化前是否超过 15 秒。
- `report.csv`
- `chart.png`：柱状图，图上画了 15 秒的参考线。

### 想恢复原状

```bash
node perf/run_sql.js perf/rollback.sql --confirm
```

## final report 截图建议

1. **终端截图**：截 `node perf/time_queries.js --label before` 跑完后打印的汇总表。截图里要能看到 `Execution time` 和 `> 15 s` 两列，以及命令本身。
2. **执行计划截图**：用 VS Code 打开 `perf/results/before/Q7_high_violation_properties.txt`。截 `run 1` 那一段的最后几行（`Planning Time`、`Execution Time: …… ms`），再截一段能看到 Seq Scan 或 Hash Join 的地方，用来说明慢在哪里。Q9 同样截一张。
3. **after 对照**：截 after 目录下同一个文件的 `Execution Time`，最好能看到 `Index Scan using perf_...`，证明用上了新索引。
4. **对比图**：把 `chart.png` 直接插入报告；`report.md` 里的表格可以复制进 Word 或 Google Docs。
5. **功能对应**：报告里放一张 "Query → 页面 → 用户操作" 表，可以直接用 API spec 第 1.4 节。另外可以截网站 Violations 页和 Transit 页首次加载时显示 "takes about 20 seconds" 的提示。
6. 截图里**不要露出** `config.json`、终端里的 RDS 用户名和密码，也不要露出 AWS 控制台。脚本只会打印数据库名和主机名。

## 说明和局限

- `EXPLAIN ANALYZE` 的 `Execution Time` 是服务器端的执行时间，不包括把结果传回客户端的时间。`--plain` 会额外测"实际执行并取回所有行"的时间，更接近网站实际体验。
- 第一次运行时缓存还是冷的，通常最慢，所以汇总表同时列了 `1st run`、`min` 和 `median`。报告里建议用 median，并说明一共运行了 N 次。
- Q7 和 Q9 的主要开销是对 73 万条违章做全表聚合，单靠索引不一定能降到很低。`optimize.sql` 末尾的 Option B（物化视图）效果更大，但要改 `routes.js`，所以只作为注释保留，供讨论。
- 前导零问题已在 Nov 18 修复（55,396 个 parcel 补成 9 位）。`results/before/` 是修复前测的（Q7 20.38 s、Q9 22.92 s），`results/before_v2/` 是修复后在同一份数据上重测的 baseline，报告请用 before_v2 和 after 对比。
- `queries_snapshot.js` 保存的是**优化前**的 SQL，所以现在 dry-run 对 Q5、Q7、Q9 会显示 `CHANGED since snapshot`，这是预期的。
- `results/` 里没有敏感信息，可以提交到 git，作为报告附件；不想提交也可以加进 `.gitignore`。
