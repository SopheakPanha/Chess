import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../shared/db';
import { GRADE_COLOR, GRADE_LABEL, type Grade } from '../../shared/types';

const GRADES: Grade[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

const TAG_LABEL: Record<string, string> = {
  'allows-mate': 'Allowing checkmate',
  'missed-mate': 'Missing a checkmate',
  hanging: 'Leaving pieces undefended',
  'allows-fork': 'Allowing forks and double attacks',
  'allows-material': 'Allowing captures',
  'missed-fork': 'Missing forks and double attacks',
  'missed-material': 'Missing free material',
  positional: 'Positional slips',
};

export default function StatsTab() {
  const games = useLiveQuery(() => db.games.orderBy('date').toArray(), []);
  const puzzles = useLiveQuery(() => db.puzzles.toArray(), []);

  if (!games || !puzzles) return null;
  if (games.length === 0) {
    return (
      <section className="card">
        <h2>Stats</h2>
        <p className="muted small">Review a game or finish a bot game to start tracking your progress.</p>
      </section>
    );
  }

  const withAccuracy = games.filter((g) => g.accuracy !== null);
  const recent = withAccuracy.slice(-20);
  const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  const avgAll = avg(withAccuracy.map((g) => g.accuracy!));
  const avgRecent = avg(withAccuracy.slice(-5).map((g) => g.accuracy!));

  const totals: Record<Grade, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const tags = new Map<string, number>();
  for (const g of games) {
    for (const grade of GRADES) totals[grade] += g.counts[grade];
    for (const m of g.moves) {
      if (m.color !== g.userColor || (m.grade !== 'mistake' && m.grade !== 'blunder')) continue;
      for (const tag of m.tags) if (TAG_LABEL[tag]) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
  }
  const totalMoves = GRADES.reduce((sum, g) => sum + totals[g], 0) || 1;
  const topTags = [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxTag = topTags[0]?.[1] ?? 1;
  const blundersPerGame = totals.blunder / games.length;
  const hints = games.filter((g) => g.source === 'live');
  const solved = puzzles.reduce((s, p) => s + p.solved, 0);
  const missed = puzzles.reduce((s, p) => s + p.missed, 0);

  return (
    <>
      <section className="card">
        <h2>Overview</h2>
        <div className="stat-grid">
          <Stat value={games.length} label="games" />
          <Stat value={avgAll === null ? '–' : `${Math.round(avgAll)}%`} label="avg accuracy" />
          <Stat value={avgRecent === null ? '–' : `${Math.round(avgRecent)}%`} label="last 5 games" />
          <Stat value={blundersPerGame.toFixed(1)} label="blunders / game" />
          <Stat value={hints.length ? (hints.reduce((s, g) => s + g.hintsUsed, 0) / hints.length).toFixed(1) : '–'} label="hints / bot game" />
          <Stat value={solved + missed ? `${Math.round((solved / (solved + missed)) * 100)}%` : '–'} label="puzzles solved" />
        </div>
      </section>

      {recent.length > 1 && (
        <section className="card">
          <h2>Accuracy, last {recent.length} games</h2>
          <AccuracyChart values={recent.map((g) => g.accuracy!)} />
        </section>
      )}

      <section className="card">
        <h2>Your moves</h2>
        <div className="grade-bar">
          {GRADES.map((g) => (
            <div
              key={g}
              style={{ width: `${(totals[g] / totalMoves) * 100}%`, background: GRADE_COLOR[g] }}
              title={`${GRADE_LABEL[g]}: ${totals[g]}`}
            />
          ))}
        </div>
        <div className="grade-counts">
          {GRADES.map((g) => (
            <span key={g} className="grade-count">
              <span className="swatch" style={{ background: GRADE_COLOR[g] }} />
              {GRADE_LABEL[g]} {Math.round((totals[g] / totalMoves) * 100)}%
            </span>
          ))}
        </div>
      </section>

      {topTags.length > 0 && (
        <section className="card">
          <h2>What you miss most</h2>
          {topTags.map(([tag, count]) => (
            <div key={tag} className="tag-row">
              <span>{TAG_LABEL[tag]}</span>
              <div className="tag-bar">
                <div style={{ width: `${(count / maxTag) * 100}%` }} />
              </div>
              <span className="muted small">{count}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="muted small">{label}</span>
    </div>
  );
}

function AccuracyChart({ values }: { values: number[] }) {
  const w = 300;
  const h = 110;
  const pad = 22;
  const x = (i: number) => pad + (i * (w - pad - 8)) / Math.max(values.length - 1, 1);
  const y = (v: number) => h - 16 - (v / 100) * (h - 26);
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="chart" role="img" aria-label="Accuracy per game">
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={pad} x2={w - 8} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text x={pad - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
            {v}
          </text>
        </g>
      ))}
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="2.5" fill="var(--accent)">
          <title>{Math.round(v)}%</title>
        </circle>
      ))}
    </svg>
  );
}
