import { createContext, useContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DatasetInfo, MatchRow } from './types';
import { parseMatchesCsv } from './csv';
import { uniqueTeams, uniqueTournaments } from './stats';

interface DataContextValue {
  dataset: DatasetInfo | null;
  matches: MatchRow[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export const DataContext = createContext<DataContextValue | null>(null);

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataContext');
  return ctx;
}

export function useDataProvider(): DataContextValue {
  const [dataset, setDataset] = useState<DatasetInfo | null>(null);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/results.csv`);
      if (!res.ok) throw new Error(`Could not load results.csv (HTTP ${res.status}).`);
      const text = await res.text();
      const { rows, report } = parseMatchesCsv(text);
      if (rows.length === 0) throw new Error('results.csv contains no valid match rows.');
      const first = rows.reduce((a, b) => (a.date < b.date ? a : b));
      const last = rows.reduce((a, b) => (a.date > b.date ? a : b));
      setMatches(rows);
      setDataset({
        id: 'results',
        filename: 'results.csv (International Football Results, Mart Jürisoo — Kaggle)',
        rowCount: rows.length,
        createdAt: new Date().toISOString(),
        quality: report,
        meta: {
          firstDate: first.date,
          lastDate: last.date,
          teams: uniqueTeams(rows).length,
          tournaments: uniqueTournaments(rows).length,
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the dataset.');
      setMatches([]);
      setDataset(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return useMemo(
    () => ({ dataset, matches, loading, error, reload: load }),
    [dataset, matches, loading, error, load],
  );
}

export function DataProvider({ children }: { children: ReactNode }) {
  const value = useDataProvider();
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
