import { useMemo, useState } from 'react';
import { Download, ChevronLeft, ChevronRight, ArrowUpDown } from 'lucide-react';
import type { MatchRow, Outcome } from '@/lib/types';
import { outcomeOf, filterMatches, downloadCsv, uniqueTeams, uniqueTournaments } from '@/lib/stats';
import { EmptyState } from '@/components/ui';

type SortKey = 'date' | 'home_team' | 'away_team' | 'home_score' | 'away_score' | 'tournament' | 'country';
type ResultFilter = '' | Outcome;

const PAGE_SIZE = 25;

const OUTCOME_BADGE: Record<Outcome, { label: string; cls: string }> = {
  H: { label: 'H', cls: 'bg-pitch-500/15 text-pitch-300 border-pitch-500/30' },
  D: { label: 'D', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  A: { label: 'A', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
};

export default function MatchExplorerPage({ matches }: { matches: MatchRow[] }) {
  const teams = useMemo(() => uniqueTeams(matches), [matches]);
  const tournaments = useMemo(() => uniqueTournaments(matches), [matches]);

  const [team, setTeam] = useState('');
  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [tournament, setTournament] = useState('');
  const [result, setResult] = useState<ResultFilter>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);

  const filtered = useMemo(() => {
    let rows = filterMatches(matches, {
      team: team || undefined,
      tournament: tournament || undefined,
    });
    if (homeTeam) rows = rows.filter((r) => r.home_team === homeTeam);
    if (awayTeam) rows = rows.filter((r) => r.away_team === awayTeam);
    if (result) rows = rows.filter((r) => outcomeOf(r) === result);
    if (dateFrom) rows = rows.filter((r) => r.date >= dateFrom);
    if (dateTo) rows = rows.filter((r) => r.date <= dateTo);

    const cmp = (a: MatchRow, b: MatchRow): number => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') return av - bv;
      return String(av).localeCompare(String(bv));
    };
    rows = [...rows].sort((a, b) => (sortAsc ? cmp(a, b) : cmp(b, a)));
    return rows;
  }, [matches, team, homeTeam, awayTeam, tournament, result, dateFrom, dateTo, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(pageIdx, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const setSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const resetFilters = () => {
    setTeam(''); setHomeTeam(''); setAwayTeam(''); setTournament('');
    setResult(''); setDateFrom(''); setDateTo(''); setPageIdx(0);
  };

  const SortHeader = ({ label, k }: { label: string; k: SortKey }) => (
    <button
      onClick={() => setSort(k)}
      className={`inline-flex items-center gap-1 hover:text-white transition-colors ${sortKey === k ? 'text-pitch-300' : ''}`}
    >
      {label}
      <ArrowUpDown size={12} className="opacity-60" />
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="card p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
        <div>
          <label className="stat-label mb-1 block">Team (either side)</label>
          <select className="input-base w-full" value={team} onChange={(e) => { setTeam(e.target.value); setPageIdx(0); }}>
            <option value="">Any</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Home team</label>
          <select className="input-base w-full" value={homeTeam} onChange={(e) => { setHomeTeam(e.target.value); setPageIdx(0); }}>
            <option value="">Any</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Away team</label>
          <select className="input-base w-full" value={awayTeam} onChange={(e) => { setAwayTeam(e.target.value); setPageIdx(0); }}>
            <option value="">Any</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Tournament</label>
          <select className="input-base w-full" value={tournament} onChange={(e) => { setTournament(e.target.value); setPageIdx(0); }}>
            <option value="">Any</option>
            {tournaments.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Result</label>
          <select className="input-base w-full" value={result} onChange={(e) => { setResult(e.target.value as ResultFilter); setPageIdx(0); }}>
            <option value="">Any</option>
            <option value="H">Home win</option>
            <option value="D">Draw</option>
            <option value="A">Away win</option>
          </select>
        </div>
        <div>
          <label className="stat-label mb-1 block">Date from</label>
          <input type="date" className="input-base w-full" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPageIdx(0); }} />
        </div>
        <div>
          <label className="stat-label mb-1 block">Date to</label>
          <input type="date" className="input-base w-full" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPageIdx(0); }} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-400">
          <span className="font-semibold text-white tabular-nums">{filtered.length.toLocaleString()}</span> matches found
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={resetFilters}>Clear filters</button>
          <button
            className="btn-primary"
            disabled={filtered.length === 0}
            onClick={() => downloadCsv(`matches_export_${new Date().toISOString().slice(0, 10)}.csv`, filtered)}
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState message="No matches match your filters" hint="Try widening the date range or clearing filters." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy-700 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3"><SortHeader label="Date" k="date" /></th>
                <th className="px-4 py-3"><SortHeader label="Home team" k="home_team" /></th>
                <th className="px-4 py-3 text-center">Score</th>
                <th className="px-4 py-3"><SortHeader label="Away team" k="away_team" /></th>
                <th className="px-4 py-3"><SortHeader label="Tournament" k="tournament" /></th>
                <th className="px-4 py-3 hidden md:table-cell"><SortHeader label="Country" k="country" /></th>
                <th className="px-4 py-3 text-center">Neutral</th>
                <th className="px-4 py-3 text-center">Result</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r, i) => {
                const o = outcomeOf(r);
                return (
                  <tr key={`${r.date}-${r.home_team}-${r.away_team}-${i}`}
                    className="border-b border-navy-800/60 hover:bg-navy-800/50 transition-colors">
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-300 font-mono text-xs">{r.date}</td>
                    <td className="px-4 py-2.5 font-medium text-white text-right">{r.home_team}</td>
                    <td className="px-4 py-2.5 text-center font-mono font-semibold text-pitch-300 whitespace-nowrap">
                      {r.home_score} - {r.away_score}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-white">{r.away_team}</td>
                    <td className="px-4 py-2.5 text-slate-400 max-w-[200px] truncate">{r.tournament}</td>
                    <td className="px-4 py-2.5 text-slate-400 hidden md:table-cell">{r.country}</td>
                    <td className="px-4 py-2.5 text-center text-xs text-slate-400">{r.neutral ? 'Yes' : 'No'}</td>
                    <td className="px-4 py-2.5 text-center">
                      <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold ${OUTCOME_BADGE[o].cls}`}>
                        {OUTCOME_BADGE[o].label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <button className="btn-secondary" disabled={safePage === 0} onClick={() => setPageIdx(safePage - 1)}>
            <ChevronLeft size={16} /> Previous
          </button>
          <span className="text-sm text-slate-400">
            Page <span className="text-white font-semibold">{safePage + 1}</span> of {totalPages}
          </span>
          <button className="btn-secondary" disabled={safePage >= totalPages - 1} onClick={() => setPageIdx(safePage + 1)}>
            Next <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
