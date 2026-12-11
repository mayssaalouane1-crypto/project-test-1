import { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LineChart, Line, Legend } from 'recharts';
import { Lightbulb } from 'lucide-react';
import type { MatchRow } from '@/lib/types';
import {
  computeGlobalStats, computeYearlyStats, computeOutcomeDist,
  topTournaments, outcomeOf, uniqueTournaments,
} from '@/lib/stats';
import { ChartCard, EmptyState } from '@/components/ui';
import { tooltipStyle } from './OverviewPage';

function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  const den = Math.sqrt(vx * vy);
  return den === 0 ? 0 : cov / den;
}

function Interpretation({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-navy-850 border border-navy-700/60 px-4 py-3 mt-3">
      <Lightbulb size={15} className="mt-0.5 shrink-0 text-amber-300" />
      <p className="text-xs leading-relaxed text-slate-300">{children}</p>
    </div>
  );
}

export default function StatisticalAnalysisPage({ matches }: { matches: MatchRow[] }) {
  if (matches.length === 0) {
    return <EmptyState message="No data loaded" />;
  }

  const stats = computeGlobalStats(matches);
  const yearly = computeYearlyStats(matches);
  const outcomes = computeOutcomeDist(matches);
  const tournaments = topTournaments(matches, 12);

  // Goals distribution (0-9+)
  const goalBins = new Map<number, number>();
  for (const r of matches) {
    const g = Math.min(r.home_score + r.away_score, 9);
    goalBins.set(g, (goalBins.get(g) ?? 0) + 1);
  }
  const goalDist = [...goalBins.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([goals, count]) => ({ goals: goals === 9 ? '9+' : String(goals), count }));

  // Margin distribution
  const margins = new Map<number, number>();
  for (const r of matches) {
    const m = r.home_score - r.away_score;
    const b = Math.max(-5, Math.min(5, Math.abs(m) === 0 ? 0 : m));
    const key = Math.max(-5, Math.min(5, m));
    void b;
    margins.set(key, (margins.get(key) ?? 0) + 1);
  }
  const marginDist = [...margins.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([margin, count]) => ({ margin: margin > 0 ? `+${margin}` : String(margin), count }));

  // Correlations: total goals vs year; home advantage strength over time
  const corrGoalsYear = pearson(
    matches.map((r) => Number(r.date.slice(0, 4))),
    matches.map((r) => r.home_score + r.away_score),
  );

  // Home win rate by decade
  const decadeMap = new Map<number, { decade: number; homeWins: number; matches: number; goals: number }>();
  for (const r of matches) {
    const y = Number(r.date.slice(0, 4));
    const decade = Math.floor(y / 10) * 10;
    let cur = decadeMap.get(decade);
    if (!cur) {
      cur = { decade, homeWins: 0, matches: 0, goals: 0 };
      decadeMap.set(decade, cur);
    }
    cur.matches++;
    cur.goals += r.home_score + r.away_score;
    if (outcomeOf(r) === 'H') cur.homeWins++;
  }
  const decadeStats = [...decadeMap.values()]
    .sort((a, b) => a.decade - b.decade)
    .map((d) => ({
      decade: String(d.decade),
      homeWinPct: (d.homeWins / d.matches) * 100,
      avgGoals: d.goals / d.matches,
    }));

  const n = matches.length;
  const neutralMatches = matches.filter((r) => r.neutral);
  const nonNeutral = matches.filter((r) => !r.neutral);
  const neutralHome = computeGlobalStats(neutralMatches);
  const nonNeutralHome = computeGlobalStats(nonNeutral);
  const nonNeutralCount = nonNeutral.length;

  const maxOutcome = Math.max(...outcomes.map((o) => o.count), 1);

  return (
    <div className="space-y-6">
      {/* Descriptive statistics */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Descriptive statistics</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          {[
            ['Matches analysed', n.toLocaleString()],
            ['Mean goals per match', stats.avgGoalsPerMatch.toFixed(3)],
            ['Median total goals', String(medianTotalGoals(matches))],
            ['Std dev of total goals', stdTotalGoals(matches).toFixed(3)],
            ['Highest scoring match', `${maxGoalsMatch(matches)}`],
            ['Home win rate (non-neutral)', `${nonNeutralCount ? nonNeutralHome.homeWinPct.toFixed(1) : '0'}%`],
            ['Home win rate (neutral venue)', `${neutralMatches.length ? neutralHome.homeWinPct.toFixed(1) : '0'}%`],
            ['Correlation: year vs goals', corrGoalsYear.toFixed(3)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-navy-850 border border-navy-700/50 px-4 py-3">
              <div className="stat-label">{label}</div>
              <div className="mt-1 text-lg font-bold text-white tabular-nums">{value}</div>
            </div>
          ))}
        </div>
        <Interpretation>
          Across {n.toLocaleString()} matches, teams score {stats.avgGoalsPerMatch.toFixed(2)} goals per game on average.
          Home sides win {stats.homeWinPct.toFixed(1)}% of matches while scoring roughly{' '}
          {((stats.homeWinPct - stats.awayWinPct) / 1).toFixed(0)} percentage points more often than away sides —
          a persistent home-advantage effect in international football.
        </Interpretation>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div>
          <ChartCard title="Goals distribution" subtitle="Total goals per match (9+ grouped)">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={goalDist} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="goals" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
                <Bar dataKey="count" name="Matches" fill="#3ddc84" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            The distribution is right-skewed: most matches end with 2-3 total goals, while 7+ goal thrillers are rare.
            This skew is why average goals slightly exceed the median.
          </Interpretation>
        </div>

        <div>
          <ChartCard title="Match outcome distribution" subtitle="Home win / draw / away win counts">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={outcomes} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="outcome" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
                <Bar dataKey="count" name="Matches" radius={[4, 4, 0, 0]}>
                  {outcomes.map((_, i) => (
                    <Cell key={i} fill={['#3ddc84', '#fbbf24', '#38bdf8'][i]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            Draws ({stats.drawPct.toFixed(1)}%) are the hardest class for any classifier — their share is stable but
            no strong signal in team form separates them from decided matches, so machine-learning models typically
            show their weakest recall on draws.
          </Interpretation>
        </div>

        <div>
          <ChartCard title="Average goals by tournament" subtitle="Top 12 tournaments by matches played">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={tournaments} margin={{ top: 5, right: 10, left: -10, bottom: 45 }}>
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="tournament" tick={{ fill: '#64748b', fontSize: 10 }} angle={-30} textAnchor="end" interval={0} height={70} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
                <Bar dataKey="avgGoals" name="Avg goals" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            Friendlies and minor tournaments tend to produce more goals than knockout finals, where cautious play
            suppresses scoring — a useful context feature for the prediction models.
          </Interpretation>
        </div>

        <div>
          <ChartCard title="Home advantage over the decades" subtitle="Home win rate and average goals by decade">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={decadeStats} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="decade" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis yAxisId="l" tick={{ fill: '#64748b', fontSize: 11 }} unit="%" domain={[0, 100]} />
                <YAxis yAxisId="r" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
                <Line yAxisId="l" type="monotone" dataKey="homeWinPct" name="Home win %" stroke="#3ddc84" strokeWidth={2} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="avgGoals" name="Avg goals" stroke="#fbbf24" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            Historical trend: home advantage was strongest in football's early decades, then declined and
            stabilised — a signal the chronological ML split preserves rather than hides.
          </Interpretation>
        </div>

        <div>
          <ChartCard title="Goal margin distribution" subtitle="Home goals minus away goals (beyond ±5 grouped)">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={marginDist} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="margin" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
                <Bar dataKey="count" name="Matches" fill="#3ddc84" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            The margin distribution leans positive: the mode is 0 (draws), but one-goal home wins are more common
            than any other single margin, confirming the structural home edge.
          </Interpretation>
        </div>

        <div>
          <ChartCard title="Neutral vs non-neutral venues" subtitle="Home-team win rate in both settings">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={[
                  { setting: 'Non-neutral', homeWinPct: nonNeutralCount ? nonNeutralHome.homeWinPct : 0 },
                  { setting: 'Neutral', homeWinPct: neutralMatches.length ? neutralHome.homeWinPct : 0 },
                ]}
                margin={{ top: 5, right: 10, left: -10, bottom: 0 }}
              >
                <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="setting" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} unit="%" domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
                <Bar dataKey="homeWinPct" name="Home win %" fill="#3ddc84" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Interpretation>
            “Home” teams win far less often at neutral venues ({neutralMatches.length ? neutralHome.homeWinPct.toFixed(1) : '0'}%)
            than at true home grounds ({nonNeutralCount ? nonNeutralHome.homeWinPct.toFixed(1) : '0'}%) —
            evidence that the venue indicator carries real predictive information.
          </Interpretation>
        </div>
      </div>
    </div>
  );
}

function medianTotalGoals(rows: MatchRow[]): number {
  const sorted = rows.map((r) => r.home_score + r.away_score).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdTotalGoals(rows: MatchRow[]): number {
  const vals = rows.map((r) => r.home_score + r.away_score);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
}

function maxGoalsMatch(rows: MatchRow[]): string {
  let best: MatchRow | null = null;
  for (const r of rows) {
    if (!best || r.home_score + r.away_score > best.home_score + best.away_score) best = r;
  }
  return best ? `${best.home_team} ${best.home_score}-${best.away_score} ${best.away_team} (${best.date.slice(0, 4)})` : '-';
}
