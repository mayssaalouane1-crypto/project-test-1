import type {
  GlobalStats,
  MatchRow,
  OutcomeDist,
  TeamRank,
  TeamStats,
  TournamentStats,
  YearlyStats,
} from './types';

export function filterMatches(
  rows: MatchRow[],
  f: { yearFrom?: number; yearTo?: number; team?: string; tournament?: string; country?: string },
): MatchRow[] {
  return rows.filter((r) => {
    if (f.yearFrom && Number(r.date.slice(0, 4)) < f.yearFrom) return false;
    if (f.yearTo && Number(r.date.slice(0, 4)) > f.yearTo) return false;
    if (f.team && r.home_team !== f.team && r.away_team !== f.team) return false;
    if (f.tournament && r.tournament !== f.tournament) return false;
    if (f.country && r.country !== f.country) return false;
    return true;
  });
}

export function outcomeOf(r: MatchRow): 'H' | 'D' | 'A' {
  if (r.home_score > r.away_score) return 'H';
  if (r.home_score === r.away_score) return 'D';
  return 'A';
}

export function computeGlobalStats(rows: MatchRow[]): GlobalStats {
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let goals = 0;
  let homeWinsExNeutral = 0;
  let homeMatchesExNeutral = 0;
  let homeWinsNeutral = 0;
  let homeMatchesNeutral = 0;
  const teams = new Set<string>();
  const tournaments = new Set<string>();

  for (const r of rows) {
    const o = outcomeOf(r);
    if (o === 'H') homeWins++;
    else if (o === 'D') draws++;
    else awayWins++;
    goals += r.home_score + r.away_score;
    teams.add(r.home_team);
    teams.add(r.away_team);
    tournaments.add(r.tournament);
    if (r.neutral) {
      homeMatchesNeutral++;
      if (o === 'H') homeWinsNeutral++;
    } else {
      homeMatchesExNeutral++;
      if (o === 'H') homeWinsExNeutral++;
    }
  }

  const n = rows.length || 1;
  return {
    totalMatches: rows.length,
    totalTeams: teams.size,
    totalTournaments: tournaments.size,
    totalGoals: goals,
    avgGoalsPerMatch: goals / n,
    homeWinPct: (homeWins / n) * 100,
    drawPct: (draws / n) * 100,
    awayWinPct: (awayWins / n) * 100,
    homeWinRateExNeutral: homeMatchesExNeutral ? (homeWinsExNeutral / homeMatchesExNeutral) * 100 : 0,
    homeWinRateNeutral: homeMatchesNeutral ? (homeWinsNeutral / homeMatchesNeutral) * 100 : 0,
  };
}

export function computeYearlyStats(rows: MatchRow[]): YearlyStats[] {
  const byYear = new Map<number, { matches: number; goals: number }>();
  for (const r of rows) {
    const y = Number(r.date.slice(0, 4));
    const cur = byYear.get(y) ?? { matches: 0, goals: 0 };
    cur.matches++;
    cur.goals += r.home_score + r.away_score;
    byYear.set(y, cur);
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, v]) => ({
      year,
      matches: v.matches,
      goals: v.goals,
      avgGoals: v.matches ? v.goals / v.matches : 0,
    }));
}

export function computeOutcomeDist(rows: MatchRow[]): OutcomeDist[] {
  const counts = { H: 0, D: 0, A: 0 };
  for (const r of rows) counts[outcomeOf(r)]++;
  const n = rows.length || 1;
  return [
    { outcome: 'Home win', count: counts.H, pct: (counts.H / n) * 100 },
    { outcome: 'Draw', count: counts.D, pct: (counts.D / n) * 100 },
    { outcome: 'Away win', count: counts.A, pct: (counts.A / n) * 100 },
  ];
}

function teamRecord(rows: MatchRow[]): Map<string, TeamStats> {
  const map = new Map<string, TeamStats>();
  const get = (t: string): TeamStats => {
    let s = map.get(t);
    if (!s) {
      s = {
        team: t,
        matches: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRate: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalsPerMatch: 0,
        homeMatches: 0,
        homeWins: 0,
        awayMatches: 0,
        awayWins: 0,
      };
      map.set(t, s);
    }
    return s;
  };
  for (const r of rows) {
    const h = get(r.home_team);
    const a = get(r.away_team);
    const o = outcomeOf(r);
    h.matches++;
    a.matches++;
    h.goalsFor += r.home_score;
    h.goalsAgainst += r.away_score;
    a.goalsFor += r.away_score;
    a.goalsAgainst += r.home_score;
    h.homeMatches++;
    a.awayMatches++;
    if (o === 'H') {
      h.wins++;
      a.losses++;
      h.homeWins++;
    } else if (o === 'D') {
      h.draws++;
      a.draws++;
    } else {
      a.wins++;
      h.losses++;
      a.awayWins++;
    }
  }
  for (const s of map.values()) {
    s.winRate = s.matches ? (s.wins / s.matches) * 100 : 0;
    s.goalsPerMatch = s.matches ? s.goalsFor / s.matches : 0;
  }
  return map;
}

export function computeAllTeamStats(rows: MatchRow[]): Map<string, TeamStats> {
  return teamRecord(rows);
}

export function computeTeamStats(rows: MatchRow[], team: string): TeamStats | null {
  return teamRecord(rows.filter((r) => r.home_team === team || r.away_team === team)).get(team) ?? null;
}

export function topTeamsByWins(rows: MatchRow[], n = 10): TeamRank[] {
  return [...teamRecord(rows).values()]
    .sort((a, b) => b.wins - a.wins)
    .slice(0, n)
    .map((s) => ({ team: s.team, value: s.wins }));
}

export function topTeamsByGoals(rows: MatchRow[], n = 10): TeamRank[] {
  return [...teamRecord(rows).values()]
    .sort((a, b) => b.goalsFor - a.goalsFor)
    .slice(0, n)
    .map((s) => ({ team: s.team, value: s.goalsFor }));
}

export function topTournaments(rows: MatchRow[], n = 10): TournamentStats[] {
  const map = new Map<string, { matches: number; goals: number; homeWins: number }>();
  for (const r of rows) {
    let cur = map.get(r.tournament);
    if (!cur) {
      cur = { matches: 0, goals: 0, homeWins: 0 };
      map.set(r.tournament, cur);
    }
    cur.matches++;
    cur.goals += r.home_score + r.away_score;
    if (outcomeOf(r) === 'H') cur.homeWins++;
  }
  return [...map.entries()]
    .sort((a, b) => b[1].matches - a[1].matches)
    .slice(0, n)
    .map(([tournament, v]) => ({
      tournament,
      matches: v.matches,
      avgGoals: v.matches ? v.goals / v.matches : 0,
      homeWinPct: v.matches ? (v.homeWins / v.matches) * 100 : 0,
    }));
}

export function teamForm(rows: MatchRow[], team: string, beforeDate: string, lastN = 5): { w: number; d: number; l: number; avgScored: number; avgConceded: number; winRate: number; total: number; matchesUsed: number } {
  const played = rows
    .filter((r) => r.date < beforeDate && (r.home_team === team || r.away_team === team))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const recent = played.slice(-lastN);
  let w = 0;
  let d = 0;
  let l = 0;
  let scored = 0;
  let conceded = 0;
  for (const r of recent) {
    const isHome = r.home_team === team;
    const gf = isHome ? r.home_score : r.away_score;
    const ga = isHome ? r.away_score : r.home_score;
    scored += gf;
    conceded += ga;
    if (gf > ga) w++;
    else if (gf === ga) d++;
    else l++;
  }
  const n = recent.length || 1;
  return {
    w,
    d,
    l,
    avgScored: scored / n,
    avgConceded: conceded / n,
    winRate: (w / n) * 100,
    total: played.length,
    matchesUsed: recent.length,
  };
}

export function uniqueTeams(rows: MatchRow[]): string[] {
  const s = new Set<string>();
  for (const r of rows) {
    s.add(r.home_team);
    s.add(r.away_team);
  }
  return [...s].sort();
}

export function uniqueTournaments(rows: MatchRow[]): string[] {
  return [...new Set(rows.map((r) => r.tournament))].sort();
}

export function uniqueCountries(rows: MatchRow[]): string[] {
  return [...new Set(rows.map((r) => r.country))].sort();
}

export function toCsv(rows: MatchRow[]): string {
  const header = 'date,home_team,away_team,home_score,away_score,tournament,city,country,neutral';
  const lines = rows.map((r) =>
    [
      r.date,
      r.home_team,
      r.away_team,
      r.home_score,
      r.away_score,
      r.tournament,
      r.city,
      r.country,
      r.neutral,
    ]
      .map((v) => (String(v).includes(',') ? `"${String(v).replace(/"/g, '""')}"` : v))
      .join(','),
  );
  return [header, ...lines].join('\n');
}

export function downloadCsv(filename: string, rows: MatchRow[]): void {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
