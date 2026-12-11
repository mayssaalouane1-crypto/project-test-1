import { useMemo, useState } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import type { MatchRow } from '@/lib/types';
import {
  computeGlobalStats, computeYearlyStats, computeOutcomeDist,
  topTeamsByWins, topTeamsByGoals, topTournaments, filterMatches,
  uniqueTeams, uniqueTournaments, uniqueCountries,
} from '@/lib/stats';
import { StatCard, ChartCard } from '@/components/ui';

const GREEN = '#3ddc84';
const BLUE = '#38bdf8';
const AMBER = '#fbbf24';
const RED = '#f87171';

export default function OverviewPage({ matches }: { matches: MatchRow[] }) {
  const teams = useMemo(() => uniqueTeams(matches), [matches]);
  const tournaments = useMemo(() => uniqueTournaments(matches), [matches]);
  const countries = useMemo(() => uniqueCountries(matches), [matches]);

  const years = useMemo(
    () => matches.map((r) => Number(r.date.slice(0, 4))),
    [matches],
  );
  const minYear = years.length ? Math.min(...years) : 1872;
  const maxYear = years.length ? Math.max(...years) : 2026;

  const [yearFrom, setYearFrom] = useState<number>(minYear);
  const [yearTo, setYearTo] = useState<number>(maxYear);
  const [team, setTeam] = useState('');
  const [tournament, setTournament] = useState('');
  const [country, setCountry] = useState('');

  const filtered = useMemo(
    () =>
      filterMatches(matches, {
        yearFrom,
        yearTo,
        team: team || undefined,
        tournament: tournament || undefined,
        country: country || undefined,
      }),
    [matches, yearFrom, yearTo, team, tournament, country],
  );

  const stats = useMemo(() => computeGlobalStats(filtered), [filtered]);
  const yearly = useMemo(() => computeYearlyStats(filtered), [filtered]);
  const outcomes = useMemo(() => computeOutcomeDist(filtered), [filtered]);
  const topWins = useMemo(() => topTeamsByWins(filtered), [filtered]);
  const topGoals = useMemo(() => topTeamsByGoals(filtered), [filtered]);
  const tournamentsTop = useMemo(() => topTournaments(filtered), [filtered]);

  const outcomeColors = [GREEN, AMBER, BLUE];

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div>
          <label className="stat-label mb-1 block">Year from</label>
          <input type="number" className="input-base w-full" value={yearFrom}
            min={minYear} max={maxYear} onChange={(e) => setYearFrom(Number(e.target.value) || minYear)} />
        </div>
        <div>
          <label className="stat-label mb-1 block">Year to</label>
          <input type="number" className="input-base w-full" value={yearTo}
            min={minYear} max={maxYear} onChange={(e) => setYearTo(Number(e.target.value) || maxYear)} />
        </div>
        <div>
          <label className="stat-label mb-1 block">Team</label>
          <select className="input-base w-full" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">All teams</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Tournament</label>
          <select className="input-base w-full" value={tournament} onChange={(e) => setTournament(e.target.value)}>
            <option value="">All tournaments</option>
            {tournaments.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Country</label>
          <select className="input-base w-full" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">All countries</option>
            {countries.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <button className="btn-secondary" onClick={() => { setYearFrom(minYear); setYearTo(maxYear); setTeam(''); setTournament(''); setCountry(''); }}>
          Reset filters
        </button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total matches" value={stats.totalMatches.toLocaleString()} />
        <StatCard label="National teams" value={stats.totalTeams.toLocaleString()} />
        <StatCard label="Tournaments" value={stats.totalTournaments.toLocaleString()} />
        <StatCard label="Total goals" value={stats.totalGoals.toLocaleString()} />
        <StatCard label="Avg goals / match" value={stats.avgGoalsPerMatch.toFixed(2)} />
        <StatCard label="Home wins" value={`${stats.homeWinPct.toFixed(1)}%`} />
        <StatCard label="Draws" value={`${stats.drawPct.toFixed(1)}%`} />
        <StatCard label="Away wins" value={`${stats.awayWinPct.toFixed(1)}%`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ChartCard title="Matches per year" subtitle="Volume of international fixtures over time">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={yearly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="gMatches" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GREEN} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={GREEN} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="year" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v: number) => String(v)} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="matches" stroke={GREEN} strokeWidth={2} fill="url(#gMatches)" name="Matches" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Goals over time" subtitle="Average goals per match by year">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={yearly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="gGoals" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={BLUE} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={BLUE} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="year" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={['auto', 'auto']} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="avgGoals" stroke={BLUE} strokeWidth={2} fill="url(#gGoals)" name="Avg goals" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Match outcome distribution" subtitle="Share of home wins, draws and away wins">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={outcomes} dataKey="count" nameKey="outcome" innerRadius={60} outerRadius={95} paddingAngle={3}>
                {outcomes.map((_, i) => <Cell key={i} fill={outcomeColors[i]} />)}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [String(v), String(n)]} />
              <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Top 10 teams by victories" subtitle="Wins in the selected period">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topWins} layout="vertical" margin={{ top: 0, right: 20, left: 30, bottom: 0 }}>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis type="category" dataKey="team" width={100} tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
              <Bar dataKey="value" name="Wins" fill={GREEN} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Top 10 teams by goals scored" subtitle="Goals in the selected period">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topGoals} layout="vertical" margin={{ top: 0, right: 20, left: 30, bottom: 0 }}>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis type="category" dataKey="team" width={100} tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
              <Bar dataKey="value" name="Goals" fill={AMBER} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Tournament comparison" subtitle="Top tournaments by matches and average goals">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tournamentsTop} margin={{ top: 5, right: 10, left: -10, bottom: 40 }}>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="tournament" tick={{ fill: '#64748b', fontSize: 10 }} angle={-30} textAnchor="end" interval={0} height={60} />
              <YAxis yAxisId="l" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis yAxisId="r" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
              <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
              <Bar yAxisId="l" dataKey="matches" name="Matches" fill={GREEN} radius={[4, 4, 0, 0]} />
              <Bar yAxisId="r" dataKey="avgGoals" name="Avg goals" fill={RED} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}

export const tooltipStyle = {
  backgroundColor: '#0e1728',
  border: '1px solid #27395c',
  borderRadius: 8,
  color: '#e2e8f0',
  fontSize: 12,
};
