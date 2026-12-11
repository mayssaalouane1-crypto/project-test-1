export interface MatchRow {
  date: string; // ISO yyyy-mm-dd
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  tournament: string;
  city: string;
  country: string;
  neutral: boolean;
}

export type Outcome = 'H' | 'D' | 'A';

export interface QualityIssue {
  severity: 'error' | 'warning' | 'info';
  category: string;
  count: number;
  message: string;
}

export interface QualityReport {
  columnsValid: boolean;
  missingColumns: string[];
  extraColumns: string[];
  totalRows: number;
  validRows: number;
  missingValues: Record<string, number>;
  duplicates: number;
  invalidDates: number;
  abnormalScores: number;
  futureDates: number;
  issues: QualityIssue[];
}

export interface DatasetMeta {
  firstDate: string;
  lastDate: string;
  teams: number;
  tournaments: number;
}

export interface DatasetInfo {
  id: string;
  filename: string;
  rowCount: number;
  createdAt: string;
  quality: QualityReport;
  meta: DatasetMeta;
}

export interface TeamStats {
  team: string;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsPerMatch: number;
  homeMatches: number;
  homeWins: number;
  awayMatches: number;
  awayWins: number;
}

export interface GlobalStats {
  totalMatches: number;
  totalTeams: number;
  totalTournaments: number;
  totalGoals: number;
  avgGoalsPerMatch: number;
  homeWinPct: number;
  drawPct: number;
  awayWinPct: number;
  homeWinRateExNeutral: number;
  homeWinRateNeutral: number;
}

export interface YearlyStats {
  year: number;
  matches: number;
  goals: number;
  avgGoals: number;
}

export interface OutcomeDist {
  outcome: string;
  count: number;
  pct: number;
}

export interface TeamRank {
  team: string;
  value: number;
}

export interface TournamentStats {
  tournament: string;
  matches: number;
  avgGoals: number;
  homeWinPct: number;
}

export interface ModelHyperparams {
  [key: string]: number;
}

export interface ClassReport {
  precision: number;
  recall: number;
  f1Score: number;
  support: number;
}

export interface EvaluationMetrics {
  accuracy: number;
  precision: number; // macro
  recall: number; // macro
  f1: number; // macro
  confusionMatrix: number[][]; // [[H,D,A],[H,D,A],[H,D,A]] rows = true, cols = pred
  classReport: Record<'H' | 'D' | 'A', ClassReport>;
  featureImportance: { feature: string; importance: number }[];
  trainSize: number;
  testSize: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  classes: Outcome[];
  logLoss: number;
}

export interface TrainedModelInfo {
  id: string;
  name: string;
  hyperparams: ModelHyperparams;
  metrics: EvaluationMetrics;
  trainSize: number;
  testSize: number;
  trainCutoff: string;
  createdAt: string;
}

export interface PredictionResult {
  probabilities: { H: number; D: number; A: number };
  predicted: Outcome;
  model: string;
  features: Record<string, number>;
  form: {
    home: FormSummary;
    away: FormSummary;
  };
}

export interface FormSummary {
  team: string;
  last5W: number;
  last5D: number;
  last5L: number;
  avgScored: number;
  avgConceded: number;
  winRate: number;
  matchesUsed: number;
  total?: number;
}

export interface PredictionHistoryItem {
  id: string;
  home: string;
  away: string;
  tournament: string;
  neutral: boolean;
  date: string;
  modelName: string;
  probs: { H: number; D: number; A: number };
  predicted: Outcome;
  createdAt: string;
}
