import type { MatchRow } from './types';
import { outcomeOf } from './stats';

export const FEATURE_NAMES = [
  'home_last5_wins',
  'home_last5_draws',
  'home_last5_losses',
  'away_last5_wins',
  'away_last5_draws',
  'away_last5_losses',
  'home_avg_scored',
  'home_avg_conceded',
  'away_avg_scored',
  'away_avg_conceded',
  'home_win_rate',
  'away_win_rate',
  'neutral',
  'tournament_category',
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

export interface FeatureRow {
  features: number[];
  label: 'H' | 'D' | 'A';
  date: string;
  home: string;
  away: string;
}

export interface TeamHistoryEntry {
  date: string;
  gf: number;
  ga: number;
  outcome: 'W' | 'D' | 'L';
}

const CATEGORY_KEYWORDS: [RegExp, number][] = [
  [/fifa world cup( qualification)?$|world cup/i, 1],
  [/qualification/i, 2],
  [/euro|copa america|africa cup|asian cup|gold cup|nation(s)? league/i, 3],
  [/friendly/i, 4],
];

export function tournamentCategory(t: string): number {
  for (const [re, cat] of CATEGORY_KEYWORDS) {
    if (re.test(t)) return cat;
  }
  return 0;
}

export const CATEGORY_NAMES: Record<number, string> = {
  0: 'Other / minor tournament',
  1: 'World Cup finals',
  2: 'Qualification',
  3: 'Continental competition',
  4: 'Friendly',
};

/**
 * Builds one feature row per match using ONLY matches strictly before its date,
 * for each team, regardless of venue. Rows are processed chronologically and each
 * team's running history is updated only after the row's features are computed
 * (equivalent to shifting statistics by one). No match score enters its own features.
 */
export function buildFeatureDataset(rows: MatchRow[]): FeatureRow[] {
  const chrono = [...rows].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return 0;
  });

  const history = new Map<string, TeamHistoryEntry[]>();
  const getHist = (t: string): TeamHistoryEntry[] => {
    let h = history.get(t);
    if (!h) {
      h = [];
      history.set(t, h);
    }
    return h;
  };

  const out: FeatureRow[] = [];

  for (const r of chrono) {
    const label = outcomeOf(r);
    const row: number[] = [];

    const sides: [string, number, number][] = [
      [r.home_team, r.home_score, r.away_score],
      [r.away_team, r.away_score, r.home_score],
    ];

    for (const [team, gf, ga] of sides) {
      const hist = getHist(team);
      const last5 = hist.slice(-5);
      let w = 0;
      let d = 0;
      let l = 0;
      let scored = 0;
      let conceded = 0;
      for (const e of last5) {
        if (e.outcome === 'W') w++;
        else if (e.outcome === 'D') d++;
        else l++;
        scored += e.gf;
        conceded += e.ga;
      }
      const total = hist.length;
      const wins = hist.reduce((s, e) => s + (e.outcome === 'W' ? 1 : 0), 0);
      const n5 = last5.length || 1;

      if (team === r.home_team) {
        row[0] = w;
        row[1] = d;
        row[2] = l;
        row[6] = scored / n5;
        row[7] = conceded / n5;
        row[10] = total ? (wins / total) * 100 : 0;
      } else {
        row[3] = w;
        row[4] = d;
        row[5] = l;
        row[8] = scored / n5;
        row[9] = conceded / n5;
        row[11] = total ? (wins / total) * 100 : 0;
      }
    }

    row[12] = r.neutral ? 1 : 0;
    row[13] = tournamentCategory(r.tournament);

    out.push({
      features: row,
      label,
      date: r.date,
      home: r.home_team,
      away: r.away_team,
    });

    // History update happens AFTER feature computation: the match itself can
    // never leak into its own feature vector.
    const homeHist = getHist(r.home_team);
    homeHist.push({
      date: r.date,
      gf: r.home_score,
      ga: r.away_score,
      outcome: label === 'H' ? 'W' : label === 'D' ? 'D' : 'L',
    });
    const awayHist = getHist(r.away_team);
    awayHist.push({
      date: r.date,
      gf: r.away_score,
      ga: r.home_score,
      outcome: label === 'H' ? 'L' : label === 'D' ? 'D' : 'W',
    });
  }

  return out;
}

export function emptyFormFeatures(): number[] {
  // Cold start: no history => no wins, 0 averages, 0 win rate.
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}
