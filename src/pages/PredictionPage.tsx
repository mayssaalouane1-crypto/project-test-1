import { useMemo, useState } from 'react';
import { Target, Loader2, AlertTriangle, History } from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList,
} from 'recharts';
import type { MatchRow, Outcome, FormSummary } from '@/lib/types';
import { buildFeatureDataset } from '@/lib/features';
import { teamForm, uniqueTeams, uniqueTournaments } from '@/lib/stats';
import { ALGORITHMS, trainModel, buildPredictionFeatures, CLASS_ORDER } from '@/lib/ml';
import { StatCard, EmptyState } from '@/components/ui';
import { tooltipStyle } from './OverviewPage';

interface PredResult {
  probs: { H: number; D: number; A: number };
  predicted: Outcome;
  model: string;
  homeForm: FormSummary;
  awayForm: FormSummary;
  h2h: { matches: number; homeWins: number; draws: number; awayWins: number };
  featureCount: number;
}

function FormPanel({ title, form }: { title: string; form: FormSummary }) {
  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-white mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg bg-navy-850 border border-navy-700/50 px-3 py-2">
          <div className="stat-label">Last 5 (W-D-L)</div>
          <div className="mt-0.5 font-semibold text-white tabular-nums">
            {form.last5W}-{form.last5D}-{form.last5L}
          </div>
        </div>
        <div className="rounded-lg bg-navy-850 border border-navy-700/50 px-3 py-2">
          <div className="stat-label">Win rate (all-time)</div>
          <div className="mt-0.5 font-semibold text-white tabular-nums">{form.winRate.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg bg-navy-850 border border-navy-700/50 px-3 py-2">
          <div className="stat-label">Avg goals scored</div>
          <div className="mt-0.5 font-semibold text-white tabular-nums">{form.avgScored.toFixed(2)}</div>
        </div>
        <div className="rounded-lg bg-navy-850 border border-navy-700/50 px-3 py-2">
          <div className="stat-label">Avg goals conceded</div>
          <div className="mt-0.5 font-semibold text-white tabular-nums">{form.avgConceded.toFixed(2)}</div>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Based on {form.matchesUsed} recent and {form.total?.toLocaleString() ?? '0'} total prior matches
        (strictly before the selected date).
      </p>
    </div>
  );
}

export default function PredictionPage({ matches }: { matches: MatchRow[] }) {
  const teams = useMemo(() => uniqueTeams(matches), [matches]);
  const tournaments = useMemo(() => uniqueTournaments(matches), [matches]);

  const [home, setHome] = useState('');
  const [away, setAway] = useState('');
  const [tournament, setTournament] = useState('Friendly');
  const [date, setDate] = useState('');
  const [neutral, setNeutral] = useState(false);
  const [model, setModel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PredResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const predict = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (!home || !away || !date) throw new Error('Select both teams and a match date.');
      if (home === away) throw new Error('Home and away teams must differ.');
      if (date > today) throw new Error('The match date must be within the dataset period for the form statistics to exist.');

      // Train on ALL matches strictly before the prediction date — no leakage.
      const trainingRows = matches.filter((r) => r.date < date);
      if (trainingRows.length < 200) {
        throw new Error(
          `Only ${trainingRows.length} matches exist before ${date}. At least 200 are needed for a meaningful model — choose a later date.`,
        );
      }

      // Build features for the training window chronologically.
      const algo = ALGORITHMS[model];
      const featureRows = buildFeatureDataset(trainingRows);
      const hp = Object.fromEntries(algo.hyperparams.map((h) => [h.key, h.def]));
      const fit = trainModel(featureRows, algo.key, hp);
      const xv = buildPredictionFeatures(matches, home, away, tournament, date, neutral);
      const probsArr = fit.predictProba(xv);
      const probs = { H: probsArr[0], D: probsArr[1], A: probsArr[2] };
      let predicted: Outcome = 'H';
      for (const k of CLASS_ORDER) if (probs[k] > probs[predicted]) predicted = k;

      const hf = teamForm(matches, home, date);
      const af = teamForm(matches, away, date);
      let h2h = { matches: 0, homeWins: 0, draws: 0, awayWins: 0 };
      for (const r of trainingRows) {
        if (
          (r.home_team === home && r.away_team === away) ||
          (r.home_team === away && r.away_team === home)
        ) {
          h2h.matches++;
          const homeIsHome = r.home_team === home;
          const hg = homeIsHome ? r.home_score : r.away_score;
          const ag = homeIsHome ? r.away_score : r.home_score;
          if (hg > ag) h2h.homeWins++;
          else if (hg === ag) h2h.draws++;
          else h2h.awayWins++;
        }
      }

      setResult({
        probs,
        predicted,
        model: algo.label,
        homeForm: {
          team: home,
          last5W: hf.w, last5D: hf.d, last5L: hf.l,
          avgScored: hf.avgScored, avgConceded: hf.avgConceded,
          winRate: hf.winRate, matchesUsed: hf.matchesUsed, total: hf.total,
        } as FormSummary,
        awayForm: {
          team: away,
          last5W: af.w, last5D: af.d, last5L: af.l,
          avgScored: af.avgScored, avgConceded: af.avgConceded,
          winRate: af.winRate, matchesUsed: af.matchesUsed, total: af.total,
        } as FormSummary,
        h2h,
        featureCount: featureRows.length,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prediction failed.');
    } finally {
      setBusy(false);
    }
  };

  const chartData = result
    ? [
        { name: 'Home win', value: result.probs.H, fill: '#3ddc84' },
        { name: 'Draw', value: result.probs.D, fill: '#fbbf24' },
        { name: 'Away win', value: result.probs.A, fill: '#38bdf8' },
      ]
    : [];

  const canPredict = home && away && date && home !== away;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/25 px-4 py-3">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" />
        <p className="text-xs leading-relaxed text-slate-300">
          Predictions are statistical estimates, not guaranteed results. The model trains only on matches played
          strictly before the selected date and never sees the match's own score. Football is inherently
          low-signal: even well-calibrated models rarely exceed ~55-60% accuracy.
        </p>
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Target size={18} className="text-pitch-400" />
          <h3 className="text-sm font-semibold text-white">Match setup</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="stat-label mb-1 block">Home team</label>
            <select className="input-base w-full" value={home} onChange={(e) => setHome(e.target.value)}>
              <option value="">Select...</option>
              {teams.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="stat-label mb-1 block">Away team</label>
            <select className="input-base w-full" value={away} onChange={(e) => setAway(e.target.value)}>
              <option value="">Select...</option>
              {teams.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="stat-label mb-1 block">Tournament</label>
            <select className="input-base w-full" value={tournament} onChange={(e) => setTournament(e.target.value)}>
              {tournaments.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="stat-label mb-1 block">Match date</label>
            <input type="date" className="input-base w-full" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="stat-label mb-1 block">Neutral venue</label>
            <button
              onClick={() => setNeutral((v) => !v)}
              className={`w-full rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                neutral ? 'border-pitch-500/50 bg-pitch-500/15 text-pitch-300' : 'border-navy-700 bg-navy-850 text-slate-400'
              }`}
            >
              {neutral ? 'Neutral' : 'Standard home'}
            </button>
          </div>
          <div>
            <label className="stat-label mb-1 block">Algorithm</label>
            <select className="input-base w-full" value={model} onChange={(e) => setModel(Number(e.target.value))}>
              {ALGORITHMS.map((a, i) => (
                <option key={a.key} value={i}>{a.label}</option>
              ))}
            </select>
          </div>
        </div>
        <button onClick={predict} disabled={!canPredict || busy} className="btn-primary mt-4">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Target size={16} />}
          {busy ? 'Training and predicting...' : 'Predict outcome'}
        </button>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </div>

      {busy && (
        <div className="card p-8 text-center text-sm text-slate-400">
          <span className="inline-block h-6 w-6 mb-3 animate-spin-slow rounded-full border-2 border-navy-600 border-t-pitch-400" />
          <p>Training {ALGORITHMS[model].label} on all matches before {date} and generating probabilities...</p>
        </div>
      )}

      {result && !busy && (
        <div className="space-y-6 animate-fade-up">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5">
              <h3 className="text-sm font-semibold text-white mb-1">
                {home} vs {away}
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                {tournament} · {date} · {neutral ? 'Neutral venue' : 'Standard venue'} · {result.model} trained on{' '}
                {result.featureCount.toLocaleString()} prior matches
              </p>
              <div
                className="rounded-lg border px-4 py-3 mb-4 text-center"
                style={{
                  borderColor: result.predicted === 'H' ? 'rgba(61,220,132,.4)' : result.predicted === 'D' ? 'rgba(251,191,36,.4)' : 'rgba(56,189,248,.4)',
                  background: result.predicted === 'H' ? 'rgba(61,220,132,.08)' : result.predicted === 'D' ? 'rgba(251,191,36,.08)' : 'rgba(56,189,248,.08)',
                }}
              >
                <div className="stat-label">Predicted outcome</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {result.predicted === 'H' ? `${home} win` : result.predicted === 'D' ? 'Draw' : `${away} win`}
                </div>
                <div className="text-sm text-slate-400 mt-0.5">
                  {(result.probs[result.predicted] * 100).toFixed(1)}% confidence
                </div>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 50, left: 10, bottom: 0 }}>
                  <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" domain={[0, 1]} hide />
                  <YAxis type="category" dataKey="name" width={80} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${(Number(v) * 100).toFixed(1)}%`} cursor={{ fill: '#131f36' }} />
                  <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                    {chartData.map((c, i) => (
                      <Cell key={i} fill={c.fill} />
                    ))}
                    <LabelList dataKey="value" position="right" formatter={(v) => `${(Number(v) * 100).toFixed(1)}%`} style={{ fill: '#e2e8f0', fontSize: 12, fontWeight: 600 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-4">
              <FormPanel title={`${home} — recent performance`} form={result.homeForm} />
              <FormPanel title={`${away} — recent performance`} form={result.awayForm} />
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <History size={16} className="text-pitch-400" />
              <h3 className="text-sm font-semibold text-white">Historical statistics before {date}</h3>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Head-to-head matches" value={result.h2h.matches.toLocaleString()} />
              <StatCard label={`${home} wins`} value={result.h2h.homeWins.toLocaleString()} />
              <StatCard label="Draws" value={result.h2h.draws.toLocaleString()} />
              <StatCard label={`${away} wins`} value={result.h2h.awayWins.toLocaleString()} />
            </div>
            <p className="mt-3 text-xs text-slate-500">
              All statistics above use only matches played strictly before {date}. If either team has fewer than
              five prior matches, recent-form figures cover fewer games (averages over the available matches).
            </p>
          </div>
        </div>
      )}

      {!result && !busy && !error && (
        <EmptyState
          message="No prediction yet"
          hint="Choose both teams, a tournament and a date within the dataset period, then run the prediction. The model trains on the historical matches before that date."
        />
      )}
    </div>
  );
}
