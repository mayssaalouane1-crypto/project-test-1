import { useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { Play, BrainCircuit, Loader2, Info } from 'lucide-react';
import type { MatchRow, Outcome, EvaluationMetrics } from '@/lib/types';
import { buildFeatureDataset } from '@/lib/features';
import {
  ALGORITHMS, trainAndEvaluate, timeSeriesCV,
  type AlgorithmKey,
} from '@/lib/ml';
import { ChartCard, EmptyState, Badge } from '@/components/ui';
import { tooltipStyle } from './OverviewPage';

interface LabResult {
  algoKey: AlgorithmKey;
  algoLabel: string;
  metrics: EvaluationMetrics;
  cvAvgAccuracy: number;
}

const MODEL_COLORS: Record<string, string> = {
  'Logistic Regression': '#38bdf8',
  'Decision Tree': '#fbbf24',
  'Random Forest': '#3ddc84',
  'Gradient Boosting': '#f87171',
};

function ConfusionMatrix({ cm }: { cm: number[][] }) {
  const classes = ['H', 'D', 'A'];
  const max = Math.max(...cm.flat(), 1);
  return (
    <table className="w-full max-w-sm text-sm">
      <thead>
        <tr>
          <th className="p-2" />
          {classes.map((c) => (
            <th key={c} className="p-2 text-xs text-slate-400 font-medium">
              Predicted {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cm.map((row, i) => (
          <tr key={i}>
            <td className="p-2 text-xs text-slate-400 font-medium text-right pr-3">Actual {classes[i]}</td>
            {row.map((v, j) => (
              <td key={j} className="p-1">
                <div
                  className="rounded-md flex items-center justify-center h-12 font-semibold tabular-nums"
                  style={{
                    background: i === j
                      ? `rgba(61, 220, 132, ${0.15 + 0.5 * (v / max)})`
                      : `rgba(248, 113, 113, ${0.08 + 0.4 * (v / max)})`,
                    color: v / max > 0.5 ? '#fff' : '#cbd5e1',
                  }}
                >
                  {v.toLocaleString()}
                </div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function MlLabPage({ matches }: { matches: MatchRow[] }) {
  const [algo, setAlgo] = useState<AlgorithmKey>('random_forest');
  const [hp, setHp] = useState<Record<AlgorithmKey, Record<string, number>>>(() =>
    Object.fromEntries(ALGORITHMS.map((a) => [a.key, Object.fromEntries(a.hyperparams.map((h) => [h.key, h.def]))])) as Record<AlgorithmKey, Record<string, number>>,
  );
  const [testFraction, setTestFraction] = useState(0.2);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<LabResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const featureData = useMemo(() => {
    // Build once per dataset; chronological by construction.
    return buildFeatureDataset(matches);
  }, [matches]);

  const algoInfo = ALGORITHMS.find((a) => a.key === algo)!;

  const train = async () => {
    setRunning(true);
    setError(null);
    // Yield to let the loading state paint before the heavy synchronous fit.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const params = hp[algo];
      const { metrics } = trainAndEvaluate(featureData, algo, params, testFraction);
      const cv = timeSeriesCV(featureData, algo, params, 3);
      const cvAvgAccuracy = cv.reduce((s, f) => s + f.accuracy, 0) / cv.length;
      setResults((prev) => [
        { algoKey: algo, algoLabel: algoInfo.label, metrics, cvAvgAccuracy },
        ...prev.filter((r) => r.algoKey !== algo),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Training failed.');
    } finally {
      setRunning(false);
    }
  };

  const compareData = results.map((r) => ({
    model: r.algoLabel,
    Accuracy: r.metrics.accuracy,
    Precision: r.metrics.precision,
    Recall: r.metrics.recall,
    F1: r.metrics.f1,
  }));

  const hardest = results.length > 0
    ? (Object.entries(results[0].metrics.classReport) as [string, { f1Score: number }][])
        .sort((a, b) => a[1].f1Score - b[1].f1Score)[0]
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2 rounded-lg bg-sky-500/10 border border-sky-500/25 px-4 py-3">
        <Info size={16} className="mt-0.5 shrink-0 text-sky-300" />
        <p className="text-xs leading-relaxed text-slate-300">
          Methodology: features are engineered chronologically — every match's features use only strictly earlier
          matches (form, goals, win rates from the last 5 games and full history), never the match's own score.
          Train/test splitting is chronological: models train on older matches and are evaluated on the most recent{' '}
          {(testFraction * 100).toFixed(0)}%. No random shuffling, no data leakage.
        </p>
      </div>

      {/* Model selection + hyperparameters */}
      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <BrainCircuit size={18} className="text-pitch-400" />
          <h3 className="text-sm font-semibold text-white">Model configuration</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 space-y-2">
            {ALGORITHMS.map((a) => (
              <button
                key={a.key}
                onClick={() => setAlgo(a.key)}
                className={`w-full text-left rounded-lg border px-4 py-3 transition-colors ${
                  algo === a.key
                    ? 'border-pitch-500/50 bg-pitch-500/10'
                    : 'border-navy-700 bg-navy-850 hover:border-navy-600'
                }`}
              >
                <div className={`text-sm font-semibold ${algo === a.key ? 'text-pitch-300' : 'text-white'}`}>
                  {a.label}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 leading-relaxed">{a.description}</div>
              </button>
            ))}
          </div>
          <div className="lg:col-span-3">
            <div className="rounded-lg border border-navy-700 bg-navy-850 p-4">
              <div className="stat-label mb-3">Hyperparameters — {algoInfo.label}</div>
              <div className="space-y-3">
                {algoInfo.hyperparams.map((h) => (
                  <div key={h.key} className="grid grid-cols-3 items-center gap-3">
                    <label className="text-xs text-slate-400">{h.label}</label>
                    <input
                      type="range"
                      min={h.min}
                      max={h.max}
                      step={h.step}
                      value={hp[algo][h.key]}
                      onChange={(e) =>
                        setHp((prev) => ({
                          ...prev,
                          [algo]: { ...prev[algo], [h.key]: Number(e.target.value) },
                        }))
                      }
                      className="col-span-1 accent-pitch-400"
                    />
                    <span className="text-right font-mono text-sm text-pitch-300 tabular-nums">{hp[algo][h.key]}</span>
                  </div>
                ))}
                <div className="grid grid-cols-3 items-center gap-3">
                  <label className="text-xs text-slate-400">Test fraction (most recent)</label>
                  <input
                    type="range" min={0.1} max={0.4} step={0.05}
                    value={testFraction}
                    onChange={(e) => setTestFraction(Number(e.target.value))}
                    className="col-span-1 accent-pitch-400"
                  />
                  <span className="text-right font-mono text-sm text-pitch-300 tabular-nums">
                    {(testFraction * 100).toFixed(0)}%
                  </span>
                </div>
              </div>
              <button onClick={train} disabled={running || featureData.length < 100} className="btn-primary w-full mt-4">
                {running ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                {running ? 'Training...' : 'Train model'}
              </button>
              {featureData.length < 100 && (
                <p className="mt-2 text-xs text-amber-300">
                  At least 100 matches are needed to train a model — load a larger dataset.
                </p>
              )}
              {error && (
                <p className="mt-2 text-xs text-red-300">{error}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {running && (
        <div className="card p-8 text-center text-sm text-slate-400">
          <span className="inline-block h-6 w-6 mb-3 animate-spin-slow rounded-full border-2 border-navy-600 border-t-pitch-400" />
          <p>Building features and training {algoInfo.label} on {featureData.length.toLocaleString()} matches...</p>
        </div>
      )}

      {/* Latest result */}
      {results.length > 0 && !running && (
        <LatestResult result={results[0]} hardest={hardest} />
      )}

      {/* Comparison */}
      {results.length > 1 && (
        <ChartCard title="Model comparison" subtitle="Evaluation metrics on the chronological test set" height={300}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={compareData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="model" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={[0, 1]} tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
              <Legend formatter={(v: string) => <span style={{ color: '#94a3b8', fontSize: 12 }}>{v}</span>} />
              <Bar dataKey="Accuracy" fill="#3ddc84" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Precision" fill="#38bdf8" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Recall" fill="#fbbf24" radius={[3, 3, 0, 0]} />
              <Bar dataKey="F1" fill="#f87171" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {/* Comparison table */}
      {results.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy-700 text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3 text-right">Accuracy</th>
                <th className="px-4 py-3 text-right">Macro P</th>
                <th className="px-4 py-3 text-right">Macro R</th>
                <th className="px-4 py-3 text-right">Macro F1</th>
                <th className="px-4 py-3 text-right">Log loss</th>
                <th className="px-4 py-3 text-right" title="Expanding-window (TimeSeriesSplit) cross-validation">CV acc</th>
                <th className="px-4 py-3 text-right">Train</th>
                <th className="px-4 py-3 text-right">Test</th>
                <th className="px-4 py-3 text-right">Test period</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.algoKey} className="border-b border-navy-800/60 hover:bg-navy-800/50">
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-2 font-medium text-white">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: MODEL_COLORS[r.algoLabel] }} />
                      {r.algoLabel}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-pitch-300 font-semibold">{(r.metrics.accuracy * 100).toFixed(2)}%</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.metrics.precision.toFixed(3)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.metrics.recall.toFixed(3)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.metrics.f1.toFixed(3)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.metrics.logLoss.toFixed(3)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{(r.cvAvgAccuracy * 100).toFixed(1)}%</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-400">{r.metrics.trainSize.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-400">{r.metrics.testSize.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-400 text-xs">{r.metrics.testStart} → {r.metrics.testEnd}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {results.length === 0 && !running && (
        <EmptyState
          message="No models trained yet"
          hint="Pick an algorithm, adjust its hyperparameters and press Train. Results here come only from real training runs on the loaded dataset."
        />
      )}
    </div>
  );
}

function LatestResult({ result, hardest }: { result: LabResult; hardest: [string, { f1Score: number }] | null }) {
  const { metrics } = result;
  return (
    <div className="space-y-4 animate-fade-up">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          ['Accuracy', `${(metrics.accuracy * 100).toFixed(2)}%`],
          ['Macro precision', metrics.precision.toFixed(3)],
          ['Macro recall', metrics.recall.toFixed(3)],
          ['Macro F1', metrics.f1.toFixed(3)],
          ['Log loss', metrics.logLoss.toFixed(3)],
        ].map(([label, value]) => (
          <div key={label} className="card p-4">
            <div className="stat-label">{label}</div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">
            Confusion matrix — {result.algoLabel}
          </h3>
          <ConfusionMatrix cm={metrics.confusionMatrix} />
          <p className="mt-3 text-xs text-slate-500">
            Rows are true outcomes, columns are predictions. Class H = home win, D = draw, A = away win.
          </p>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Classification report</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-navy-700 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-2 text-left">Class</th>
                <th className="py-2 text-right">Precision</th>
                <th className="py-2 text-right">Recall</th>
                <th className="py-2 text-right">F1</th>
                <th className="py-2 text-right">Support</th>
              </tr>
            </thead>
            <tbody>
              {(['H', 'D', 'A'] as Outcome[]).map((c) => (
                <tr key={c} className="border-b border-navy-800/60">
                  <td className="py-2 text-white font-medium">
                    {c === 'H' ? 'Home win' : c === 'D' ? 'Draw' : 'Away win'}
                    <Badge>{c}</Badge>
                  </td>
                  <td className="py-2 text-right tabular-nums">{metrics.classReport[c].precision.toFixed(3)}</td>
                  <td className="py-2 text-right tabular-nums">{metrics.classReport[c].recall.toFixed(3)}</td>
                  <td className="py-2 text-right tabular-nums">{metrics.classReport[c].f1Score.toFixed(3)}</td>
                  <td className="py-2 text-right tabular-nums text-slate-400">{metrics.classReport[c].support.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {hardest && (
            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Hardest class: <span className="text-amber-300 font-semibold">{hardest[0] === 'D' ? 'Draw' : hardest[0] === 'H' ? 'Home win' : 'Away win'}</span>{' '}
              (F1 {hardest[1].f1Score.toFixed(3)}). Draws are intrinsically hard to predict — their causes
              (tactical stalemates, late equalisers) leave little trace in pre-match form statistics, and they are
              the least frequent class, so models default to picking a winner instead.
            </p>
          )}
        </div>
      </div>

      <ChartCard title="Feature importance" subtitle={`Normalised importance from ${result.algoLabel}`} height={280}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={metrics.featureImportance} layout="vertical" margin={{ top: 0, right: 20, left: 90, bottom: 0 }}>
            <CartesianGrid stroke="#1c2b47" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} />
            <YAxis type="category" dataKey="feature" width={130} tick={{ fill: '#94a3b8', fontSize: 11 }} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#131f36' }} />
            <Bar dataKey="importance" fill="#3ddc84" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
