"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
  ComposedChart,
  Line,
  Area,
  Legend,
} from "recharts";
import {
  computeLiveMcdm,
  formatDecId,
  formatIntId,
  type CriterionDef,
  type EntranceRow,
} from "@/lib/mcdm";

interface DashboardPayload {
  meta: {
    kelompok: string;
    anggota: { nama: string; nim: string }[];
    mata_kuliah: string;
    sumber_data: string;
    sumber_url: string;
    rentang_historis: string;
    horizon_proyeksi: string;
  };
  tahap1: {
    national_history: { tanggal: string; nilai: number }[];
    national_forecast_12m: { bulan: string; nilai: number }[];
    total_forecast_12m: number;
    avg_forecast_12m: number;
    lembar1: {
      Model: string;
      "Parameter / orde": string;
      MAE: number;
      RMSE: number;
      "MAPE (%)": number;
      Catatan: string;
    }[];
  };
  tahap2: {
    lembar3: {
      Model: string;
      Konfigurasi: string;
      MAE: number;
      RMSE: number;
      "MAPE (%)": number;
      "Waktu latih (detik)": number;
      "Interpretabilitas (1-5)": number;
    }[];
    national_test_comparison: {
      tanggal: string;
      aktual: number;
      baseline_stl_arima: number;
      sarima: number;
      sarima_ci_low: number;
      sarima_ci_high: number;
      lstm: number;
    }[];
    sarima_ljungbox: { lag12_p: number; lag24_p: number };
    entrances_summary: EntranceRow[];
    entrances_monthly: Record<
      string,
      { tanggal: string; tipe: "aktual" | "ramalan"; nilai: number }[]
    >;
  };
  tahap3: {
    ahp: {
      lambda_max: number;
      ci: number;
      ri: number;
      cr: number;
      pairwise_matrix: number[][];
      criteria: CriterionDef[];
    };
    ranking: {
      Alternatif: string;
      "TOPSIS (Ci)": number;
      "Rank TOPSIS": number;
      "PROMETHEE phi+": number;
      "PROMETHEE phi-": number;
      "PROMETHEE II (phi)": number;
      "Rank PROMETHEE II": number;
      "Ranking Akhir": number;
    }[];
    spearman: { rho: number; p_value: number };
    sensitivity: {
      Skenario: string;
      "Bobot Baru Kriteria (%)": number;
      "TOPSIS Rank 1": string;
      "TOPSIS Rank 2": string;
      "TOPSIS Top-2 Stabil": boolean;
      "PROMETHEE Rank 1": string;
      "PROMETHEE Rank 2": string;
      "PROMETHEE Top-2 Stabil": boolean;
      "Spearman rho": number;
    }[];
    stability: {
      topsis_stable: number;
      promethee_stable: number;
      total_scenarios: number;
    };
    selected_top2: string[];
  };
}

type TabKey = "mcdm" | "entrances" | "models";
type ModaFilter = "Semua" | "Udara" | "Laut";
type SortEntKey = "K1_Proyeksi_12Bln" | "K2_Pertumbuhan_Pct" | "K4_MAPE_Uji_Pct" | "K3_Kekuatan_Musiman_STL";

export default function DashboardClient({ data }: { data: DashboardPayload }) {
  const [activeTab, setActiveTab] = useState<TabKey>("mcdm");
  const [isDark, setIsDark] = useState(false);

  // Tab 1 state: live AHP weight simulation
  const baseWeights = useMemo(
    () => data.tahap3.ahp.criteria.map((c) => c.weight),
    [data]
  );
  const [simWeights, setSimWeights] = useState<number[]>(baseWeights);
  const [activePreset, setActivePreset] = useState<string>("AHP Dasar");
  const [modaFilter, setModaFilter] = useState<ModaFilter>("Semua");
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Tab 2 state: selected entrance & sort
  const [selectedEntrance, setSelectedEntrance] = useState<string>("Soekarno-Hatta");
  const [sortEntBy, setSortEntBy] = useState<SortEntKey>("K1_Proyeksi_12Bln");

  // Tab 3 state: test curve visibility & Lembar 1 sort
  const [showBaseline, setShowBaseline] = useState(true);
  const [showSarima, setShowSarima] = useState(true);
  const [showSarimaCi, setShowSarimaCi] = useState(true);
  const [showLstm, setShowLstm] = useState(true);
  const [sortL1ByMape, setSortL1ByMape] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("tab");
    if (t === "mcdm" || t === "entrances" || t === "models") {
      setActiveTab(t);
    }
    if (params.get("theme") === "dark") {
      setIsDark(true);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [isDark]);

  // Live MCDM recomputation whenever sliders change
  const liveMcdm = useMemo(
    () =>
      computeLiveMcdm(
        data.tahap2.entrances_summary,
        data.tahap3.ahp.criteria,
        simWeights
      ),
    [data, simWeights]
  );

  const isSameTop2AsBase = useMemo(() => {
    const baseSet = new Set(data.tahap3.selected_top2);
    return (
      liveMcdm.top2Consensus.length === 2 &&
      liveMcdm.top2Consensus.every((a) => baseSet.has(a))
    );
  }, [data, liveMcdm]);

  const applyPreset = (label: string, mutator?: (w: number[]) => number[]) => {
    setActivePreset(label);
    if (!mutator) {
      setSimWeights([...baseWeights]);
      return;
    }
    const next = mutator([...baseWeights]);
    const s = next.reduce((a, b) => a + b, 0);
    setSimWeights(next.map((v) => v / s));
  };

  const handleSliderChange = (idx: number, pctVal: number) => {
    setActivePreset("Kustom");
    const next = [...simWeights];
    next[idx] = Math.max(0.01, pctVal / 100);
    setSimWeights(next);
  };

  const filteredEntrances = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return data.tahap2.entrances_summary.filter((row) => {
      const okModa = modaFilter === "Semua" || row.Moda === modaFilter;
      const okText =
        q === "" ||
        row.Alternatif.toLowerCase().includes(q) ||
        row["Model Terpilih"].toLowerCase().includes(q);
      return okModa && okText;
    });
  }, [data, modaFilter, searchTerm]);

  const sortedEntrancesTab2 = useMemo(() => {
    return [...data.tahap2.entrances_summary].sort((a, b) => {
      if (sortEntBy === "K4_MAPE_Uji_Pct") {
        return a.K4_MAPE_Uji_Pct - b.K4_MAPE_Uji_Pct;
      }
      return b[sortEntBy] - a[sortEntBy];
    });
  }, [data, sortEntBy]);

  const activeEntranceMeta = useMemo(
    () =>
      data.tahap2.entrances_summary.find(
        (e) => e.Alternatif === selectedEntrance
      ) ?? data.tahap2.entrances_summary[0],
    [data, selectedEntrance]
  );

  const activeEntranceChartData = useMemo(() => {
    const raw = data.tahap2.entrances_monthly[selectedEntrance] ?? [];
    const lastActualIdx = raw.reduce(
      (acc, cur, idx) => (cur.tipe === "aktual" ? idx : acc),
      -1
    );
    return raw.map((pt, idx) => ({
      tanggal: pt.tanggal,
      aktual: pt.tipe === "aktual" ? pt.nilai : null,
      ramalan:
        pt.tipe === "ramalan" || idx === lastActualIdx ? pt.nilai : null,
    }));
  }, [data, selectedEntrance]);

  const testChartData = useMemo(
    () =>
      data.tahap2.national_test_comparison.map((r) => ({
        bulan: r.tanggal.slice(0, 7),
        aktual: r.aktual,
        baseline: r.baseline_stl_arima,
        sarima: r.sarima,
        lstm: r.lstm,
        ciBand: [r.sarima_ci_low, r.sarima_ci_high] as [number, number],
      })),
    [data]
  );

  const lembar1Display = useMemo(() => {
    const arr = [...data.tahap1.lembar1];
    if (sortL1ByMape) arr.sort((a, b) => a["MAPE (%)"] - b["MAPE (%)"]);
    return arr;
  }, [data, sortL1ByMape]);

  const chartColors = {
    navy: isDark ? "#7db4e8" : "#163a5f",
    emerald: isDark ? "#34c394" : "#147a5b",
    slate: isDark ? "#94a3b8" : "#64748b",
    amber: isDark ? "#f0a44b" : "#a85c0b",
    ink: isDark ? "#f1f5f9" : "#182026",
    grid: isDark ? "#273240" : "#e3e8ef",
    tooltipBg: isDark ? "#182028" : "#ffffff",
    tooltipBorder: isDark ? "#2b3745" : "#d7dee6",
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Editorial Header */}
      <header
        className="border-b sticky top-0 z-20"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p
              className="text-xs font-semibold"
              style={{ color: "var(--brand-navy)" }}
            >
              {data.meta.mata_kuliah} | {data.meta.kelompok}
            </p>
            <h1 className="font-editorial text-lg sm:text-xl font-bold tracking-tight leading-snug">
              SPK Prioritas Kapasitas Pintu Masuk Wisman 2027
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <nav
              aria-label="Navigasi utama dashboard"
              className="flex flex-wrap gap-1.5"
            >
              {(
                [
                  ["mcdm", "Keputusan MCDM"],
                  ["entrances", "Ramalan 6 Pintu Masuk"],
                  ["models", "Evaluasi Tahap 1 & 2"],
                ] as [TabKey, string][]
              ).map(([key, label]) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    aria-pressed={active}
                    className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded border whitespace-nowrap"
                    style={{
                      backgroundColor: active
                        ? "var(--brand-navy)"
                        : "var(--bg-subtle)",
                      color: active
                        ? isDark
                          ? "#0f1419"
                          : "#ffffff"
                        : "var(--ink-primary)",
                      borderColor: active
                        ? "var(--brand-navy)"
                        : "var(--border-hairline)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={
                isDark ? "Ubah ke tema terang" : "Ubah ke tema gelap"
              }
              className="min-h-[44px] px-3 py-2 text-xs font-semibold rounded border whitespace-nowrap"
              style={{
                backgroundColor: "var(--bg-page)",
                color: "var(--ink-primary)",
                borderColor: "var(--border-strong)",
              }}
            >
              {isDark ? "Tema Terang" : "Tema Gelap"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* ================= TAB 1: KEPUTUSAN & SIMULASI MCDM ================= */}
        {activeTab === "mcdm" && (
          <>
            {/* Asymmetric Decision Focal Strip */}
            <section
              aria-label="Ringkasan keputusan prioritas 2027"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 border-t-2 border-b py-6"
              style={{
                borderTopColor: "var(--brand-navy)",
                borderBottomColor: "var(--border-hairline)",
              }}
            >
              <div className="lg:col-span-7 min-w-0 space-y-2.5">
                <p
                  className="text-xs font-semibold"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Keputusan Prioritas Pengembangan Kapasitas 2027 (Cara B, 2 dari 6 Pintu Masuk)
                </p>
                <h2
                  className="font-editorial text-2xl sm:text-3xl font-bold leading-tight"
                  style={{ color: "var(--accent-emerald-ink)" }}
                >
                  {liveMcdm.top2Consensus[0]} &amp; {liveMcdm.top2Consensus[1]}
                </h2>
                <p
                  className="text-sm leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Dipilih untuk pengelola bandara, pelabuhan internasional, dan
                  Kementerian Pariwisata berdasarkan bobot AHP terverifikasi (
                  <span className="tabular-nums font-semibold">
                    CR = {formatDecId(data.tahap3.ahp.cr, 4)} &lt; 0,10
                  </span>
                  ) yang diuji lintas TOPSIS (jarak ke solusi ideal) dan
                  PROMETHEE II (<em>outranking</em> berambang{" "}
                  <code>q, p</code>).
                </p>
                <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-xs tabular-nums">
                  <span>
                    <strong style={{ color: "var(--ink-primary)" }}>
                      Korelasi Spearman:
                    </strong>{" "}
                    &rho; = {formatDecId(liveMcdm.spearmanRho, 4)}
                  </span>
                  <span>
                    <strong style={{ color: "var(--ink-primary)" }}>
                      Stabilitas &plusmn;20%:
                    </strong>{" "}
                    PROMETHEE II {data.tahap3.stability.promethee_stable}/
                    {data.tahap3.stability.total_scenarios} | TOPSIS{" "}
                    {data.tahap3.stability.topsis_stable}/
                    {data.tahap3.stability.total_scenarios}
                  </span>
                  <span>
                    <strong style={{ color: "var(--ink-primary)" }}>
                      Status Simulasi:
                    </strong>{" "}
                    <span
                      className="font-semibold"
                      style={{
                        color: isSameTop2AsBase
                          ? "var(--accent-emerald-ink)"
                          : "var(--chart-amber)",
                      }}
                    >
                      {isSameTop2AsBase
                        ? "Konsisten dengan skenario dasar"
                        : "Top-2 bergeser pada bobot simulasi"}
                    </span>
                  </span>
                </div>
              </div>

              <div
                className="lg:col-span-5 min-w-0 lg:border-l lg:pl-6 flex flex-col justify-between gap-3"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div>
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Proyeksi Nasional 12 Bulan (Nov 2026 - Okt 2027)
                  </p>
                  <p
                    className="font-editorial text-2xl sm:text-3xl font-bold tabular-nums mt-1"
                    style={{ color: "var(--brand-navy)" }}
                  >
                    {formatIntId(data.tahap1.total_forecast_12m)} kunjungan
                  </p>
                  <p
                    className="text-xs mt-1 tabular-nums"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Rata-rata {formatIntId(data.tahap1.avg_forecast_12m)}{" "}
                    kunjungan/bulan | Puncak Agu 2027 (1.583.281) | Lembah Mar
                    2027 (1.055.489)
                  </p>
                </div>
                <div
                  className="pt-3 border-t text-xs"
                  style={{
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  Model acuan nasional:{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>
                    STL(12, robust=True) + ARIMA(1,1,1)
                  </strong>{" "}
                  (MAPE uji 2,65%).
                </div>
              </div>
            </section>

            {/* Interactive Sensitivity Simulator + Paired Charts */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Simulator Controls */}
              <div
                className="lg:col-span-5 min-w-0 border rounded p-5 space-y-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div>
                  <h2 className="font-editorial text-lg font-bold">
                    Simulator Sensitivitas Bobot Kriteria
                  </h2>
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Geser bobot untuk menguji seberapa kuat keputusan Top-2
                    ketika prioritas pengambil keputusan berubah. Seluruh bobot
                    otomatis dinormalisasi ke 100%.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "AHP Dasar", fn: undefined },
                    {
                      label: "K1 +20%",
                      fn: (w: number[]) => {
                        w[0] *= 1.2;
                        return w;
                      },
                    },
                    {
                      label: "K1 -20%",
                      fn: (w: number[]) => {
                        w[0] *= 0.8;
                        return w;
                      },
                    },
                    {
                      label: "K2 +20%",
                      fn: (w: number[]) => {
                        w[1] *= 1.2;
                        return w;
                      },
                    },
                    {
                      label: "Setara 20%",
                      fn: () => [0.2, 0.2, 0.2, 0.2, 0.2],
                    },
                  ].map((p) => {
                    const selected = activePreset === p.label;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => applyPreset(p.label, p.fn)}
                        className="min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded border transition-colors"
                        style={{
                          backgroundColor: selected
                            ? "var(--brand-navy)"
                            : "var(--bg-subtle)",
                          color: selected
                            ? isDark
                              ? "#11161c"
                              : "#ffffff"
                            : "var(--ink-primary)",
                          borderColor: selected
                            ? "var(--brand-navy)"
                            : "var(--border-hairline)",
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-3 pt-1">
                  {data.tahap3.ahp.criteria.map((c, idx) => {
                    const normPct = liveMcdm.normalizedWeights[idx] * 100;
                    const sliderVal = Math.round(simWeights[idx] * 100);
                    const inputId = `weight-slider-${c.code}`;
                    return (
                      <div key={c.code} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <label
                            htmlFor={inputId}
                            className="font-medium"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {c.label}{" "}
                            <span style={{ color: "var(--ink-muted)" }}>
                              ({c.type})
                            </span>
                          </label>
                          <span className="tabular-nums font-bold">
                            {formatDecId(normPct, 1)}%
                          </span>
                        </div>
                        <input
                          id={inputId}
                          type="range"
                          min={2}
                          max={70}
                          step={1}
                          value={sliderVal}
                          onChange={(e) =>
                            handleSliderChange(idx, Number(e.target.value))
                          }
                          className="w-full accent-[#163a5f]"
                        />
                      </div>
                    );
                  })}
                </div>

                <div
                  className="pt-3 border-t text-xs space-y-1"
                  style={{
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <p>
                    <strong>Top-2 TOPSIS:</strong>{" "}
                    {liveMcdm.top2Topsis.join(" dan ")}
                  </p>
                  <p>
                    <strong>Top-2 PROMETHEE II:</strong>{" "}
                    {liveMcdm.top2Promethee.join(" dan ")}
                  </p>
                </div>
              </div>

              {/* Paired Ranking Charts */}
              <div
                className="lg:col-span-7 min-w-0 border rounded p-5 space-y-5"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div>
                  <h2 className="font-editorial text-lg font-bold">
                    Bagaimana TOPSIS dan PROMETHEE II Memeringkat 6 Pintu Masuk?
                  </h2>
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Warna hijau zamrud menandai 2 pintu masuk terpilih pada
                    masing-masing metode. TOPSIS bersifat kompensatori terhadap
                    volume besar, sedangkan PROMETHEE II membatasi dominasi
                    tunggal melalui ambang preferensi kuat <code>p</code>.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h3 className="text-xs font-bold mb-2">
                      A. Skor Kedekatan TOPSIS (Ci, 0 sampai 1)
                    </h3>
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[...liveMcdm.rows].sort(
                            (a, b) => b.topsisCi - a.topsisCi
                          )}
                          layout="vertical"
                          margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            horizontal={false}
                            stroke={chartColors.grid}
                          />
                          <XAxis
                            type="number"
                            domain={[0, 0.85]}
                            tick={{ fontSize: 11, fill: chartColors.slate }}
                          />
                          <YAxis
                            type="category"
                            dataKey="alternatif"
                            width={102}
                            tick={{ fontSize: 11, fill: chartColors.ink }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: chartColors.tooltipBg,
                              borderColor: chartColors.tooltipBorder,
                              fontSize: 12,
                            }}
                            formatter={(v: number) => [
                              formatDecId(v, 4),
                              "TOPSIS Ci",
                            ]}
                          />
                          <Bar dataKey="topsisCi" isAnimationActive={false} radius={[0, 2, 2, 0]}>
                            {[...liveMcdm.rows]
                              .sort((a, b) => b.topsisCi - a.topsisCi)
                              .map((entry) => (
                                <Cell
                                  key={entry.alternatif}
                                  fill={
                                    entry.rankTopsis <= 2
                                      ? chartColors.emerald
                                      : chartColors.slate
                                  }
                                />
                              ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold mb-2">
                      B. Net Outranking Flow PROMETHEE II (&phi;)
                    </h3>
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={[...liveMcdm.rows].sort(
                            (a, b) => b.phiNet - a.phiNet
                          )}
                          layout="vertical"
                          margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            horizontal={false}
                            stroke={chartColors.grid}
                          />
                          <XAxis
                            type="number"
                            domain={[-0.6, 0.6]}
                            tick={{ fontSize: 11, fill: chartColors.slate }}
                          />
                          <YAxis
                            type="category"
                            dataKey="alternatif"
                            width={102}
                            tick={{ fontSize: 11, fill: chartColors.ink }}
                          />
                          <ReferenceLine x={0} stroke={chartColors.ink} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: chartColors.tooltipBg,
                              borderColor: chartColors.tooltipBorder,
                              fontSize: 12,
                            }}
                            formatter={(v: number) => [
                              formatDecId(v, 4),
                              "Net Flow phi",
                            ]}
                          />
                          <Bar dataKey="phiNet" isAnimationActive={false} radius={[0, 2, 2, 0]}>
                            {[...liveMcdm.rows]
                              .sort((a, b) => b.phiNet - a.phiNet)
                              .map((entry) => (
                                <Cell
                                  key={entry.alternatif}
                                  fill={
                                    entry.rankPromethee <= 2
                                      ? chartColors.emerald
                                      : chartColors.slate
                                  }
                                />
                              ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Lembar 6 Live Ranking Table */}
            <section
              className="border rounded p-5 space-y-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h2 className="font-editorial text-lg font-bold">
                  Lembar 6: Hasil Perankingan Gabungan (Skenario: {activePreset})
                </h2>
                <span
                  className="text-xs tabular-nums"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  CR AHP = {formatDecId(data.tahap3.ahp.cr, 4)} | Spearman &rho;
                  = {formatDecId(liveMcdm.spearmanRho, 4)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse tabular-nums">
                  <thead>
                    <tr
                      className="border-t-2 border-b text-left text-xs"
                      style={{
                        borderColor: "var(--brand-navy)",
                        backgroundColor: "var(--bg-subtle)",
                      }}
                    >
                      <th className="py-2.5 px-3">Ranking Akhir</th>
                      <th className="py-2.5 px-3">Alternatif Pintu Masuk</th>
                      <th className="py-2.5 px-3">Moda</th>
                      <th className="py-2.5 px-3 text-right">TOPSIS (Ci)</th>
                      <th className="py-2.5 px-3 text-right">Rank TOPSIS</th>
                      <th className="py-2.5 px-3 text-right">Leaving (&phi;+)</th>
                      <th className="py-2.5 px-3 text-right">Entering (&phi;-)</th>
                      <th className="py-2.5 px-3 text-right">Net Flow (&phi;)</th>
                      <th className="py-2.5 px-3 text-right">Rank PROMETHEE II</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveMcdm.rows.map((r) => {
                      const isWinner = r.finalRank <= 2;
                      return (
                        <tr
                          key={r.alternatif}
                          className="border-b"
                          style={{
                            borderColor: "var(--border-hairline)",
                            backgroundColor: isWinner
                              ? "var(--bg-winner)"
                              : "transparent",
                            color: isWinner
                              ? "var(--accent-emerald-ink)"
                              : "var(--ink-primary)",
                          }}
                        >
                          <td className="py-2.5 px-3 font-bold">
                            #{r.finalRank}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">
                            {r.alternatif}
                          </td>
                          <td className="py-2.5 px-3">{r.moda}</td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r.topsisCi, 4)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            #{r.rankTopsis}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r.phiPlus, 4)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r.phiMinus, 4)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold">
                            {r.phiNet >= 0 ? "+" : ""}
                            {formatDecId(r.phiNet, 4)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            #{r.rankPromethee}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Lembar 5 Decision Matrix with Filter & Search + Sensitivity 10 Scenarios */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div
                className="lg:col-span-7 min-w-0 border rounded p-5 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <h2 className="font-editorial text-lg font-bold">
                    Lembar 5: Matriks Keputusan (Data Aktual Tahap 2)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="filter-moda" className="sr-only">
                      Filter moda transportasi
                    </label>
                    <select
                      id="filter-moda"
                      value={modaFilter}
                      onChange={(e) =>
                        setModaFilter(e.target.value as ModaFilter)
                      }
                      className="min-h-[38px] px-2.5 py-1 text-xs rounded border"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <option value="Semua">Semua Moda</option>
                      <option value="Udara">Pintu Udara</option>
                      <option value="Laut">Pintu Laut</option>
                    </select>
                    <label htmlFor="search-entrance" className="sr-only">
                      Cari pintu masuk
                    </label>
                    <input
                      id="search-entrance"
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Cari pintu masuk..."
                      className="min-h-[38px] px-2.5 py-1 text-xs rounded border w-40"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  </div>
                </div>

                {filteredEntrances.length === 0 ? (
                  <div
                    className="py-8 text-center border rounded text-sm space-y-2"
                    style={{
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <p>
                      Tidak ada pintu masuk yang cocok dengan filter{" "}
                      <strong>{modaFilter}</strong> dan kata kunci &ldquo;
                      {searchTerm}&rdquo;.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setModaFilter("Semua");
                        setSearchTerm("");
                      }}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded border"
                      style={{
                        borderColor: "var(--brand-navy)",
                        color: "var(--brand-navy)",
                      }}
                    >
                      Atur Ulang Filter
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse tabular-nums">
                      <thead>
                        <tr
                          className="border-t-2 border-b text-left"
                          style={{
                            borderColor: "var(--brand-navy)",
                            backgroundColor: "var(--bg-subtle)",
                          }}
                        >
                          <th className="py-2 px-2">Alternatif</th>
                          <th className="py-2 px-2 text-right">K1 Proyeksi</th>
                          <th className="py-2 px-2 text-right">K2 Tumbuh</th>
                          <th className="py-2 px-2 text-right">K3 F_S</th>
                          <th className="py-2 px-2 text-right">K4 MAPE</th>
                          <th className="py-2 px-2 text-right">K5 Peak/Avg</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEntrances.map((row) => (
                          <tr
                            key={row.Alternatif}
                            className="border-b"
                            style={{ borderColor: "var(--border-hairline)" }}
                          >
                            <td className="py-2 px-2 font-semibold">
                              {row.Alternatif}{" "}
                              <span
                                className="font-normal"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                ({row.Moda})
                              </span>
                            </td>
                            <td className="py-2 px-2 text-right">
                              {formatIntId(row.K1_Proyeksi_12Bln)}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {row.K2_Pertumbuhan_Pct >= 0 ? "+" : ""}
                              {formatDecId(row.K2_Pertumbuhan_Pct, 2)}%
                            </td>
                            <td className="py-2 px-2 text-right">
                              {formatDecId(row.K3_Kekuatan_Musiman_STL, 4)}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {formatDecId(row.K4_MAPE_Uji_Pct, 2)}%
                            </td>
                            <td className="py-2 px-2 text-right">
                              {formatDecId(row.K5_Rasio_Puncak_Rata2, 4)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div
                className="lg:col-span-5 min-w-0 border rounded p-5 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <h2 className="font-editorial text-lg font-bold">
                  Uji Sensitivitas 10 Skenario (&plusmn;20%)
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse tabular-nums">
                    <thead>
                      <tr
                        className="border-t-2 border-b text-left"
                        style={{
                          borderColor: "var(--brand-navy)",
                          backgroundColor: "var(--bg-subtle)",
                        }}
                      >
                        <th className="py-2 px-2">Skenario</th>
                        <th className="py-2 px-2">TOPSIS Top-2</th>
                        <th className="py-2 px-2">PROMETHEE Top-2</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.tahap3.sensitivity.map((s) => (
                        <tr
                          key={s.Skenario}
                          className="border-b"
                          style={{ borderColor: "var(--border-hairline)" }}
                        >
                          <td className="py-1.5 px-2 font-semibold">
                            {s.Skenario}
                          </td>
                          <td
                            className="py-1.5 px-2"
                            style={{
                              color: s["TOPSIS Top-2 Stabil"]
                                ? "var(--ink-primary)"
                                : "var(--chart-amber)",
                              fontWeight: s["TOPSIS Top-2 Stabil"] ? 400 : 600,
                            }}
                          >
                            {s["TOPSIS Rank 1"]}, {s["TOPSIS Rank 2"]}
                          </td>
                          <td className="py-1.5 px-2">
                            {s["PROMETHEE Rank 1"]}, {s["PROMETHEE Rank 2"]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================= TAB 2: PERAMALAN 6 PINTU MASUK ================= */}
        {activeTab === "entrances" && (
          <>
            <section
              className="border rounded p-5 space-y-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
                <div>
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Cara B: Peramalan Per Pintu Masuk (2022-2026 Aktual dan Nov
                    2026 - Okt 2027 Proyeksi)
                  </p>
                  <h2 className="font-editorial text-2xl font-bold mt-0.5">
                    Proyeksi Bulanan Pintu Masuk {activeEntranceMeta.Alternatif}
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.tahap2.entrances_summary.map((e) => {
                    const active = e.Alternatif === selectedEntrance;
                    return (
                      <button
                        key={e.Alternatif}
                        type="button"
                        onClick={() => setSelectedEntrance(e.Alternatif)}
                        aria-pressed={active}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded border transition-colors"
                        style={{
                          backgroundColor: active
                            ? "var(--brand-navy)"
                            : "var(--bg-subtle)",
                          color: active
                            ? isDark
                              ? "#11161c"
                              : "#ffffff"
                            : "var(--ink-primary)",
                          borderColor: active
                            ? "var(--brand-navy)"
                            : "var(--border-hairline)",
                        }}
                      >
                        {e.Alternatif}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Entrance summary strip */}
              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-b py-3.5 text-xs tabular-nums"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>
                    Proyeksi 12 Bulan
                  </span>
                  <p
                    className="font-editorial text-lg font-bold mt-0.5"
                    style={{ color: "var(--brand-navy)" }}
                  >
                    {formatIntId(activeEntranceMeta.K1_Proyeksi_12Bln)}
                  </p>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    vs 2025:{" "}
                    {activeEntranceMeta.K2_Pertumbuhan_Pct >= 0 ? "+" : ""}
                    {formatDecId(activeEntranceMeta.K2_Pertumbuhan_Pct, 2)}%
                  </span>
                </div>
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>
                    Model Terbaik Uji
                  </span>
                  <p className="font-semibold text-sm mt-1">
                    {activeEntranceMeta["Model Terpilih"]}
                  </p>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    MAPE uji {formatDecId(activeEntranceMeta.K4_MAPE_Uji_Pct, 2)}
                    %
                  </span>
                </div>
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>
                    Bulan Puncak Proyeksi
                  </span>
                  <p className="font-semibold text-sm mt-1">
                    {activeEntranceMeta.Bulan_Puncak}
                  </p>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {formatIntId(activeEntranceMeta.Nilai_Puncak)} kunjungan
                  </span>
                </div>
                <div>
                  <span style={{ color: "var(--ink-muted)" }}>
                    Musiman STL &amp; Beban Puncak
                  </span>
                  <p className="font-semibold text-sm mt-1">
                    F_S = {formatDecId(activeEntranceMeta.K3_Kekuatan_Musiman_STL, 3)}
                  </p>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    Rasio Peak/Avg{" "}
                    {formatDecId(activeEntranceMeta.K5_Rasio_Puncak_Rata2, 3)}x
                  </span>
                </div>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={activeEntranceChartData}
                    margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="tanggal"
                      interval={5}
                      tick={{ fontSize: 11, fill: chartColors.slate }}
                    />
                    <YAxis
                      tickFormatter={(v: number) =>
                        v >= 1_000_000
                          ? `${(v / 1_000_000).toFixed(1)} jt`
                          : `${Math.round(v / 1_000)} rb`
                      }
                      tick={{ fontSize: 11, fill: chartColors.slate }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: chartColors.tooltipBg,
                        borderColor: chartColors.tooltipBorder,
                        fontSize: 12,
                      }}
                      formatter={(val: number, name: string) => [
                        `${formatIntId(val)} kunjungan`,
                        name === "aktual" ? "Aktual BPS" : "Proyeksi 12 Bln",
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine
                      x="2026-10"
                      stroke={chartColors.slate}
                      strokeDasharray="4 4"
                    />
                    <Area
                      type="monotone"
                      dataKey="ramalan"
                      name="Proyeksi 12 Bln"
                      stroke={chartColors.emerald}
                      fill={chartColors.emerald}
                      fillOpacity={0.12}
                      strokeWidth={2.2}
                      strokeDasharray="6 3"
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="aktual"
                      name="Aktual BPS"
                      stroke={chartColors.navy}
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Sortable 6-Entrance Comparison Table */}
            <section
              className="border rounded p-5 space-y-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="font-editorial text-lg font-bold">
                  Ringkasan Perbandingan 6 Pintu Masuk Utama
                </h2>
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="sort-entrances">Urutkan:</label>
                  <select
                    id="sort-entrances"
                    value={sortEntBy}
                    onChange={(e) =>
                      setSortEntBy(e.target.value as SortEntKey)
                    }
                    className="min-h-[38px] px-2.5 py-1 rounded border"
                    style={{
                      backgroundColor: "var(--bg-page)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <option value="K1_Proyeksi_12Bln">Proyeksi 12 Bulan</option>
                    <option value="K2_Pertumbuhan_Pct">Pertumbuhan (%)</option>
                    <option value="K4_MAPE_Uji_Pct">MAPE Terendah</option>
                    <option value="K3_Kekuatan_Musiman_STL">
                      Kekuatan Musiman STL
                    </option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse tabular-nums">
                  <thead>
                    <tr
                      className="border-t-2 border-b text-left text-xs"
                      style={{
                        borderColor: "var(--brand-navy)",
                        backgroundColor: "var(--bg-subtle)",
                      }}
                    >
                      <th className="py-2.5 px-3">Pintu Masuk</th>
                      <th className="py-2.5 px-3">Model Terbaik</th>
                      <th className="py-2.5 px-3 text-right">MAPE STL</th>
                      <th className="py-2.5 px-3 text-right">MAPE SARIMA</th>
                      <th className="py-2.5 px-3 text-right">Realisasi 2025</th>
                      <th className="py-2.5 px-3 text-right">Proyeksi 12 Bln</th>
                      <th className="py-2.5 px-3 text-right">Pertumbuhan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedEntrancesTab2.map((r) => (
                      <tr
                        key={r.Alternatif}
                        className="border-b"
                        style={{
                          borderColor: "var(--border-hairline)",
                          backgroundColor:
                            r.Alternatif === selectedEntrance
                              ? "var(--bg-winner)"
                              : "transparent",
                        }}
                      >
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedEntrance(r.Alternatif)}
                            className="font-semibold underline underline-offset-2 text-left"
                            style={{ color: "var(--brand-navy)" }}
                          >
                            {r.Alternatif}
                          </button>{" "}
                          <span
                            className="text-xs"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            ({r.Moda})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {r["Model Terpilih"]}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {formatDecId(r["MAPE STL+ARIMA (%)"], 2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {formatDecId(r["MAPE SARIMA (%)"], 2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {formatIntId(r["Realisasi 2025"])}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          {formatIntId(r.K1_Proyeksi_12Bln)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {r.K2_Pertumbuhan_Pct >= 0 ? "+" : ""}
                          {formatDecId(r.K2_Pertumbuhan_Pct, 2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* ================= TAB 3: EVALUASI TAHAP 1 & 2 ================= */}
        {activeTab === "models" && (
          <>
            <section
              className="border rounded p-5 space-y-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
                <div>
                  <p
                    className="text-xs font-semibold"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Tahap 2: Evaluasi Data Uji Nasional (Nov 2025 - Okt 2026)
                  </p>
                  <h2 className="font-editorial text-2xl font-bold mt-0.5">
                    Apakah LSTM Mengungguli SARIMA dan Baseline Tahap 1?
                  </h2>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={showBaseline}
                      onChange={(e) => setShowBaseline(e.target.checked)}
                    />
                    Baseline STL+ARIMA (2,65%)
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={showSarima}
                      onChange={(e) => setShowSarima(e.target.checked)}
                    />
                    SARIMA (5,97%)
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={showSarimaCi}
                      onChange={(e) => setShowSarimaCi(e.target.checked)}
                    />
                    CI 95% SARIMA
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={showLstm}
                      onChange={(e) => setShowLstm(e.target.checked)}
                    />
                    LSTM 2-Layer (12,71%)
                  </label>
                </div>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={testChartData}
                    margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={chartColors.grid}
                    />
                    <XAxis
                      dataKey="bulan"
                      tick={{ fontSize: 11, fill: chartColors.slate }}
                    />
                    <YAxis
                      domain={[900_000, 1_900_000]}
                      tickFormatter={(v: number) =>
                        `${(v / 1_000_000).toFixed(2)} jt`
                      }
                      tick={{ fontSize: 11, fill: chartColors.slate }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: chartColors.tooltipBg,
                        borderColor: chartColors.tooltipBorder,
                        fontSize: 12,
                      }}
                      formatter={(val: unknown, name: string) => {
                        if (Array.isArray(val)) {
                          return [
                            `${formatIntId(val[0])} sampai ${formatIntId(val[1])}`,
                            "Interval 95% SARIMA",
                          ];
                        }
                        return [`${formatIntId(Number(val))} kunjungan`, name];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {showSarimaCi && (
                      <Area
                        type="monotone"
                        dataKey="ciBand"
                        name="CI 95% SARIMA"
                        stroke="none"
                        fill={chartColors.navy}
                        fillOpacity={0.12}
                        isAnimationActive={false}
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="aktual"
                      name="Aktual Uji"
                      stroke={chartColors.ink}
                      strokeWidth={2.6}
                      dot={{ r: 3.5 }}
                      isAnimationActive={false}
                    />
                    {showBaseline && (
                      <Line
                        type="monotone"
                        dataKey="baseline"
                        name="Baseline STL+ARIMA"
                        stroke={chartColors.emerald}
                        strokeWidth={2.2}
                        dot={{ r: 3 }}
                        isAnimationActive={false}
                      />
                    )}
                    {showSarima && (
                      <Line
                        type="monotone"
                        dataKey="sarima"
                        name="SARIMA(0,1,0)(2,1,1)12"
                        stroke={chartColors.navy}
                        strokeWidth={2}
                        strokeDasharray="5 3"
                        dot={{ r: 3 }}
                        isAnimationActive={false}
                      />
                    )}
                    {showLstm && (
                      <Line
                        type="monotone"
                        dataKey="lstm"
                        name="LSTM 2-Layer"
                        stroke={chartColors.amber}
                        strokeWidth={2}
                        strokeDasharray="3 3"
                        dot={{ r: 3 }}
                        isAnimationActive={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Lembar 3 Table */}
              <div className="pt-2 space-y-2">
                <h3 className="font-editorial text-base font-bold">
                  Lembar 3: Tabel Perbandingan Tahap 2 (Total Nasional)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse tabular-nums">
                    <thead>
                      <tr
                        className="border-t-2 border-b text-left text-xs"
                        style={{
                          borderColor: "var(--brand-navy)",
                          backgroundColor: "var(--bg-subtle)",
                        }}
                      >
                        <th className="py-2 px-3">Model</th>
                        <th className="py-2 px-3">Konfigurasi</th>
                        <th className="py-2 px-3 text-right">MAE</th>
                        <th className="py-2 px-3 text-right">RMSE</th>
                        <th className="py-2 px-3 text-right">MAPE (%)</th>
                        <th className="py-2 px-3 text-right">Waktu Latih</th>
                        <th className="py-2 px-3 text-right">Interpretabilitas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.tahap2.lembar3.map((r, i) => (
                        <tr
                          key={r.Model}
                          className="border-b"
                          style={{
                            borderColor: "var(--border-hairline)",
                            backgroundColor:
                              i === 0 ? "var(--bg-winner)" : "transparent",
                            color:
                              i === 0
                                ? "var(--accent-emerald-ink)"
                                : "var(--ink-primary)",
                          }}
                        >
                          <td className="py-2.5 px-3 font-semibold">
                            {r.Model}
                          </td>
                          <td className="py-2.5 px-3 text-xs">
                            <code>{r.Konfigurasi}</code>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r.MAE, 1)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r.RMSE, 1)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold">
                            {formatDecId(r["MAPE (%)"], 2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {formatDecId(r["Waktu latih (detik)"], 3)} dtk
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {r["Interpretabilitas (1-5)"]}/5
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p
                  className="text-xs leading-relaxed pt-1"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <strong>Temuan Tahap 2:</strong> Pada seri bulanan sepanjang
                  226 bulan dengan satu pola musiman tahunan, LSTM (MAPE 12,71%,
                  waktu latih 18,16 detik di Google Colab) tidak mengungguli
                  SARIMA (5,97%, waktu latih 0,57 detik, Ljung-Box p=0,39 pada
                  lag 12 dan p=0,74 pada lag 24) maupun <em>baseline</em> Tahap
                  1 STL+ARIMA (2,65%, waktu latih 0,19 detik). Tambahan biaya
                  komputasi LSTM tidak sepadan pada data bulanan pendek tanpa
                  fitur eksogen multivariat.
                </p>
              </div>
            </section>

            {/* Lembar 1 Table */}
            <section
              className="border rounded p-5 space-y-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="font-editorial text-lg font-bold">
                  Lembar 1: Evaluasi 10 Metode Dasar Tahap 1 (Total Nasional)
                </h2>
                <button
                  type="button"
                  onClick={() => setSortL1ByMape((prev) => !prev)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded border"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {sortL1ByMape
                    ? "Tampilkan Urutan Formulir"
                    : "Urutkan dari MAPE Terkecil"}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse tabular-nums">
                  <thead>
                    <tr
                      className="border-t-2 border-b text-left text-xs"
                      style={{
                        borderColor: "var(--brand-navy)",
                        backgroundColor: "var(--bg-subtle)",
                      }}
                    >
                      <th className="py-2 px-3">Model</th>
                      <th className="py-2 px-3">Parameter / Orde</th>
                      <th className="py-2 px-3 text-right">MAE</th>
                      <th className="py-2 px-3 text-right">RMSE</th>
                      <th className="py-2 px-3 text-right">MAPE (%)</th>
                      <th className="py-2 px-3">Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lembar1Display.map((r) => {
                      const win = r.Model === "STL + model ramalan";
                      return (
                        <tr
                          key={r.Model}
                          className="border-b"
                          style={{
                            borderColor: "var(--border-hairline)",
                            backgroundColor: win
                              ? "var(--bg-winner)"
                              : "transparent",
                            color: win
                              ? "var(--accent-emerald-ink)"
                              : "var(--ink-primary)",
                          }}
                        >
                          <td className="py-2 px-3 font-semibold">{r.Model}</td>
                          <td className="py-2 px-3 text-xs">
                            <code>{r["Parameter / orde"]}</code>
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatDecId(r.MAE, 1)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatDecId(r.RMSE, 1)}
                          </td>
                          <td className="py-2 px-3 text-right font-bold">
                            {formatDecId(r["MAPE (%)"], 2)}%
                          </td>
                          <td className="py-2 px-3 text-xs">{r.Catatan}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Single-row editorial footer */}
      <footer
        className="border-t mt-8"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
          style={{ color: "var(--ink-secondary)" }}
        >
          <p>
            <strong>{data.meta.kelompok}</strong> (
            {data.meta.anggota.map((a) => `${a.nama} ${a.nim}`).join(", ")}) |{" "}
            {data.meta.mata_kuliah}
          </p>
          <p>
            Sumber data:{" "}
            <a
              href={data.meta.sumber_url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 font-medium"
              style={{ color: "var(--brand-navy)" }}
            >
              BPS Tabel MTE1MCMy (2008-2026)
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
