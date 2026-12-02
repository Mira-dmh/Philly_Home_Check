#!/usr/bin/env python3
"""Before/after comparison of two time_queries.js runs.

    python3 perf/make_report.py                       # perf/results/before vs perf/results/after
    python3 perf/make_report.py --before before --after after --out perf/results/report

Writes report.md, report.csv and chart.png (needs matplotlib; falls back to chart.svg without it).
Only the Python standard library is required otherwise. Reads summary.csv files; no database access.
"""
import argparse
import csv
import os
import sys
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))


def load(label_or_dir):
    d = label_or_dir if os.path.isdir(label_or_dir) else os.path.join(HERE, 'results', label_or_dir)
    path = os.path.join(d, 'summary.csv')
    if not os.path.exists(path):
        sys.exit(f'ERROR: {path} not found. Run: node perf/time_queries.js --label {os.path.basename(d)}')
    with open(path, newline='', encoding='utf-8') as f:
        return d, {r['case']: r for r in csv.DictReader(f)}


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def secs(ms):
    return '—' if ms is None else f'{ms / 1000:.2f} s'


def svg_chart(rows, path):
    """Minimal grouped horizontal bar chart without dependencies."""
    bar_h, gap, left, width = 14, 14, 230, 520
    vmax = max([v for r in rows for v in (r['b'], r['a']) if v is not None] + [15000]) / 1000
    h = 60 + len(rows) * (2 * bar_h + gap)
    scale = width / vmax
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{left + width + 90}" height="{h}" font-family="sans-serif" font-size="12">',
           '<text x="10" y="20" font-size="14" font-weight="bold">Execution time before vs after optimization (median, s)</text>']
    x15 = left + 15 * scale
    out.append(f'<line x1="{x15}" y1="30" x2="{x15}" y2="{h - 10}" stroke="#a33" stroke-dasharray="4,3"/>'
               f'<text x="{x15 + 3}" y="40" fill="#a33">15 s</text>')
    y = 50
    for r in rows:
        out.append(f'<text x="{left - 6}" y="{y + bar_h + 4}" text-anchor="end">{r["case"]}</text>')
        for v, color, name in ((r['b'], '#8a8f98', 'before'), (r['a'], '#2f6fdf', 'after')):
            if v is not None:
                w = max(1, v / 1000 * scale)
                out.append(f'<rect x="{left}" y="{y}" width="{w:.1f}" height="{bar_h - 2}" fill="{color}"/>'
                           f'<text x="{left + w + 4}" y="{y + bar_h - 3}">{v / 1000:.2f} ({name})</text>')
            y += bar_h
        y += gap
    out.append('</svg>')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--before', default='before')
    ap.add_argument('--after', default='after')
    ap.add_argument('--out', default=None)
    a = ap.parse_args()
    bdir, before = load(a.before)
    adir, after = load(a.after)
    out = a.out or os.path.join(HERE, 'results', f'report_{os.path.basename(bdir)}_vs_{os.path.basename(adir)}')
    os.makedirs(out, exist_ok=True)

    cases = list(before) + [c for c in after if c not in before]
    rows = []
    for c in cases:
        b, af = before.get(c, {}), after.get(c, {})
        bv, av = num(b.get('exec_ms_median')), num(af.get('exec_ms_median'))
        rows.append({
            'case': c,
            'route': b.get('route') or af.get('route', ''),
            'feature': b.get('feature') or af.get('feature', ''),
            'b': bv, 'a': av,
            'b_status': b.get('status', 'missing'), 'a_status': af.get('status', 'missing'),
            'speedup': (bv / av) if bv and av else None,
            'pct': ((bv - av) / bv * 100) if bv and av is not None else None,
        })

    with open(os.path.join(out, 'report.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['case', 'route', 'feature', 'before_exec_ms_median', 'after_exec_ms_median', 'speedup_x', 'reduction_pct', 'before_status', 'after_status'])
        for r in rows:
            w.writerow([r['case'], r['route'], r['feature'], r['b'] or '', r['a'] or '',
                        f"{r['speedup']:.1f}" if r['speedup'] else '', f"{r['pct']:.1f}" if r['pct'] is not None else '',
                        r['b_status'], r['a_status']])

    lines = [
        f'# Query optimization: `{os.path.basename(bdir)}` vs `{os.path.basename(adir)}`', '',
        f'Generated {datetime.now():%Y-%m-%d %H:%M}. Median of the server-side "Execution Time" from `EXPLAIN (ANALYZE, BUFFERS)`.', '',
        '| Query | Route | Feature | Before | After | Speed-up | Reduction | Before > 15 s |',
        '|---|---|---|---|---|---|---|---|',
    ]
    for r in rows:
        bt = secs(r['b']) if r['b_status'] == 'ok' else r['b_status']
        at = secs(r['a']) if r['a_status'] == 'ok' else r['a_status']
        lines.append(f"| {r['case']} | `{r['route']}` | {r['feature']} | {bt} | {at} | "
                     f"{(str(round(r['speedup'], 1)) + '×') if r['speedup'] else '—'} | "
                     f"{(str(round(r['pct'])) + ' %') if r['pct'] is not None else '—'} | "
                     f"{'yes' if (r['b'] or 0) > 15000 or r['b_status'].startswith('timeout') else 'no'} |")
    slow = [r['case'] for r in rows if (r['b'] or 0) > 15000 or r['b_status'].startswith('timeout')]
    lines += ['', f'Queries over 15 s before optimization: {", ".join(slow) if slow else "none"}.', '',
              f'Raw plans: `{os.path.relpath(bdir, HERE)}/` and `{os.path.relpath(adir, HERE)}/` (one .txt per query; indexes.txt lists the indexes present).', '']

    chart = None
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        labels = [r['case'] for r in rows]
        bvals = [(r['b'] or 0) / 1000 for r in rows]
        avals = [(r['a'] or 0) / 1000 for r in rows]
        fig, ax = plt.subplots(figsize=(10, 0.55 * len(rows) + 1.8))
        ys = range(len(rows))
        ax.barh([y - 0.2 for y in ys], bvals, height=0.4, label='before', color='#8a8f98')
        ax.barh([y + 0.2 for y in ys], avals, height=0.4, label='after', color='#2f6fdf')
        for y, v in zip(ys, bvals):
            ax.text(v, y - 0.2, f' {v:.2f}s', va='center', fontsize=8)
        for y, v in zip(ys, avals):
            ax.text(v, y + 0.2, f' {v:.2f}s', va='center', fontsize=8)
        ax.axvline(15, color='#a33', linestyle='--', linewidth=1)
        ax.text(15, len(rows) - 0.4, ' 15 s', color='#a33', fontsize=8)
        ax.set_yticks(list(ys))
        ax.set_yticklabels(labels)
        ax.invert_yaxis()
        ax.set_xlabel('Execution time (s, median of EXPLAIN ANALYZE runs)')
        ax.set_title('Philly HomeCheck: query execution time before vs after optimization')
        ax.legend(loc='lower right')
        fig.tight_layout()
        chart = os.path.join(out, 'chart.png')
        fig.savefig(chart, dpi=160)
    except ImportError:
        chart = os.path.join(out, 'chart.svg')
        svg_chart(rows, chart)
        print('matplotlib not installed: wrote chart.svg instead (pip install matplotlib for chart.png)')
    lines.append(f'![Execution time before vs after]({os.path.basename(chart)})')
    with open(os.path.join(out, 'report.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print('\n'.join(lines))
    print(f'\nSaved {out}/report.md, report.csv, {os.path.basename(chart)}')


if __name__ == '__main__':
    main()
