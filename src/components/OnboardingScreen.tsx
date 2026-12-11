import { Upload, Database, BrainCircuit, CheckCircle2 } from 'lucide-react';

export default function OnboardingScreen() {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="card max-w-2xl w-full p-8 sm:p-10 animate-fade-up">
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-pitch-500/15 text-pitch-400">
            <Database size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Dataset not found</h2>
            <p className="text-sm text-slate-400">
              FootPredict AI analyses real data — nothing here is simulated.
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-300">
          The app loads <span className="font-mono text-pitch-300">results.csv</span> from the{' '}
          <span className="font-semibold text-white">
            “International football results from 1872 to 2026” dataset by Mart Jürisoo
          </span>{' '}
          (Kaggle). It expects the file at <span className="font-mono text-xs text-slate-400">public/data/results.csv</span>{' '}
          with the columns{' '}
          <span className="font-mono text-xs text-slate-400">
            date, home_team, away_team, home_score, away_score, tournament, city, country, neutral
          </span>.
        </p>

        <ol className="mt-6 space-y-3 text-sm">
          {[
            'Download the dataset from Kaggle (martj42/international-football-results-from-1872-to-2017).',
            'Unzip the archive and locate results.csv.',
            'Place it in the public/data folder of the project.',
            'Refresh this page — every statistic is then computed from the real dataset.',
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-3 text-slate-300">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-pitch-400" />
              {step}
            </li>
          ))}
        </ol>

        <p className="mt-6 flex items-start gap-2 text-xs text-slate-500">
          <BrainCircuit size={14} className="mt-0.5 shrink-0" />
          Model training and predictions only become available once the dataset loads —
          the app never shows fabricated statistics or invented model metrics.
        </p>
      </div>
    </div>
  );
}
