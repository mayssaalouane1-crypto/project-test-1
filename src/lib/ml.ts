import type { EvaluationMetrics, MatchRow, Outcome } from './types';
import { FEATURE_NAMES, tournamentCategory } from './features';

export type AlgorithmKey =
  | 'logistic_regression'
  | 'decision_tree'
  | 'random_forest'
  | 'gradient_boosting';

export interface HyperparamDef {
  key: string;
  label: string;
  def: number;
  min: number;
  max: number;
  step: number;
}

export interface AlgorithmInfo {
  key: AlgorithmKey;
  label: string;
  description: string;
  hyperparams: HyperparamDef[];
}

export const ALGORITHMS: AlgorithmInfo[] = [
  {
    key: 'logistic_regression',
    label: 'Logistic Regression',
    description:
      'Multinomial (softmax) linear model trained with full-batch gradient descent and L2 regularisation, on standardised features. Fast, well-calibrated probabilities, strong baseline.',
    hyperparams: [
      { key: 'learningRate', label: 'Learning rate', def: 0.5, min: 0.01, max: 2, step: 0.01 },
      { key: 'epochs', label: 'Epochs', def: 150, min: 50, max: 500, step: 10 },
      { key: 'l2', label: 'L2 regularisation', def: 0.001, min: 0, max: 0.1, step: 0.001 },
    ],
  },
  {
    key: 'decision_tree',
    label: 'Decision Tree',
    description:
      'CART classification tree using Gini impurity on quantile-binned features. Fully interpretable but prone to overfitting at large depths.',
    hyperparams: [
      { key: 'maxDepth', label: 'Max depth', def: 6, min: 2, max: 16, step: 1 },
      { key: 'minSamplesLeaf', label: 'Min samples per leaf', def: 40, min: 5, max: 500, step: 5 },
    ],
  },
  {
    key: 'random_forest',
    label: 'Random Forest',
    description:
      'Bagged ensemble of CART trees with bootstrap resampling and a random feature subset at every split. Reduces variance, robust to noise.',
    hyperparams: [
      { key: 'nEstimators', label: 'Number of trees', def: 60, min: 10, max: 150, step: 10 },
      { key: 'maxDepth', label: 'Max depth', def: 8, min: 2, max: 16, step: 1 },
      { key: 'minSamplesLeaf', label: 'Min samples per leaf', def: 30, min: 5, max: 300, step: 5 },
    ],
  },
  {
    key: 'gradient_boosting',
    label: 'Gradient Boosting',
    description:
      'Sequential ensemble of shallow regression trees fitted to multinomial log-loss gradients (softmax boosting). Usually the strongest single model.',
    hyperparams: [
      { key: 'nEstimators', label: 'Number of boosting rounds', def: 100, min: 20, max: 250, step: 10 },
      { key: 'learningRate', label: 'Learning rate (shrinkage)', def: 0.1, min: 0.01, max: 0.5, step: 0.01 },
      { key: 'maxDepth', label: 'Max tree depth', def: 3, min: 2, max: 6, step: 1 },
    ],
  },
];

export const CLASS_ORDER: Outcome[] = ['H', 'D', 'A'];
const MAX_BINS = 32;

export interface FitModel {
  predictProba(x: number[]): number[];
  featureImportance(): number[];
}

export interface TrainResult {
  metrics: EvaluationMetrics;
  model: FitModel;
}

/* ------------------------------------------------------------------ */
/* Shared data preparation                                             */
/* ------------------------------------------------------------------ */

function toColumnMajor(X: number[][]): Float64Array[] {
  const n = X.length;
  const d = X[0].length;
  const cols: Float64Array[] = [];
  for (let j = 0; j < d; j++) {
    const c = new Float64Array(n);
    for (let i = 0; i < n; i++) c[i] = X[i][j];
    cols.push(c);
  }
  return cols;
}

function makeThresholds(cols: Float64Array[]): number[][] {
  return cols.map((c) => {
    const uniq = [...new Set(c)].sort((a, b) => a - b);
    if (uniq.length <= MAX_BINS) {
      const t: number[] = [];
      for (let i = 1; i < uniq.length; i++) t.push((uniq[i - 1] + uniq[i]) / 2);
      return t;
    }
    const t: number[] = [];
    for (let b = 1; b < MAX_BINS; b++) {
      const pos = Math.floor((b / MAX_BINS) * uniq.length);
      const v = (uniq[Math.min(pos, uniq.length - 1)] + uniq[Math.max(pos - 1, 0)]) / 2;
      if (t.length === 0 || v > t[t.length - 1]) t.push(v);
    }
    return t;
  });
}

function binValue(v: number, thresholds: number[]): number {
  let bin = 0;
  while (bin < thresholds.length && v >= thresholds[bin]) bin++;
  return bin;
}

function binData(cols: Float64Array[], thresholds: number[][]): Uint8Array[] {
  return cols.map((c, j) => {
    const t = thresholds[j];
    const b = new Uint8Array(c.length);
    for (let i = 0; i < c.length; i++) b[i] = binValue(c[i], t);
    return b;
  });
}

/** Converts a raw feature vector to bin indices using training thresholds. */
function toBins(x: number[], thresholds: number[][]): number[] {
  return x.map((v, j) => binValue(v, thresholds[j]));
}

/* ------------------------------------------------------------------ */
/* CART builders (histogram based)                                     */
/* ------------------------------------------------------------------ */

interface TreeNode {
  leaf: boolean;
  value?: number;
  probs?: number[];
  feature?: number;
  threshold?: number; // bin threshold
  left?: TreeNode;
  right?: TreeNode;
}

function gini(counts: number[], total: number): number {
  if (total === 0) return 0;
  let g = 1;
  for (let k = 0; k < 3; k++) {
    const p = counts[k] / total;
    g -= p * p;
  }
  return g;
}

function sampleSubset(d: number, nFeat: number | null): number[] {
  if (nFeat === null || nFeat >= d) {
    return Array.from({ length: d }, (_, j) => j);
  }
  const all = Array.from({ length: d }, (_, j) => j);
  for (let i = all.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [all[i], all[k]] = [all[k], all[i]];
  }
  return all.slice(0, nFeat);
}

function growClassTree(
  binned: Uint8Array[],
  y: Uint8Array,
  idx: Int32Array,
  start: number,
  end: number,
  depth: number,
  maxDepth: number,
  minLeaf: number,
  importance: Float64Array,
  nFeat: number | null,
): TreeNode {
  const n = end - start;
  const counts = [0, 0, 0];
  for (let i = start; i < end; i++) counts[y[idx[i]]]++;

  if (depth >= maxDepth || n < 2 * minLeaf || counts[0] === n || counts[1] === n || counts[2] === n) {
    return { leaf: true, probs: counts.map((c) => c / n) };
  }

  const parentGini = gini(counts, n);
  let bestGain = 1e-12;
  let bestFeature = -1;
  let bestBin = -1;

  const features = sampleSubset(binned.length, nFeat);
  const hist = new Int32Array(3 * (MAX_BINS + 1));

  for (const f of features) {
    const bf = binned[f];
    hist.fill(0);
    for (let i = start; i < end; i++) {
      hist[y[idx[i]] * (MAX_BINS + 1) + bf[idx[i]]]++;
    }
    const left = [0, 0, 0];
    let nl = 0;
    for (let b = 0; b < MAX_BINS; b++) {
      for (let k = 0; k < 3; k++) {
        const c = hist[k * (MAX_BINS + 1) + b];
        left[k] += c;
        nl += c;
      }
      const nr = n - nl;
      if (nl < minLeaf || nr < minLeaf) continue;
      const right = [counts[0] - left[0], counts[1] - left[1], counts[2] - left[2]];
      const gain =
        parentGini - (nl / n) * gini(left, nl) - (nr / n) * gini(right, nr);
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestBin = b;
      }
    }
  }

  if (bestFeature < 0) {
    return { leaf: true, probs: counts.map((c) => c / n) };
  }

  const bf = binned[bestFeature];
  let i = start;
  let j = end - 1;
  while (i <= j) {
    if (bf[idx[i]] <= bestBin) {
      i++;
    } else {
      const tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
      j--;
    }
  }

  importance[bestFeature] += bestGain * n;

  return {
    leaf: false,
    feature: bestFeature,
    threshold: bestBin,
    left: growClassTree(binned, y, idx, start, i, depth + 1, maxDepth, minLeaf, importance, nFeat),
    right: growClassTree(binned, y, idx, i, end, depth + 1, maxDepth, minLeaf, importance, nFeat),
  };
}

function treeLeafProbs(node: TreeNode, x: number[]): number[] {
  let cur = node;
  while (!cur.leaf) {
    const goLeft = x[cur.feature!] <= cur.threshold!;
    const next = goLeft ? cur.left : cur.right;
    if (!next) break;
    cur = next;
  }
  return cur.probs ?? [1 / 3, 1 / 3, 1 / 3];
}

function treeLeafValue(node: TreeNode, x: number[]): number {
  let cur = node;
  while (!cur.leaf) {
    const goLeft = x[cur.feature!] <= cur.threshold!;
    const next = goLeft ? cur.left : cur.right;
    if (!next) break;
    cur = next;
  }
  return cur.value ?? 0;
}

function growRegTree(
  binned: Uint8Array[],
  residual: Float64Array,
  idx: Int32Array,
  start: number,
  end: number,
  depth: number,
  maxDepth: number,
  minLeaf: number,
  importance: Float64Array,
): TreeNode {
  const n = end - start;
  let sum = 0;
  for (let i = start; i < end; i++) sum += residual[idx[i]];
  const mean = sum / n;

  if (depth >= maxDepth || n < 2 * minLeaf) {
    return { leaf: true, value: mean };
  }

  let bestGain = 1e-12;
  let bestFeature = -1;
  let bestBin = -1;
  const histSum = new Float64Array(MAX_BINS + 1);
  const histCnt = new Int32Array(MAX_BINS + 1);

  for (let f = 0; f < binned.length; f++) {
    const bf = binned[f];
    histSum.fill(0);
    histCnt.fill(0);
    for (let i = start; i < end; i++) {
      const b = bf[idx[i]];
      histSum[b] += residual[idx[i]];
      histCnt[b]++;
    }
    let cumSum = 0;
    let cumCnt = 0;
    for (let b = 0; b < MAX_BINS; b++) {
      cumSum += histSum[b];
      cumCnt += histCnt[b];
      const nr = n - cumCnt;
      if (cumCnt < minLeaf || nr < minLeaf) continue;
      const gain = (cumSum * cumSum) / cumCnt + ((sum - cumSum) * (sum - cumSum)) / nr;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestBin = b;
      }
    }
  }

  if (bestFeature < 0) return { leaf: true, value: mean };

  const bf = binned[bestFeature];
  let i = start;
  let j = end - 1;
  while (i <= j) {
    if (bf[idx[i]] <= bestBin) {
      i++;
    } else {
      const tmp = idx[i];
      idx[i] = idx[j];
      idx[j] = tmp;
      j--;
    }
  }

  importance[bestFeature] += Math.abs(bestGain) * n;

  return {
    leaf: false,
    feature: bestFeature,
    threshold: bestBin,
    left: growRegTree(binned, residual, idx, start, i, depth + 1, maxDepth, minLeaf, importance),
    right: growRegTree(binned, residual, idx, i, end, depth + 1, maxDepth, minLeaf, importance),
  };
}

/* ------------------------------------------------------------------ */
/* Algorithms                                                          */
/* ------------------------------------------------------------------ */

function softmax3(f0: number, f1: number, f2: number): number[] {
  const m = Math.max(f0, f1, f2);
  const e0 = Math.exp(f0 - m);
  const e1 = Math.exp(f1 - m);
  const e2 = Math.exp(f2 - m);
  const s = e0 + e1 + e2;
  return [e0 / s, e1 / s, e2 / s];
}

function fitLogisticRegression(
  cols: Float64Array[],
  y: Uint8Array,
  hp: Record<string, number>,
): FitModel {
  const n = y.length;
  const d = cols.length;
  const lr = hp.learningRate ?? 0.5;
  const epochs = Math.round(hp.epochs ?? 150);
  const l2 = hp.l2 ?? 0.001;

  const mean = new Float64Array(d);
  const std = new Float64Array(d);
  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += cols[j][i];
    mean[j] = s / n;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const dv = cols[j][i] - mean[j];
      v += dv * dv;
    }
    std[j] = Math.sqrt(v / n) || 1;
  }
  const Z: Float64Array[] = cols.map((c, j) => {
    const z = new Float64Array(n);
    for (let i = 0; i < n; i++) z[i] = (c[i] - mean[j]) / std[j];
    return z;
  });

  const K = 3;
  const W: Float64Array[] = [new Float64Array(d), new Float64Array(d), new Float64Array(d)];
  const b = new Float64Array(K);
  const gW: Float64Array[] = [new Float64Array(d), new Float64Array(d), new Float64Array(d)];
  const gb = new Float64Array(K);
  const p = new Float64Array(K);

  for (let e = 0; e < epochs; e++) {
    for (const w of gW) w.fill(0);
    gb.fill(0);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < K; k++) {
        let f = b[k];
        const wk = W[k];
        for (let j = 0; j < d; j++) f += wk[j] * Z[j][i];
        p[k] = f;
      }
      const sm = softmax3(p[0], p[1], p[2]);
      for (let k = 0; k < K; k++) {
        const err = sm[k] - (y[i] === k ? 1 : 0);
        const gwk = gW[k];
        for (let j = 0; j < d; j++) gwk[j] += err * Z[j][i];
        gb[k] += err;
      }
    }
    for (let k = 0; k < K; k++) {
      const wk = W[k];
      const gwk = gW[k];
      for (let j = 0; j < d; j++) wk[j] -= lr * (gwk[j] / n + l2 * wk[j]);
      b[k] -= lr * (gb[k] / n);
    }
  }

  return {
    predictProba(x: number[]): number[] {
      const f: number[] = [];
      for (let k = 0; k < K; k++) {
        let s = b[k];
        for (let j = 0; j < d; j++) s += W[k][j] * ((x[j] - mean[j]) / std[j]);
        f.push(s);
      }
      return softmax3(f[0], f[1], f[2]);
    },
    featureImportance(): number[] {
      const imp = new Array<number>(d).fill(0);
      for (let j = 0; j < d; j++) {
        let s = 0;
        for (let k = 0; k < K; k++) s += Math.abs(W[k][j]);
        imp[j] = s / std[j];
      }
      return imp;
    },
  };
}

function fitDecisionTree(
  binned: Uint8Array[],
  y: Uint8Array,
  hp: Record<string, number>,
): FitModel {
  const n = y.length;
  const importance = new Float64Array(binned.length);
  const idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const tree = growClassTree(
    binned, y, idx, 0, n, 0,
    Math.round(hp.maxDepth ?? 6),
    Math.round(hp.minSamplesLeaf ?? 40),
    importance, null,
  );
  return {
    predictProba(x: number[]): number[] {
      return treeLeafProbs(tree, x);
    },
    featureImportance(): number[] {
      return [...importance];
    },
  };
}

function fitRandomForest(
  binned: Uint8Array[],
  y: Uint8Array,
  hp: Record<string, number>,
): FitModel {
  const n = y.length;
  const d = binned.length;
  const nTrees = Math.round(hp.nEstimators ?? 60);
  const maxDepth = Math.round(hp.maxDepth ?? 8);
  const minLeaf = Math.round(hp.minSamplesLeaf ?? 30);
  const nFeat = Math.max(1, Math.round(Math.sqrt(d)));
  const trees: TreeNode[] = [];
  const importance = new Float64Array(d);
  const boot = new Int32Array(n);

  for (let t = 0; t < nTrees; t++) {
    for (let i = 0; i < n; i++) boot[i] = Math.floor(Math.random() * n);
    const treeImportance = new Float64Array(d);
    trees.push(
      growClassTree(binned, y, boot.slice(), 0, n, 0, maxDepth, minLeaf, treeImportance, nFeat),
    );
    for (let j = 0; j < d; j++) importance[j] += treeImportance[j];
  }

  return {
    predictProba(x: number[]): number[] {
      const acc = [0, 0, 0];
      for (const t of trees) {
        const p = treeLeafProbs(t, x);
        acc[0] += p[0];
        acc[1] += p[1];
        acc[2] += p[2];
      }
      return acc.map((v) => v / trees.length);
    },
    featureImportance(): number[] {
      return [...importance];
    },
  };
}

function fitGradientBoosting(
  binned: Uint8Array[],
  y: Uint8Array,
  hp: Record<string, number>,
): FitModel {
  const n = y.length;
  const d = binned.length;
  const rounds = Math.round(hp.nEstimators ?? 100);
  const shrink = hp.learningRate ?? 0.1;
  const maxDepth = Math.round(hp.maxDepth ?? 3);
  const minLeaf = 20;

  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) counts[y[i]]++;
  const priors = counts.map((c) => Math.log(Math.max(c, 1) / n));

  // Precompute binned rows once for F updates and prediction.
  const xRows: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const row = new Array<number>(d);
    for (let j = 0; j < d; j++) row[j] = binned[j][i];
    xRows[i] = row;
  }

  const F: Float64Array[] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) {
    F[0][i] = priors[0];
    F[1][i] = priors[1];
    F[2][i] = priors[2];
  }

  const treesPerClass: TreeNode[][] = [[], [], []];
  const importance = new Float64Array(d);
  const idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const residual = new Float64Array(n);

  for (let m = 0; m < rounds; m++) {
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < n; i++) {
        const sm = softmax3(F[0][i], F[1][i], F[2][i]);
        residual[i] = (y[i] === k ? 1 : 0) - sm[k];
      }
      const treeImportance = new Float64Array(d);
      const tree = growRegTree(binned, residual, idx.slice(), 0, n, 0, maxDepth, minLeaf, treeImportance);
      treesPerClass[k].push(tree);
      for (let j = 0; j < d; j++) importance[j] += treeImportance[j];
      for (let i = 0; i < n; i++) {
        F[k][i] += shrink * treeLeafValue(tree, xRows[i]);
      }
    }
  }

  return {
    predictProba(x: number[]): number[] {
      const f = [...priors];
      for (let k = 0; k < 3; k++) {
        for (const t of treesPerClass[k]) f[k] += shrink * treeLeafValue(t, x);
      }
      return softmax3(f[0], f[1], f[2]);
    },
    featureImportance(): number[] {
      return [...importance];
    },
  };
}

/* ------------------------------------------------------------------ */
/* Training + evaluation                                               */
/* ------------------------------------------------------------------ */

export function trainModel(
  dataset: { features: number[]; label: Outcome }[],
  algorithm: AlgorithmKey,
  hp: Record<string, number>,
): FitModel {
  if (dataset.length === 0) throw new Error('No training data available.');
  const y = new Uint8Array(dataset.length);
  for (let i = 0; i < dataset.length; i++) y[i] = CLASS_ORDER.indexOf(dataset[i].label);
  const cols = toColumnMajor(dataset.map((r) => r.features));
  const thresholds = makeThresholds(cols);

  switch (algorithm) {
    case 'logistic_regression':
      return fitLogisticRegression(cols, y, hp);
    case 'decision_tree': {
      const binned = binData(cols, thresholds);
      const raw = fitDecisionTree(binned, y, hp);
      return wrapBinned(raw, thresholds);
    }
    case 'random_forest': {
      const binned = binData(cols, thresholds);
      const raw = fitRandomForest(binned, y, hp);
      return wrapBinned(raw, thresholds);
    }
    case 'gradient_boosting': {
      const binned = binData(cols, thresholds);
      const raw = fitGradientBoosting(binned, y, hp);
      return wrapBinned(raw, thresholds);
    }
  }
}

/** Tree models operate on binned values; wrap them so predictProba takes raw features. */
function wrapBinned(model: FitModel, thresholds: number[][]): FitModel {
  return {
    predictProba(x: number[]): number[] {
      return model.predictProba(toBins(x, thresholds));
    },
    featureImportance: model.featureImportance,
  };
}

export function evaluate(
  model: FitModel,
  testSet: { features: number[]; label: Outcome; date: string }[],
  trainSet: { features: number[]; date: string }[],
): EvaluationMetrics {
  const n = testSet.length;
  if (n === 0) throw new Error('Test set is empty.');
  const cm = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  let logLoss = 0;
  for (let i = 0; i < n; i++) {
    const trueK = CLASS_ORDER.indexOf(testSet[i].label);
    const probs = model.predictProba(testSet[i].features);
    let predK = 0;
    for (let k = 1; k < 3; k++) if (probs[k] > probs[predK]) predK = k;
    cm[trueK][predK]++;
    logLoss += -Math.log(Math.max(probs[trueK], 1e-12));
  }

  const correct = cm[0][0] + cm[1][1] + cm[2][2];
  const classReport: EvaluationMetrics['classReport'] = {} as EvaluationMetrics['classReport'];
  const precisions: number[] = [];
  const recalls: number[] = [];
  const f1s: number[] = [];
  for (let k = 0; k < 3; k++) {
    const tp = cm[k][k];
    const fp = cm[0][k] + cm[1][k] + cm[2][k] - tp;
    const fn = cm[k][0] + cm[k][1] + cm[k][2] - tp;
    const support = cm[k].reduce((a, b) => a + b, 0);
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    classReport[CLASS_ORDER[k]] = { precision, recall, f1Score: f1, support };
    precisions.push(precision);
    recalls.push(recall);
    f1s.push(f1);
  }

  const rawImp = model.featureImportance();
  const sumImp = rawImp.reduce((a, b) => a + b, 0) || 1;

  return {
    accuracy: correct / n,
    precision: precisions.reduce((a, b) => a + b, 0) / 3,
    recall: recalls.reduce((a, b) => a + b, 0) / 3,
    f1: f1s.reduce((a, b) => a + b, 0) / 3,
    confusionMatrix: cm,
    classReport,
    featureImportance: rawImp
      .map((v, j) => ({ feature: FEATURE_NAMES[j] ?? `f${j}`, importance: v / sumImp }))
      .sort((a, b) => b.importance - a.importance),
    trainSize: trainSet.length,
    testSize: n,
    trainStart: trainSet[0]?.date ?? '',
    trainEnd: trainSet[trainSet.length - 1]?.date ?? '',
    testStart: testSet[0]?.date ?? '',
    testEnd: testSet[testSet.length - 1]?.date ?? '',
    classes: [...CLASS_ORDER],
    logLoss: logLoss / n,
  };
}

/**
 * Chronological train/test split: data is sorted by date and the test set is
 * always the most recent `testFraction` of matches. The trained model is
 * returned together with its evaluation on the held-out most recent matches.
 */
export function trainAndEvaluate(
  dataset: { features: number[]; label: Outcome; date: string }[],
  algorithm: AlgorithmKey,
  hp: Record<string, number>,
  testFraction = 0.2,
): TrainResult {
  const sorted = [...dataset].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const splitIdx = Math.floor(sorted.length * (1 - testFraction));
  const trainSet = sorted.slice(0, splitIdx);
  const testSet = sorted.slice(splitIdx);
  const model = trainModel(trainSet, algorithm, hp);
  const metrics = evaluate(model, testSet, trainSet);
  return { metrics, model };
}

/** Expanding-window cross-validation (TimeSeriesSplit style). */
export function timeSeriesCV(
  dataset: { features: number[]; label: Outcome; date: string }[],
  algorithm: AlgorithmKey,
  hp: Record<string, number>,
  folds = 3,
): { fold: number; accuracy: number; trainSize: number; testSize: number }[] {
  const sorted = [...dataset].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const block = Math.floor(sorted.length / (folds + 1));
  const results = [];
  for (let f = 1; f <= folds; f++) {
    const trainEnd = block * f;
    const testEnd = f === folds ? sorted.length : trainEnd + block;
    const trainSet = sorted.slice(0, trainEnd);
    const testSet = sorted.slice(trainEnd, testEnd);
    const model = trainModel(trainSet, algorithm, hp);
    let correct = 0;
    for (const row of testSet) {
      const probs = model.predictProba(row.features);
      let predK = 0;
      for (let k = 1; k < 3; k++) if (probs[k] > probs[predK]) predK = k;
      if (CLASS_ORDER[predK] === row.label) correct++;
    }
    results.push({
      fold: f,
      accuracy: correct / testSet.length,
      trainSize: trainSet.length,
      testSize: testSet.length,
    });
  }
  return results;
}

/** Feature vector for a single upcoming match, using only matches strictly before `date`. */
export function buildPredictionFeatures(
  rows: MatchRow[],
  home: string,
  away: string,
  tournament: string,
  date: string,
  neutral: boolean,
): number[] {
  const sideFeatures = (team: string): number[] => {
    const played = rows
      .filter((r) => r.date < date && (r.home_team === team || r.away_team === team))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const last5 = played.slice(-5);
    let w = 0;
    let d = 0;
    let l = 0;
    let scored = 0;
    let conceded = 0;
    let wins = 0;
    for (const r of last5) {
      const isHome = r.home_team === team;
      const gf = isHome ? r.home_score : r.away_score;
      const ga = isHome ? r.away_score : r.home_score;
      scored += gf;
      conceded += ga;
      if (gf > ga) w++;
      else if (gf === ga) d++;
      else l++;
    }
    for (const r of played) {
      const gf = r.home_team === team ? r.home_score : r.away_score;
      const ga = r.home_team === team ? r.away_score : r.home_score;
      if (gf > ga) wins++;
    }
    const total = played.length;
    const n5 = last5.length || 1;
    return [w, d, l, scored / n5, conceded / n5, total ? (wins / total) * 100 : 0];
  };
  const h = sideFeatures(home);
  const a = sideFeatures(away);
  return [
    h[0], h[1], h[2],
    a[0], a[1], a[2],
    h[3], h[4], a[3], a[4],
    h[5], a[5],
    neutral ? 1 : 0,
    tournamentCategory(tournament),
  ];
}
