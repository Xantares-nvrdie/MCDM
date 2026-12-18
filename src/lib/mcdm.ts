export interface CriterionDef {
  code: string;
  col: string;
  label: string;
  type: "benefit" | "cost";
  weight: number;
  q: number;
  p: number;
}

export interface EntranceRow {
  vervar_id: number;
  Alternatif: string;
  Moda: string;
  "Jumlah Bulan": number;
  "MAPE STL+ARIMA (%)": number;
  "MAPE SARIMA (%)": number;
  "Model Terpilih": string;
  "Realisasi 2025": number;
  K1_Proyeksi_12Bln: number;
  K2_Pertumbuhan_Pct: number;
  K3_Kekuatan_Musiman_STL: number;
  K4_MAPE_Uji_Pct: number;
  K5_Rasio_Puncak_Rata2: number;
  MAE_Uji: number;
  RMSE_Uji: number;
  Bulan_Puncak: string;
  Nilai_Puncak: number;
}

export interface LiveRankingRow {
  alternatif: string;
  moda: string;
  topsisCi: number;
  rankTopsis: number;
  phiPlus: number;
  phiMinus: number;
  phiNet: number;
  rankPromethee: number;
  finalRank: number;
}

export interface LiveMcdmResult {
  normalizedWeights: number[];
  rows: LiveRankingRow[];
  spearmanRho: number;
  top2Topsis: string[];
  top2Promethee: string[];
  top2Consensus: string[];
}

function rankDescending(values: number[]): number[] {
  const n = values.length;
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  const ranks = new Array<number>(n).fill(1);
  for (let k = 0; k < n; k++) {
    if (k > 0 && Math.abs(indexed[k].v - indexed[k - 1].v) < 1e-12) {
      ranks[indexed[k].i] = ranks[indexed[k - 1].i];
    } else {
      ranks[indexed[k].i] = k + 1;
    }
  }
  return ranks;
}

function spearmanCorrelation(r1: number[], r2: number[]): number {
  const n = r1.length;
  const mean1 = r1.reduce((a, b) => a + b, 0) / n;
  const mean2 = r2.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den1 = 0;
  let den2 = 0;
  for (let i = 0; i < n; i++) {
    const d1 = r1[i] - mean1;
    const d2 = r2[i] - mean2;
    num += d1 * d2;
    den1 += d1 * d1;
    den2 += d2 * d2;
  }
  if (den1 === 0 || den2 === 0) return 0;
  return num / Math.sqrt(den1 * den2);
}

export function computeLiveMcdm(
  entrances: EntranceRow[],
  criteria: CriterionDef[],
  rawWeights: number[]
): LiveMcdmResult {
  const sumW = rawWeights.reduce((a, b) => a + b, 0);
  const w = sumW > 0 ? rawWeights.map((v) => v / sumW) : criteria.map((c) => c.weight);

  const m = entrances.length;
  const k = criteria.length;
  const X: number[][] = entrances.map((row) => [
    row.K1_Proyeksi_12Bln,
    row.K2_Pertumbuhan_Pct,
    row.K3_Kekuatan_Musiman_STL,
    row.K4_MAPE_Uji_Pct,
    row.K5_Rasio_Puncak_Rata2,
  ]);

  // 1. TOPSIS (vector normalization)
  const denom = new Array<number>(k).fill(0);
  for (let j = 0; j < k; j++) {
    let sq = 0;
    for (let i = 0; i < m; i++) sq += X[i][j] * X[i][j];
    denom[j] = Math.sqrt(sq) || 1;
  }

  const V: number[][] = X.map((row) => row.map((val, j) => (val / denom[j]) * w[j]));
  const idealPos = new Array<number>(k);
  const idealNeg = new Array<number>(k);
  for (let j = 0; j < k; j++) {
    const colVals = V.map((r) => r[j]);
    if (criteria[j].type === "benefit") {
      idealPos[j] = Math.max(...colVals);
      idealNeg[j] = Math.min(...colVals);
    } else {
      idealPos[j] = Math.min(...colVals);
      idealNeg[j] = Math.max(...colVals);
    }
  }

  const ci = new Array<number>(m);
  for (let i = 0; i < m; i++) {
    let dp = 0;
    let dn = 0;
    for (let j = 0; j < k; j++) {
      dp += (V[i][j] - idealPos[j]) ** 2;
      dn += (V[i][j] - idealNeg[j]) ** 2;
    }
    const dPos = Math.sqrt(dp);
    const dNeg = Math.sqrt(dn);
    ci[i] = dPos + dNeg > 0 ? dNeg / (dPos + dNeg) : 0;
  }
  const rankTopsis = rankDescending(ci);

  // 2. PROMETHEE II (Linear Type V)
  const pi: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  for (let a = 0; a < m; a++) {
    for (let b = 0; b < m; b++) {
      if (a === b) continue;
      let acc = 0;
      for (let j = 0; j < k; j++) {
        const d =
          criteria[j].type === "benefit" ? X[a][j] - X[b][j] : X[b][j] - X[a][j];
        let pref = 0;
        if (d <= criteria[j].q) pref = 0;
        else if (d >= criteria[j].p) pref = 1;
        else pref = (d - criteria[j].q) / (criteria[j].p - criteria[j].q);
        acc += w[j] * pref;
      }
      pi[a][b] = acc;
    }
  }

  const phiPlus = new Array<number>(m).fill(0);
  const phiMinus = new Array<number>(m).fill(0);
  const phiNet = new Array<number>(m).fill(0);
  for (let i = 0; i < m; i++) {
    let sp = 0;
    let sm = 0;
    for (let b = 0; b < m; b++) {
      sp += pi[i][b];
      sm += pi[b][i];
    }
    phiPlus[i] = sp / (m - 1);
    phiMinus[i] = sm / (m - 1);
    phiNet[i] = phiPlus[i] - phiMinus[i];
  }
  const rankPromethee = rankDescending(phiNet);

  // Consensus rank (average rank, tie-break by PROMETHEE net flow)
  const orderIdx = Array.from({ length: m }, (_, i) => i).sort((a, b) => {
    const avgA = (rankTopsis[a] + rankPromethee[a]) / 2;
    const avgB = (rankTopsis[b] + rankPromethee[b]) / 2;
    if (avgA !== avgB) return avgA - avgB;
    return phiNet[b] - phiNet[a];
  });
  const finalRank = new Array<number>(m);
  orderIdx.forEach((origIdx, pos) => {
    finalRank[origIdx] = pos + 1;
  });

  const rows: LiveRankingRow[] = entrances.map((e, i) => ({
    alternatif: e.Alternatif,
    moda: e.Moda,
    topsisCi: Number(ci[i].toFixed(4)),
    rankTopsis: rankTopsis[i],
    phiPlus: Number(phiPlus[i].toFixed(4)),
    phiMinus: Number(phiMinus[i].toFixed(4)),
    phiNet: Number(phiNet[i].toFixed(4)),
    rankPromethee: rankPromethee[i],
    finalRank: finalRank[i],
  }));

  const sortedByT = [...rows].sort((a, b) => a.rankTopsis - b.rankTopsis);
  const sortedByP = [...rows].sort((a, b) => a.rankPromethee - b.rankPromethee);
  const sortedByF = [...rows].sort((a, b) => a.finalRank - b.finalRank);

  return {
    normalizedWeights: w,
    rows: sortedByF,
    spearmanRho: Number(spearmanCorrelation(rankTopsis, rankPromethee).toFixed(4)),
    top2Topsis: sortedByT.slice(0, 2).map((r) => r.alternatif),
    top2Promethee: sortedByP.slice(0, 2).map((r) => r.alternatif),
    top2Consensus: sortedByF.slice(0, 2).map((r) => r.alternatif),
  };
}

export function formatIntId(n: number): string {
  return Math.round(n).toLocaleString("id-ID");
}

export function formatDecId(n: number, digits = 2): string {
  return n.toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
