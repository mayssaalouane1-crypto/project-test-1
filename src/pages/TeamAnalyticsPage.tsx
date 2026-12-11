import { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { GitCompare } from 'lucide-react';
import type { MatchRow, TeamStats } from '@/lib/types';
import { computeTeamStats, uniqueTeams, outcomeOf } from '@/lib/stats';
import { StatCard, ChartCard, EmptyState } from '@/components/ui';
import { tooltipStyle } from './OverviewPage';

function teamYearly(rows: MatchRow[], team: string) {
  const map = new Map<number, { year: number; matches: number; wins: number; goals: number }>();
  for (const r of rows) {
    if (r.home_team !== team && r.away_team !== team) continue;
    const y = Number(r.date.slice(0, 4));
    let cur = map.get(y);
    if (!cur) {
      cur = { year: y, matches: 0, wins: 0, goals: 0 };
      map.set(y, cur);
    }
    cur.matches++;
    const gf = r.home_team === team ? r.home_score : r.away_score;
    const ga = r.home_team === team ? r.away_score : r.home_score;
    cur.goals += gf;
    if (gf > ga) cur.wins++;
  }
  return [...map.values()]
    .sort((a, b) => a.year - b.year)
    .map((v) => ({ ...v, winRate: v.matches ? (v.wins / v.matches) * 100 : 0 }));
}

function teamByTournament(rows: MatchRow[], team: string) {
  const map = new Map<string, { tournament: string; matches: number; wins: number; goals: number }>();
  for (const r of rows) {
    if (r.home_team !== team && r.away_team !== team) continue;
    let cur = map.get(r.tournament);
    if (!cur) {
      cur = { tournament: r.tournament, matches: 0, wins: 0, goals: 0 };
      map.set(r.tournament, cur);
    }
    cur.matches++;
    const gf = r.home_team === team ? r.home_score : r.away_score;
    const ga = r.home_team === team ? r.away_score : r.home_score;
    cur.goals += gf;
    if (gf > ga) cur.wins++;
  }
  return [...map.values()].sort((a, b) => b.matches - a.matches).slice(0, 10);
}

function TeamSummary({ stats, rows, team }: { stats: TeamStats; rows: MatchRow[]; team: string }) {
  const yearly = useMemo(() => teamYearly(rows, team), [rows, team]);
  const byTournament = useMemo(() => teamByTournament(rows, team), [rows, team]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Matches" value={stats.matches.toLocaleString()} />
        <StatCard label="Win rate" value={`${stats.winRate.toFixed(1)}%`} sub={`${stats.wins}W ${stats.draws}D ${stats.losses}L`} />
        <StatCard label="Goals scored" value={stats.goalsFor.toLocaleString()} sub={`${stats.goalsPerMatch.toFixed(2)} per match`} />
        <StatCard label="Goals conceded" value={stats.goalsAgainst.toLocaleString()} sub={`${(stats.goalsAgainst / stats.matches).toFixed(2)} per match`} />
        <StatCard label="Home record" value={`${stats.homeWins}W`} sub={`${stats.homeMatches} home matches`} />
        <StatCard label="Away record" value={`${stats.awayWins}W`} sub={`${stats.awayMatches} away matches`} />
        <StatCard label="Draws" value={stats.draws.toLocaleString()} />
        <StatCard label="Losses" value={stats.losses.toLocaleString()} />
      </div>

      <ChartCard title="Performance over time" subtitle="Win rate and matches played per year" height={280}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={yearly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="year" tick={{ fill: '#64748b', fontSize: 11 }} />
            <YAxis yAxisId="l" tick={{ fill: '#64748b', fontSize: 11 }} unit="%" domain={[0, 100]} />
            <YAxis yAxisId="r" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
            <Line yAxisId="l" type="monotone" dataKey="winRate" name="Win rate %" stroke="#3ddc84" strokeWidth={2} dot={false} />
            <Line yAxisId="r" type="monotone" dataKey="matches" name="Matches" stroke="#38bdf8" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Top tournaments" subtitle="Matches, wins and goals in the team's 10 most played competitions" height={280}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={byTournament} margin={{ top: 5, right: 10, left: -10, bottom: 45 }}>
            <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="tournament" tick={{ fill: '#64748b', fontSize: 10 }} angle={-25} textAnchor="end" interval={0} height={70} />
            <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
            <Line type="monotone" dataKey="matches" name="Matches" stroke="#3ddc84" strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="wins" name="Wins" stroke="#fbbf24" strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="goals" name="Goals" stroke="#f87171" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

function CompareTool({ matches, teams }: { matches: MatchRow[]; teams: string[] }) {
  const [teamA, setTeamA] = useState('');
  const [teamB, setTeamB] = useState('');
  const [compare, setCompare] = useState(false);
  const statsA = useMemo(() => (compare && teamA ? computeTeamStats(matches, teamA) : null), [compare, matches, teamA]);
  const statsB = useMemo(() => (compare && teamB ? computeTeamStats(matches, teamB) : null), [compare, matches, teamB]);

  const h2h = useMemo(() => {
    if (!compare || !teamA || !teamB) return null;
    let aWins = 0;
    let bWins = 0;
    let draws = 0;
    let aGoals = 0;
    let bGoals = 0;
    for (const r of matches) {
      const isAHome = r.home_team === teamA && r.away_team === teamB;
      const isBHome = r.home_team === teamB && r.away_team === teamA;
      if (!isAHome && !isBHome) continue;
      const gf = isAHome ? r.home_score : r.away_score;
      const ga = isAHome ? r.away_score : r.home_score;
      aGoals += gf;
      bGoals += ga;
      if (gf > ga) aWins++;
      else if (gf === ga) draws++;
      else bWins++;
    }
    return { aWins, bWins, draws, aGoals, bGoals };
  }, [compare, matches, teamA, teamB]);

  const rows: { label: string; a: number | string; b: number | string; fmt?: 'pct' }[] = statsA && statsB
    ? [
        { label: 'Matches', a: statsA.matches, b: statsB.matches },
        { label: 'Wins', a: statsA.wins, b: statsB.wins },
        { label: 'Draws', a: statsA.draws, b: statsB.draws },
        { label: 'Losses', a: statsA.losses, b: statsB.losses },
        { label: 'Win rate', a: statsA.winRate, b: statsB.winRate, fmt: 'pct' },
        { label: 'Goals scored', a: statsA.goalsFor, b: statsB.goalsFor },
        { label: 'Goals conceded', a: statsA.goalsAgainst, b: statsB.goalsAgainst },
        { label: 'Goals per match', a: statsA.goalsPerMatch, b: statsB.goalsPerMatch },
      ]
    : [];

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 mb-4">
        <GitCompare size={18} className="text-pitch-400" />
        <h3 className="text-sm font-semibold text-white">Compare two teams</h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <select className="input-base" value={teamA} onChange={(e) => setTeamA(e.target.value)}>
          <option value="">Team A</option>
          {teams.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="input-base" value={teamB} onChange={(e) => setTeamB(e.target.value)}>
          <option value="">Team B</option>
          {teams.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button className="btn-primary" disabled={!teamA || !teamB} onClick={() => setCompare(true)}>
          Compare
        </button>
      </div>

      {compare && statsA && statsB && h2h && (
        <div className="mt-6 animate-fade-up">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy-700 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-2 text-right pr-4">{teamA}</th>
                <th className="py-2 text-center">Metric</th>
                <th className="py-2 text-left pl-4">{teamB}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-navy-800/60">
                  <td className="py-2 pr-4 text-right font-semibold text-white tabular-nums">
                    {r.fmt === 'pct' ? `${Number(r.a).toFixed(1)}%` : (typeof r.a === 'number' ? r.a.toFixed(r.a % 1 ? 2 : 0) : r.a)}
                  </td>
                  <td className="py-2 text-center text-slate-400">{r.label}</td>
                  <td className="py-2 pl-4 font-semibold text-white tabular-nums">
                    {r.fmt === 'pct' ? `${Number(r.b).toFixed(1)}%` : (typeof r.b === 'number' ? r.b.toFixed(r.b % 1 ? 2 : 0) : r.b)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 rounded-lg bg-navy-850 border border-navy-700/60 p-4">
            <div className="stat-label mb-2">Head-to-head: {teamA} vs {teamB}</div>
            <p className="text-sm text-slate-300">
              They have met <span className="font-semibold text-white">{h2h.aWins + h2h.draws + h2h.bWins}</span> times:
              {teamA} won <span className="text-pitch-300 font-semibold">{h2h.aWins}</span>,
              {teamB} won <span className="text-sky-300 font-semibold">{h2h.bWins}</span>,
              {h2h.draws} draws. Goals: {h2h.aGoals} - {h2h.bGoals}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TeamAnalyticsPage({ matches }: { matches: MatchRow[] }) {
  const teams = useMemo(() => uniqueTeams(matches), [matches]);
  const [team, setTeam] = useState('');

  const stats = useMemo(() => (team ? computeTeamStats(matches, team) : null), [matches, team]);

  return (
    <div className="space-y-6">
      <div className="card p-4">
        <label className="stat-label mb-1 block">Select national team</label>
        <select className="input-base max-w-md w-full" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">Choose a team...</option>
          {teams.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {!team ? (
        <EmptyState message="Select a team to explore its full historical performance" hint="Statistics, form over time and tournament breakdowns are computed from the loaded dataset." />
      ) : !stats ? (
        <EmptyState message="No matches found for this team" />
      ) : (
        <TeamSummary stats={stats} rows={matches} team={team} />
      )}

      <CompareTool matches={matches} teams={teams} />
    </div>
  );
}
