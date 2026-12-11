import Papa from 'papaparse';
import type { MatchRow, QualityIssue, QualityReport } from './types';

export const REQUIRED_COLUMNS = [
  'date',
  'home_team',
  'away_team',
  'home_score',
  'away_score',
  'tournament',
  'city',
  'country',
  'neutral',
];

export interface ParseResult {
  rows: MatchRow[];
  report: QualityReport;
}

function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes';
}

function parseDate(v: string): string | null {
  const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function rowIssues(
  missingValues: Record<string, number>,
  invalidDates: number,
  abnormalScores: number,
  futureDates: number,
  duplicates: number,
  totalRows: number,
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const missingCols = Object.entries(missingValues).filter(([, n]) => n > 0);
  if (missingCols.length > 0) {
    const total = missingCols.reduce((s, [, n]) => s + n, 0);
    issues.push({
      severity: 'warning',
      category: 'Missing values',
      count: total,
      message: `Missing values in: ${missingCols.map(([c, n]) => `${c} (${n})`).join(', ')}.`,
    });
  }
  if (duplicates > 0) {
    issues.push({
      severity: 'warning',
      category: 'Duplicates',
      count: duplicates,
      message: `${duplicates} fully duplicated row(s) detected.`,
    });
  }
  if (invalidDates > 0) {
    issues.push({
      severity: 'error',
      category: 'Invalid dates',
      count: invalidDates,
      message: `${invalidDates} row(s) have unparseable dates and are excluded.`,
    });
  }
  if (futureDates > 0) {
    issues.push({
      severity: 'info',
      category: 'Future fixtures',
      count: futureDates,
      message: `${futureDates} row(s) are dated in the future (scheduled fixtures) and kept.`,
    });
  }
  if (abnormalScores > 0) {
    issues.push({
      severity: 'info',
      category: 'Unusual scores',
      count: abnormalScores,
      message:
        `${abnormalScores} row(s) with a score above 15 goals or negative values. These are kept ` +
        `— extreme but real historical results (e.g. Arbroath 36-0 Bon Accord, 1885; ` +
        `Australia 31-0 American Samoa, 2001) must not be silently deleted. Negative or ` +
        `non-integer scores are treated as data errors and excluded.`,
    });
  }
  if (issues.length === 0) {
    issues.push({
      severity: 'info',
      category: 'Clean',
      count: 0,
      message: 'No quality issues detected: no missing values, duplicates, or invalid rows.',
    });
  }
  return issues;
}

export function parseMatchesCsv(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
  });

  const headers = parsed.meta.fields ?? [];
  const missingColumns = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  const extraColumns = headers.filter((c) => !REQUIRED_COLUMNS.includes(c));

  const missingValues: Record<string, number> = {};
  for (const c of REQUIRED_COLUMNS) missingValues[c] = 0;
  let invalidDates = 0;
  let abnormalScores = 0;
  let futureDates = 0;
  let duplicates = 0;

  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  const rows: MatchRow[] = [];

  for (const raw of parsed.data) {
    const date = parseDate(raw['date'] ?? '');
    const home = (raw['home_team'] ?? '').trim();
    const away = (raw['away_team'] ?? '').trim();
    const hs = Number(raw['home_score']);
    const as = Number(raw['away_score']);
    const tournament = (raw['tournament'] ?? '').trim();
    const city = (raw['city'] ?? '').trim();
    const country = (raw['country'] ?? '').trim();
    const neutralRaw = raw['neutral'] ?? '';

    const fields: (string | number)[] = [raw['date'], home, away, raw['home_score'], raw['away_score'], tournament, city, country, neutralRaw];
    for (let i = 0; i < REQUIRED_COLUMNS.length; i++) {
      if (fields[i] === undefined || fields[i] === null || String(fields[i]).trim() === '') {
        missingValues[REQUIRED_COLUMNS[i]]++;
      }
    }

    const dupKey = `${date}|${home}|${away}|${raw['home_score']}|${raw['away_score']}|${tournament}`;
    if (seen.has(dupKey)) {
      duplicates++;
    }
    seen.add(dupKey);

    const scoreInvalid = !Number.isInteger(hs) || !Number.isInteger(as) || hs < 0 || as < 0;
    if (scoreInvalid) abnormalScores++;
    else if (hs > 15 || as > 15) abnormalScores++;
    if (date && date > today) futureDates++;

    // Exclusions: unparseable date, missing team names, non-integer/negative scores.
    // High scores are kept and documented in the quality report.
    if (!date || !home || !away || scoreInvalid) continue;

    rows.push({
      date,
      home_team: home,
      away_team: away,
      home_score: hs,
      away_score: as,
      tournament: tournament || 'Unknown',
      city: city || 'Unknown',
      country: country || 'Unknown',
      neutral: toBool(neutralRaw),
    });
  }

  const totalRows = parsed.data.length;
  const report: QualityReport = {
    columnsValid: missingColumns.length === 0,
    missingColumns,
    extraColumns,
    totalRows,
    validRows: rows.length,
    missingValues,
    duplicates,
    invalidDates,
    abnormalScores,
    futureDates,
    issues: rowIssues(missingValues, invalidDates, abnormalScores, futureDates, duplicates, totalRows),
  };

  return { rows, report };
}
