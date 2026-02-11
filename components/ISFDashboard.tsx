"use client";
// ISF Operations Dashboard - React Component
// All tabs: Overview (live KPIs), Recommendations (sliders + engine), Simulation (what-if)
// Uses: Recharts, Tailwind utility classes via inline styles, React hooks

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine, ComposedChart
} from "recharts";

// ─────────────────────────────────────────────
// DESIGN SYSTEM
// ─────────────────────────────────────────────
const T = {
  bg:      "#07090d",
  surface: "#0c1018",
  card:    "#101620",
  border:  "#192030",
  borderHi:"#22304a",
  amber:   "#f59e0b",
  amberLo: "#78450a",
  teal:    "#0fb8a4",
  tealLo:  "#094f47",
  red:     "#f43f5e",
  green:   "#10b981",
  blue:    "#38bdf8",
  violet:  "#8b5cf6",
  text:    "#dde6f0",
  sub:     "#5a7a99",
  label:   "#8aaac8",
};

const STAGE_CLR: Record<string, string> = { SINTER: T.amber, SMELT: T.red, COND: T.blue, SLAG: T.violet };

// ─────────────────────────────────────────────
// SOP DEFINITIONS
// ─────────────────────────────────────────────
const SOP = [
  { id:"sinterPreheat",  label:"Sinter Preheat",    unit:"°C",  stage:"SINTER", min:790,  max:810,  target:800,  tol:10,   lo:750,  hi:850,  lowerBetter:false },
  { id:"roastingTemp",   label:"Roasting Temp",      unit:"°C",  stage:"SINTER", min:650,  max:750,  target:700,  tol:20,   lo:600,  hi:800,  lowerBetter:false },
  { id:"blastTemp",      label:"Blast Temp",         unit:"°C",  stage:"SMELT",  min:900,  max:1100, target:1000, tol:25,   lo:850,  hi:1150, lowerBetter:false },
  { id:"blastPressure",  label:"Blast Pressure",     unit:" bar",stage:"SMELT",  min:1.8,  max:2.2,  target:2.0,  tol:0.1,  lo:1.5,  hi:2.5,  lowerBetter:false },
  { id:"reductionTemp",  label:"Reduction Zone",     unit:"°C",  stage:"SMELT",  min:1200, max:1300, target:1250, tol:30,   lo:1150, hi:1350, lowerBetter:false },
  { id:"leadSplashTemp", label:"Lead Splash Temp",   unit:"°C",  stage:"COND",   min:450,  max:550,  target:500,  tol:15,   lo:400,  hi:600,  lowerBetter:false },
  { id:"slagTapTemp",    label:"Slag Tapping Temp",  unit:"°C",  stage:"SLAG",   min:1100, max:1200, target:1150, tol:30,   lo:1050, hi:1250, lowerBetter:false },
  { id:"zincInSlag",     label:"Zinc in Slag",       unit:"%Zn", stage:"SLAG",   min:0,    max:2.0,  target:1.5,  tol:0.25, lo:0,    hi:4,    lowerBetter:true },
  { id:"zincCapture",    label:"Zinc Capture Eff.",  unit:"%",   stage:"COND",   min:95,   max:98,   target:96,   tol:0.5,  lo:90,   hi:100,  lowerBetter:false },
];

const FEED_PROFILES: Record<string, { znContent: number; gangue: number; sulfur: number; moisture: number }> = {
  "High-Grade Concentrate":  { znContent:52, gangue:6,  sulfur:0.8, moisture:4  },
  "Standard Mixed Feed":     { znContent:45, gangue:10, sulfur:1.2, moisture:6  },
  "Low-Grade / High Gangue": { znContent:38, gangue:18, sulfur:1.6, moisture:8  },
  "Recycled / Secondary":    { znContent:40, gangue:15, sulfur:2.0, moisture:7  },
};

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }
function rand(v: number, s: number)        { return v + (Math.random() - 0.5) * s * 2; }

function getStatus(p: any, v: number) {
  if (p.lowerBetter) {
    if (v <= p.target) return "optimal";
    if (v <= p.max)    return "warning";
    return "critical";
  }
  if (v >= p.min && v <= p.max)                         return "optimal";
  if (v >= p.min - p.tol && v <= p.max + p.tol)        return "warning";
  return "critical";
}

const STATUS: Record<string, { label: string; color: string }> = {
  optimal:  { label: "IN RANGE",    color: T.green  },
  warning:  { label: "WARNING",     color: T.amber  },
  critical: { label: "OUT OF SPEC", color: T.red    },
};

function genHistory(target: number, spread: number, n = 20) {
  return Array.from({ length: n }, (_, i) => ({
    t: `${(i * 72).toString().padStart(4, "0")}`,
    v: parseFloat(rand(target, spread * 0.4).toFixed(2)),
  }));
}

// ─────────────────────────────────────────────
// PRIMITIVE COMPONENTS
// ─────────────────────────────────────────────
const Card = ({ children, style = {} }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <div style={{
    background: T.card, border: `1px solid ${T.border}`,
    borderRadius: 10, padding: "16px 18px",
    ...style
  }}>{children}</div>
);

const Badge = ({ label, color, small }: { label: string; color: string; small?: boolean }) => (
  <span style={{
    display: "inline-block",
    padding: small ? "1px 7px" : "2px 9px",
    borderRadius: 3,
    border: `1px solid ${color}44`,
    background: `${color}14`,
    color,
    fontFamily: "monospace",
    fontSize: small ? 9 : 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  }}>{label}</span>
);

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 6, padding: "8px 12px" }}>
      <p style={{ fontFamily: "monospace", fontSize: 10, color: T.label, marginBottom: 4 }}>{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ fontFamily: "monospace", fontSize: 11, color: p.color || T.amber, margin: "2px 0" }}>
          {p.name}: <strong>{typeof p.value === "number" ? p.value.toFixed(2) : p.value}</strong>
        </p>
      ))}
    </div>
  );
};

// ─────────────────────────────────────────────
// OVERVIEW TAB
// ─────────────────────────────────────────────
function KPICard({ p, value, history, selected, onSelect }: any) {
  const status = getStatus(p, value);
  const sc     = STATUS[status].color;
  const pct    = clamp(((value - p.lo) / (p.hi - p.lo)) * 100, 0, 100);
  const gid    = `g_${p.id}`;

  return (
    <div
      onClick={() => onSelect(p.id)}
      style={{
        background: T.card,
        border: `1px solid ${selected ? sc : status !== "optimal" ? `${sc}44` : T.border}`,
        borderTop: `2px solid ${STAGE_CLR[p.stage]}`,
        borderRadius: 10, padding: "14px 16px",
        cursor: "pointer", position: "relative", overflow: "hidden",
        transition: "all .18s",
        boxShadow: selected ? `0 0 0 1px ${sc}44, 0 4px 24px ${sc}18` : "none",
      }}
    >
      {/* header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <div style={{ fontFamily: "monospace", fontSize: 9, color: T.label, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>{p.label}</div>
          <Badge label={p.stage} color={STAGE_CLR[p.stage]} small />
        </div>
        <Badge label={STATUS[status].label} color={sc} small />
      </div>

      {/* value */}
      <div style={{ display: "flex", alignItems: "baseline", gap: 5, marginBottom: 10 }}>
        <span style={{ fontSize: 28, fontWeight: 700, color: sc, fontFamily: "monospace", lineHeight: 1 }}>
          {value.toFixed(value < 10 ? 2 : 1)}
        </span>
        <span style={{ fontSize: 12, color: T.sub }}>{p.unit}</span>
      </div>

      {/* range bar */}
      <div style={{ marginBottom: 6 }}>
        <div style={{ height: 5, background: "rgba(255,255,255,.05)", borderRadius: 3, position: "relative" }}>
          <div style={{
            position: "absolute", top: 0, height: "100%", borderRadius: 3,
            left:  `${((p.min - p.lo) / (p.hi - p.lo)) * 100}%`,
            width: `${((p.max - p.min) / (p.hi - p.lo)) * 100}%`,
            background: "rgba(16,185,129,.22)",
          }} />
          <div style={{
            position: "absolute", top: -4, width: 3, height: 13, borderRadius: 2,
            background: sc, left: `${pct}%`, transform: "translateX(-50%)",
            boxShadow: `0 0 7px ${sc}`,
          }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
          <span style={{ fontFamily: "monospace", fontSize: 8, color: T.sub }}>{p.min}{p.unit}</span>
          <span style={{ fontFamily: "monospace", fontSize: 8, color: T.label }}>{'\u2299'} {p.target}{p.unit}</span>
          <span style={{ fontFamily: "monospace", fontSize: 8, color: T.sub }}>{p.max}{p.unit}</span>
        </div>
      </div>

      {/* sparkline */}
      <div style={{ height: 36 }}>
        <ResponsiveContainer width="100%" height={36}>
          <AreaChart data={history} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor={sc} stopOpacity={0.35} />
                <stop offset="95%" stopColor={sc} stopOpacity={0}    />
              </linearGradient>
            </defs>
            <Area type="monotone" dataKey="v" stroke={sc} fill={`url(#${gid})`} strokeWidth={1.5} dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function OverviewTab({ live, hist }: any) {
  const [sel, setSel] = useState("blastTemp");
  const selP = SOP.find(p => p.id === sel);
  const selH = hist[sel] || [];

  const counts = SOP.reduce((a: any, p) => {
    const s = getStatus(p, live[p.id]);
    a[s] = (a[s] || 0) + 1;
    return a;
  }, { optimal: 0, warning: 0, critical: 0 });

  return (
    <div>
      {/* summary strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, marginBottom: 20 }}>
        {[
          { label: "In Range",    count: counts.optimal,  color: T.green  },
          { label: "Warning",     count: counts.warning,  color: T.amber  },
          { label: "Out of Spec", count: counts.critical, color: T.red    },
          { label: "Total KPIs",  count: SOP.length,      color: T.teal   },
        ].map(s => (
          <Card key={s.label} style={{ textAlign: "center", padding: "12px 8px", borderTop: `2px solid ${s.color}` }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: s.color, fontFamily: "monospace" }}>{s.count}</div>
            <div style={{ fontSize: 10, color: T.sub, textTransform: "uppercase", letterSpacing: 1, marginTop: 3 }}>{s.label}</div>
          </Card>
        ))}
      </div>

      {/* KPI grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 10, marginBottom: 20 }}>
        {SOP.map(p => (
          <KPICard key={p.id} p={p} value={live[p.id]} history={hist[p.id] || []} selected={sel === p.id} onSelect={setSel} />
        ))}
      </div>

      {/* detail chart */}
      {selP && (
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>{selP.label} — 24h Trend</h3>
              <p style={{ fontFamily: "monospace", fontSize: 10, color: T.label, marginTop: 4 }}>
                SOP: {selP.min}–{selP.max}{selP.unit}  |  Tol: ±{selP.tol}{selP.unit}
              </p>
            </div>
            <Badge label={selP.stage} color={STAGE_CLR[selP.stage]} />
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={selH} margin={{ top: 8, right: 20, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="dg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={STATUS[getStatus(selP, live[selP.id])].color} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={STATUS[getStatus(selP, live[selP.id])].color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
              <XAxis dataKey="t" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} />
              <YAxis stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} domain={[selP.lo, selP.hi]} />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine y={selP.min}    stroke={T.amber} strokeDasharray="5 3" label={{ value: "Min", fill: T.amber, fontSize: 9 }} />
              <ReferenceLine y={selP.max}    stroke={T.amber} strokeDasharray="5 3" label={{ value: "Max", fill: T.amber, fontSize: 9 }} />
              <ReferenceLine y={selP.target} stroke={T.green} strokeDasharray="5 3" label={{ value: "Target", fill: T.green, fontSize: 9 }} />
              <Area type="monotone" dataKey="v" name={selP.label}
                stroke={STATUS[getStatus(selP, live[selP.id])].color}
                fill="url(#dg)" strokeWidth={2} dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// RECOMMENDATIONS TAB
// ─────────────────────────────────────────────
function Slider({ label, value, min, max, step, unit, onChange, sopMin, sopMax }: any) {
  const inSOP = value >= sopMin && value <= sopMax;
  const pct   = ((value - min) / (max - min)) * 100;

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{label}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ fontFamily: "monospace", fontSize: 14, fontWeight: 700, color: inSOP ? T.green : T.red }}>
            {value.toFixed(step < 1 ? 1 : 0)}{unit}
          </span>
          <Badge label={inSOP ? "OK" : "OUT"} color={inSOP ? T.green : T.red} small />
        </div>
      </div>
      {/* track */}
      <div style={{ position: "relative", height: 22, display: "flex", alignItems: "center" }}>
        <div style={{ position: "absolute", left: 0, right: 0, height: 5, background: "rgba(255,255,255,.06)", borderRadius: 3 }} />
        {/* SOP zone */}
        <div style={{
          position: "absolute", height: 5, borderRadius: 3,
          background: "rgba(16,185,129,.18)", border: "1px solid rgba(16,185,129,.3)",
          left:  `${((sopMin - min) / (max - min)) * 100}%`,
          width: `${((sopMax - sopMin) / (max - min)) * 100}%`,
        }} />
        {/* fill */}
        <div style={{
          position: "absolute", left: 0, height: 5, borderRadius: 3, width: `${pct}%`,
          background: `linear-gradient(90deg, ${inSOP ? T.teal : T.red}, ${inSOP ? T.green : T.amber})`,
        }} />
        {/* thumb */}
        <div style={{
          position: "absolute", width: 17, height: 17, borderRadius: "50%",
          background: inSOP ? T.teal : T.red,
          border: "2px solid rgba(0,0,0,.5)",
          left: `calc(${pct}% - 8px)`,
          boxShadow: `0 0 10px ${inSOP ? T.teal : T.red}90`,
          pointerEvents: "none",
        }} />
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          style={{ position: "absolute", width: "100%", opacity: 0, height: 22, cursor: "pointer" }}
        />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
        <span style={{ fontFamily: "monospace", fontSize: 8, color: T.sub }}>{min}{unit}</span>
        <span style={{ fontFamily: "monospace", fontSize: 8, color: T.label }}>SOP: {sopMin}–{sopMax}{unit}</span>
        <span style={{ fontFamily: "monospace", fontSize: 8, color: T.sub }}>{max}{unit}</span>
      </div>
    </div>
  );
}

function buildRecs(c: any) {
  const recs: any[] = [];
  const bf = (c.blastTemp - 900) / 200;
  const cf = (c.cokeRatio - 3.0) / 1.0;
  const predRT = Math.round(1200 + bf * 100 + cf * 30);
  const predZn = Math.max(0, parseFloat((3.5 - bf * 1.8 - cf * 0.6).toFixed(2)));

  if (predRT < 1200) recs.push({ sev: "critical", icon: "\uD83C\uDF21\uFE0F", title: "Reduction Temp Below Minimum", body: `Predicted: ${predRT}°C (< 1200°C). Increase blast temp toward 1000°C or improve coke quality (lower ash/sulfur content).` });
  else if (c.blastTemp > 1080) recs.push({ sev: "warning", icon: "\uD83D\uDD25", title: "Blast Temp Elevated", body: "Tuyere wear risk increases above 1080°C. Reduce toward 1000–1050°C range." });

  if (predZn > 2.0) recs.push({ sev: "critical", icon: "\u2697\uFE0F", title: "High Zinc in Slag Predicted", body: `Predicted Zn in slag: ${predZn.toFixed(2)}%. Adjust slag chemistry, raise reduction temperature, or increase coke ratio.` });

  if (c.leadSplashTemp < 450) recs.push({ sev: "critical", icon: "\uD83D\uDCA7", title: "Lead Splash Temp Critical", body: "Zinc capture efficiency will fall below 95%. Increase condenser heat input immediately. Risk of zinc carryover into off-gas." });
  else if (c.leadSplashTemp < 475) recs.push({ sev: "warning", icon: "\uD83C\uDF0A", title: "Lead Splash Temp Low", body: "Zinc solubility in lead reduced. Increase condenser temperature to 490–510°C range." });

  if (c.blastPressure < 1.85) recs.push({ sev: "warning", icon: "\uD83D\uDCA8", title: "Blast Pressure Low", body: "Insufficient gas penetration through burden. Check blower operation and tuyere condition." });
  else if (c.blastPressure > 2.15) recs.push({ sev: "warning", icon: "\u26A0\uFE0F", title: "Blast Pressure High", body: "Risk of pressure surge and furnace instability. Reduce blower speed gradually." });

  if (c.cokeRatio > 3.8) recs.push({ sev: "warning", icon: "\uD83E\uDEA8", title: "Coke Ratio High", body: `Ratio 1:${c.cokeRatio.toFixed(1)} increases slag volume and energy cost. Target 1:3.0–3.5.` });
  else if (c.cokeRatio < 3.0) recs.push({ sev: "warning", icon: "\uD83E\uDEA8", title: "Coke Ratio Low", body: "Insufficient reductant may reduce zinc yield. Increase coke rate to 1:3.2." });

  if (recs.length === 0) recs.push({ sev: "optimal", icon: "\u2705", title: "All Parameters Optimal", body: "All control inputs are within SOP specification. Maintain current operating conditions." });
  return recs;
}

function calcPredicted(c: any) {
  const bf = (c.blastTemp - 900) / 200;
  const cf = (c.cokeRatio - 3.0) / 1.0;
  const pf = (c.blastPressure - 1.8) / 0.4;
  const lf = (c.leadSplashTemp - 450) / 100;
  return {
    reductionTemp:  Math.round(1200 + bf * 100 + cf * 30),
    zincCapture:    parseFloat(clamp(95 + lf * 3 + pf * 1.5, 90, 98).toFixed(1)),
    zincInSlag:     parseFloat(clamp(3.5 - bf * 1.8 - cf * 0.6, 0.3, 3.5).toFixed(2)),
    energyIndex:    Math.round(clamp(78 + pf * 10 + bf * 5 - cf * 3, 60, 100)),
  };
}

function RecommendationsTab() {
  const [ctrl, setCtrl] = useState({ blastTemp: 1000, blastPressure: 2.0, cokeRatio: 3.5, leadSplashTemp: 500 });
  const set = (k: string) => (v: number) => setCtrl(p => ({ ...p, [k]: v }));
  const recs = buildRecs(ctrl);
  const pred = calcPredicted(ctrl);
  const sevClr: Record<string, string> = { critical: T.red, warning: T.amber, optimal: T.green };

  // response chart data
  const chartData = Array.from({ length: 11 }, (_, i) => {
    const bt = 900 + i * 20;
    const f  = (bt - 900) / 200;
    return {
      blastT: bt,
      reductionTemp: Math.round(1200 + f * 100 + ((ctrl.cokeRatio - 3) / 1) * 30),
      zincCapture:   parseFloat(clamp(95 + ((ctrl.leadSplashTemp - 450) / 100) * 3, 90, 98).toFixed(1)),
      zincInSlag:    parseFloat(clamp(3.5 - f * 1.8 - ((ctrl.cokeRatio - 3) / 1) * 0.6, 0.3, 3.5).toFixed(2)),
    };
  });

  const outputRows = [
    { label: "Reduction Zone Temp", val: `${pred.reductionTemp}°C`,          ok: pred.reductionTemp >= 1200, tgt: "\u2265 1200°C" },
    { label: "Zinc Capture Eff.",   val: `${pred.zincCapture}%`,              ok: pred.zincCapture >= 95,    tgt: "\u2265 95%" },
    { label: "Zinc in Slag",        val: `${pred.zincInSlag}% Zn`,            ok: pred.zincInSlag <= 2.0,    tgt: "< 2.0%" },
    { label: "Energy Index",        val: `${pred.energyIndex}`,               ok: pred.energyIndex >= 80,    tgt: "\u2265 80" },
  ];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 14 }}>
      {/* LEFT */}
      <div>
        <p style={{ fontFamily: "monospace", fontSize: 9, color: T.label, letterSpacing: 2, textTransform: "uppercase", marginBottom: 12 }}>Control Inputs</p>
        <Card style={{ marginBottom: 14 }}>
          <Slider label="Blast Temperature"  value={ctrl.blastTemp}      min={850}  max={1150} step={5}    unit="°C"    sopMin={900}  sopMax={1100} onChange={set("blastTemp")} />
          <Slider label="Blast Pressure"     value={ctrl.blastPressure}  min={1.5}  max={2.5}  step={0.05} unit=" bar"  sopMin={1.8}  sopMax={2.2}  onChange={set("blastPressure")} />
          <Slider label="Coke:Sinter Ratio"  value={ctrl.cokeRatio}      min={2.5}  max={4.5}  step={0.1}  unit=":1"   sopMin={3.0}  sopMax={4.0}  onChange={set("cokeRatio")} />
          <Slider label="Lead Splash Temp"   value={ctrl.leadSplashTemp} min={400}  max={600}  step={5}    unit="°C"    sopMin={450}  sopMax={550}  onChange={set("leadSplashTemp")} />
        </Card>

        <p style={{ fontFamily: "monospace", fontSize: 9, color: T.label, letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Predicted Outputs</p>
        {outputRows.map(o => (
          <Card key={o.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, padding: "10px 14px" }}>
            <div>
              <div style={{ fontSize: 12, color: T.label }}>{o.label}</div>
              <div style={{ fontFamily: "monospace", fontSize: 9, color: T.sub, marginTop: 2 }}>Target {o.tgt}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontFamily: "monospace", fontSize: 17, fontWeight: 700, color: o.ok ? T.green : T.red }}>{o.val}</div>
              <Badge label={o.ok ? "\u2713 PASS" : "\u2717 REVIEW"} color={o.ok ? T.green : T.red} small />
            </div>
          </Card>
        ))}
      </div>

      {/* RIGHT */}
      <div>
        <Card style={{ marginBottom: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 14 }}>
            Parameter Response vs Blast Temperature
          </h3>
          <ResponsiveContainer width="100%" height={210}>
            <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
              <XAxis dataKey="blastT" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} label={{ value: "Blast Temp °C", position: "insideBottomRight", fill: T.sub, fontSize: 9, offset: -5 }} />
              <YAxis yAxisId="l" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} />
              <YAxis yAxisId="r" orientation="right" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11, color: T.label }} />
              <Line yAxisId="l" type="monotone" dataKey="reductionTemp" name="Reduction Temp"  stroke={T.red}   strokeWidth={2} dot={false} />
              <Line yAxisId="r" type="monotone" dataKey="zincCapture"   name="Zinc Capture %"  stroke={T.green} strokeWidth={2} dot={false} />
              <Line yAxisId="r" type="monotone" dataKey="zincInSlag"    name="Zn in Slag %"    stroke={T.amber} strokeWidth={2} dot={false} />
              <ReferenceLine yAxisId="l" y={1200} stroke={T.amber} strokeDasharray="4 3" />
              <ReferenceLine yAxisId="r" y={2}    stroke={T.red}   strokeDasharray="4 3" />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card style={{ marginBottom: 14 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 14 }}>Outputs vs SOP Targets</h3>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart layout="vertical"
              data={[
                { name: "Reduction Temp",  actual: Math.round((pred.reductionTemp / 1300) * 100), sop: 92 },
                { name: "Zinc Capture %",  actual: Math.round(pred.zincCapture),                   sop: 95 },
                { name: "Energy Index",    actual: pred.energyIndex,                                sop: 80 },
              ]}
              margin={{ left: 5, right: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={T.border} horizontal={false} />
              <XAxis type="number" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} domain={[0, 100]} />
              <YAxis dataKey="name" type="category" stroke={T.sub} tick={{ fill: T.label, fontSize: 11 }} width={105} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11, color: T.label }} />
              <Bar dataKey="sop"    name="SOP Target" fill={`${T.teal}28`} stroke={T.teal} strokeWidth={1} radius={2} />
              <Bar dataKey="actual" name="Predicted"   fill={T.amber} radius={2} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <p style={{ fontFamily: "monospace", fontSize: 9, color: T.label, letterSpacing: 2, textTransform: "uppercase", marginBottom: 10 }}>Recommendation Engine</p>
        {recs.map((r: any, i: number) => (
          <div key={i} style={{
            background: `${sevClr[r.sev]}0b`,
            border: `1px solid ${sevClr[r.sev]}33`,
            borderLeft: `3px solid ${sevClr[r.sev]}`,
            borderRadius: 8, padding: "11px 14px", marginBottom: 10,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
              <span style={{ fontSize: 16 }}>{r.icon}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: sevClr[r.sev] }}>{r.title}</span>
              <div style={{ marginLeft: "auto" }}><Badge label={r.sev.toUpperCase()} color={sevClr[r.sev]} small /></div>
            </div>
            <p style={{ fontSize: 12, color: T.label, lineHeight: 1.6, margin: 0 }}>{r.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// SIMULATION TAB
// ─────────────────────────────────────────────
function runSimulation(inp: any) {
  const fd = FEED_PROFILES[inp.feedQuality];
  const bf = (inp.blastTemp - 900) / 200;
  const cf = (inp.cokeRatio - 3.0) / 1.0;
  const pf = (inp.blastPressure - 1.8) / 0.4;
  const ff = (fd.znContent - 38) / 14;

  const zincRecovery   = clamp(94 + bf * 3 + cf * 1.5 + ff * 2 + pf * 1, 80, 99);
  const zincInSlag     = clamp(2.5 - bf * 1.2 - cf * 0.8 - ff * 0.5, 0.3, 3.8);
  const energyEff      = clamp(80 + bf * 8 + pf * 6 - (fd.gangue / 18) * 10 + cf * 3, 60, 99);
  const productionRate = Math.round(820 + ff * 40 + bf * 20 + pf * 15);
  const slagRate       = Math.round(fd.gangue * 8 + (1 / inp.cokeRatio) * 20);
  const cokeRate       = Math.round(285 + (inp.cokeRatio - 3.5) * 15 - bf * 10);

  const timeline = Array.from({ length: 12 }, (_, i) => {
    const hr = (i + 1) * (inp.duration / 12);
    const w  = Math.min(1, hr / (inp.duration * 0.2));
    return {
      time:      `${Math.round(hr)}h`,
      recovery:  parseFloat((zincRecovery * w + (Math.random() - 0.5) * 0.5).toFixed(1)),
      zincInSlag:parseFloat((zincInSlag / Math.max(w, 0.1) + (Math.random() - 0.5) * 0.08).toFixed(2)),
      energyEff: parseFloat((energyEff * w + (Math.random() - 0.5) * 1.2).toFixed(1)),
    };
  });

  const radarData = [
    { axis: "Zn Recovery",  value: Math.round(zincRecovery)                      },
    { axis: "Energy Eff.",  value: Math.round(energyEff)                          },
    { axis: "Slag Quality", value: Math.round(Math.max(0, 100 - zincInSlag * 28)) },
    { axis: "Feed Util.",   value: Math.round(ff * 15 + 80)                       },
    { axis: "Throughput",   value: Math.round((productionRate / 900) * 100)       },
  ];

  return { zincRecovery, zincInSlag, energyEff, productionRate, slagRate, cokeRate, timeline, radarData };
}

function SimRangeInput({ label, value, min, max, step, unit, onChange }: any) {
  return (
    <div style={{ marginBottom: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
        <label style={{ fontSize: 12, color: T.label }}>{label}</label>
        <span style={{ fontFamily: "monospace", fontSize: 11, color: T.amber }}>{value.toFixed(step < 1 ? 1 : 0)}{unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: T.amber, cursor: "pointer" }}
      />
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 8, color: T.sub }}>{min}{unit}</span>
        <span style={{ fontSize: 8, color: T.sub }}>{max}{unit}</span>
      </div>
    </div>
  );
}

function SimulationTab() {
  const [inp, setInp] = useState({ feedQuality: "Standard Mixed Feed", cokeRatio: 3.5, blastTemp: 1000, blastPressure: 2.0, duration: 24 });
  const [res, setRes] = useState<any>(null);
  const [running, setRunning] = useState(false);
  const set = (k: string) => (v: any) => setInp(p => ({ ...p, [k]: v }));

  const handleRun = () => {
    setRunning(true); setRes(null);
    setTimeout(() => { setRes(runSimulation(inp)); setRunning(false); }, 800);
  };

  const kc = (v: number, tgt: number, better: boolean) => (better ? v >= tgt : v <= tgt) ? T.green : T.red;
  const fd = FEED_PROFILES[inp.feedQuality];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "275px 1fr", gap: 14 }}>
      {/* INPUT PANEL */}
      <div>
        <Card style={{ marginBottom: 12 }}>
          <p style={{ fontFamily: "monospace", fontSize: 9, color: T.label, letterSpacing: 2, textTransform: "uppercase", marginBottom: 14 }}>Scenario Inputs</p>

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: T.label, marginBottom: 8 }}>Feed Quality</div>
            {Object.keys(FEED_PROFILES).map(k => (
              <button key={k} onClick={() => set("feedQuality")(k)} style={{
                display: "block", width: "100%", textAlign: "left",
                padding: "7px 11px", marginBottom: 4, borderRadius: 6,
                border: `1px solid ${inp.feedQuality === k ? T.amber : T.border}`,
                background: inp.feedQuality === k ? `${T.amber}15` : "transparent",
                color: inp.feedQuality === k ? T.amber : T.label,
                fontSize: 12, cursor: "pointer", transition: "all .15s",
              }}>{k}</button>
            ))}
          </div>

          {/* feed composition */}
          <div style={{ padding: "10px 12px", background: `${T.teal}0a`, border: `1px solid ${T.teal}30`, borderRadius: 7, marginBottom: 14 }}>
            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.teal, letterSpacing: 1, textTransform: "uppercase", marginBottom: 7 }}>Feed Composition</div>
            {Object.entries(fd).map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: T.label, marginBottom: 3 }}>
                <span>{k.replace(/([A-Z])/g, " $1").trim()}</span>
                <span style={{ fontFamily: "monospace", color: T.text }}>{v}%</span>
              </div>
            ))}
          </div>

          <SimRangeInput label="Coke:Sinter Ratio" value={inp.cokeRatio}     min={2.5} max={4.5}  step={0.1}  unit=":1"   onChange={set("cokeRatio")} />
          <SimRangeInput label="Blast Temperature" value={inp.blastTemp}     min={850} max={1150} step={10}   unit="°C"   onChange={set("blastTemp")} />
          <SimRangeInput label="Blast Pressure"    value={inp.blastPressure} min={1.5} max={2.5}  step={0.05} unit=" bar" onChange={set("blastPressure")} />
          <SimRangeInput label="Duration"          value={inp.duration}      min={4}   max={48}   step={4}    unit="h"    onChange={set("duration")} />
        </Card>

        <button onClick={handleRun} disabled={running} style={{
          width: "100%", padding: "13px", borderRadius: 8, border: "none",
          background: running ? T.border : `linear-gradient(135deg, ${T.amber}, ${T.amberLo})`,
          color: running ? T.sub : "#000",
          fontSize: 13, fontWeight: 700, cursor: running ? "not-allowed" : "pointer",
          letterSpacing: 1.5, fontFamily: "monospace", transition: "all .2s",
        }}>
          {running ? "\u23F3  SIMULATING..." : "\u25B6  RUN SIMULATION"}
        </button>
      </div>

      {/* RESULTS */}
      <div>
        {!res && !running && (
          <Card style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 380, gap: 12 }}>
            <span style={{ fontSize: 52 }}>{"\u2699\uFE0F"}</span>
            <span style={{ fontSize: 18, fontWeight: 700, color: T.text }}>Ready to Simulate</span>
            <span style={{ fontSize: 13, color: T.sub, textAlign: "center", maxWidth: 260 }}>Configure scenario inputs and click Run Simulation to generate predicted results.</span>
          </Card>
        )}

        {running && (
          <Card style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 380, gap: 18 }}>
            <div style={{ fontFamily: "monospace", fontSize: 14, color: T.amber, letterSpacing: 2 }}>RUNNING SIMULATION</div>
            <div style={{ display: "flex", gap: 6 }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} style={{
                  width: 8, height: 8, borderRadius: "50%", background: T.amber,
                  animation: `bounce 0.8s ${i * 0.15}s infinite alternate`,
                  opacity: 0.6,
                }} />
              ))}
            </div>
          </Card>
        )}

        {res && !running && (
          <div>
            {/* KPI tiles */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginBottom: 12 }}>
              {[
                { label: "Zinc Recovery",     val: `${res.zincRecovery.toFixed(1)}%`,   color: kc(res.zincRecovery, 94, true),    sub: "Target \u226594%" },
                { label: "Zinc in Slag",       val: `${res.zincInSlag.toFixed(2)}% Zn`, color: kc(res.zincInSlag, 2.0, false),   sub: "Target <2.0%" },
                { label: "Energy Eff. Index",  val: `${res.energyEff.toFixed(0)}`,       color: kc(res.energyEff, 80, true),      sub: "Target \u226580" },
                { label: "Production Rate",    val: `${res.productionRate} t/day`,        color: T.blue,                            sub: "Predicted output" },
                { label: "Slag Rate",           val: `${res.slagRate} t/day`,              color: T.violet,                         sub: "Est. generation" },
                { label: "Coke Consumption",   val: `${res.cokeRate} kg/t`,              color: kc(res.cokeRate, 320, false),     sub: "Target <320 kg/t" },
              ].map(k => (
                <Card key={k.label} style={{ textAlign: "center", padding: "12px 8px", borderTop: `2px solid ${k.color}` }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: k.color, fontFamily: "monospace", marginBottom: 3 }}>{k.val}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: T.text, marginBottom: 2 }}>{k.label}</div>
                  <div style={{ fontSize: 10, color: T.sub }}>{k.sub}</div>
                </Card>
              ))}
            </div>

            {/* Charts */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 210px", gap: 12, marginBottom: 12 }}>
              <Card>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 12 }}>Simulation Timeline</h3>
                <ResponsiveContainer width="100%" height={190}>
                  <LineChart data={res.timeline} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={T.border} />
                    <XAxis dataKey="time" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} />
                    <YAxis yAxisId="l" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} domain={[80, 100]} />
                    <YAxis yAxisId="r" orientation="right" stroke={T.sub} tick={{ fill: T.sub, fontSize: 9 }} domain={[0, 4.5]} />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 10, color: T.label }} />
                    <Line yAxisId="l" type="monotone" dataKey="recovery"   name="Zn Recovery %"  stroke={T.green} strokeWidth={2} dot={false} />
                    <Line yAxisId="l" type="monotone" dataKey="energyEff"  name="Energy Eff."    stroke={T.teal}  strokeWidth={2} dot={false} />
                    <Line yAxisId="r" type="monotone" dataKey="zincInSlag" name="Zn in Slag %"   stroke={T.amber} strokeWidth={2} dot={false} />
                    <ReferenceLine yAxisId="r" y={2}  stroke={T.red}   strokeDasharray="4 2" />
                    <ReferenceLine yAxisId="l" y={94} stroke={T.green} strokeDasharray="4 2" />
                  </LineChart>
                </ResponsiveContainer>
              </Card>

              <Card>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 8 }}>Performance</h3>
                <ResponsiveContainer width="100%" height={190}>
                  <RadarChart data={res.radarData} cx="50%" cy="50%" outerRadius={72}>
                    <PolarGrid stroke={T.border} />
                    <PolarAngleAxis dataKey="axis" tick={{ fill: T.label, fontSize: 9 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} />
                    <Radar name="Score" dataKey="value" stroke={T.amber} fill={T.amber} fillOpacity={0.2} strokeWidth={2} />
                    <Tooltip content={<CustomTooltip />} />
                  </RadarChart>
                </ResponsiveContainer>
              </Card>
            </div>

            {/* Summary table */}
            <Card>
              <h3 style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 12 }}>Results vs SOP Targets</h3>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${T.amber}44` }}>
                    {["Parameter", "Predicted", "SOP Target", "Status"].map(h => (
                      <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontFamily: "monospace", fontSize: 9, letterSpacing: 1.5, textTransform: "uppercase", color: T.amber }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    { p: "Zinc Recovery",    v: `${res.zincRecovery.toFixed(1)}%`,   sop: "\u226594%",       ok: res.zincRecovery >= 94    },
                    { p: "Zinc in Slag",      v: `${res.zincInSlag.toFixed(2)}% Zn`, sop: "<2.0% Zn",   ok: res.zincInSlag <= 2.0     },
                    { p: "Energy Eff.",       v: `${res.energyEff.toFixed(0)}`,       sop: "\u226580",        ok: res.energyEff >= 80       },
                    { p: "Production Rate",   v: `${res.productionRate} t/day`,        sop: "\u2265820 t/day", ok: res.productionRate >= 820 },
                    { p: "Coke Consumption",  v: `${res.cokeRate} kg/t`,              sop: "<320 kg/t",  ok: res.cokeRate < 320        },
                  ].map((row, i) => (
                    <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                      <td style={{ padding: "10px 12px", fontSize: 13, fontWeight: 600, color: T.text }}>{row.p}</td>
                      <td style={{ padding: "10px 12px", fontFamily: "monospace", fontSize: 13, color: row.ok ? T.green : T.red }}>{row.v}</td>
                      <td style={{ padding: "10px 12px", fontFamily: "monospace", fontSize: 11, color: T.sub }}>{row.sop}</td>
                      <td style={{ padding: "10px 12px" }}><Badge label={row.ok ? "\u2713 PASS" : "\u2717 FAIL"} color={row.ok ? T.green : T.red} small /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────
const TABS = [
  { id: "overview",        label: "Overview",        sub: "Live Process Status",    icon: "\u25C9" },
  { id: "recommendations", label: "Recommendations", sub: "Parameter Optimisation", icon: "\u26A1" },
  { id: "simulation",      label: "Simulation",      sub: "What-if Scenarios",      icon: "\u25B6" },
];

export default function ISFDashboard() {
  const [activeTab, setActiveTab] = useState("overview");
  const [paused,    setPaused]    = useState(false);
  const [tick,      setTick]      = useState(0);
  const [now,       setNow]       = useState(new Date());

  const [live, setLive] = useState(() =>
    Object.fromEntries(SOP.map(p => [p.id, p.target]))
  );
  const [hist, setHist] = useState(() =>
    Object.fromEntries(SOP.map(p => [p.id, genHistory(p.target, (p.max - p.min) * 0.14)]))
  );
  const liveRef = useRef(live);
  liveRef.current = live;

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setNow(new Date());
      setTick(t => t + 1);
      setLive(prev => {
        const next = { ...prev };
        SOP.forEach(p => {
          const drift = (Math.random() - 0.5) * (p.max - p.min) * 0.05;
          next[p.id] = parseFloat(clamp(prev[p.id] + drift, p.lo, p.hi).toFixed(2));
        });
        return next;
      });
      setHist(prev => {
        const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        const next = { ...prev };
        SOP.forEach(p => {
          next[p.id] = [...(prev[p.id] || []).slice(-35), { t: ts, v: liveRef.current[p.id] }];
        });
        return next;
      });
    }, 3000);
    return () => clearInterval(id);
  }, [paused]);

  const statusCounts = {
    optimal:  SOP.filter(p => getStatus(p, live[p.id]) === "optimal").length,
    warning:  SOP.filter(p => getStatus(p, live[p.id]) === "warning").length,
    critical: SOP.filter(p => getStatus(p, live[p.id]) === "critical").length,
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: T.bg, color: T.text, fontFamily: "'DM Sans', 'Segoe UI', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500;700&display=swap');
        * { box-sizing: border-box; }
        input[type=range] { -webkit-appearance:none; appearance:none; background:transparent; height:5px; }
        input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:16px; height:16px; border-radius:50%; background:${T.amber}; cursor:pointer; margin-top:-5.5px; box-shadow:0 0 8px ${T.amber}80; }
        input[type=range]::-webkit-slider-runnable-track { height:5px; border-radius:3px; background:rgba(255,255,255,.08); }
        input[type=range]::-moz-range-thumb { width:16px; height:16px; border-radius:50%; background:${T.amber}; cursor:pointer; border:none; }
        ::-webkit-scrollbar { width:4px; } ::-webkit-scrollbar-track { background:transparent; } ::-webkit-scrollbar-thumb { background:${T.border}; border-radius:2px; }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:.25} }
        @keyframes bounce { from{transform:translateY(0)} to{transform:translateY(-8px)} }
      `}</style>

      {/* SIDEBAR */}
      <aside style={{
        width: 238, minHeight: "100vh",
        background: T.surface,
        borderRight: `1px solid ${T.border}`,
        display: "flex", flexDirection: "column",
        position: "fixed", top: 0, left: 0, bottom: 0, zIndex: 300,
      }}>
        {/* logo */}
        <div style={{ padding: "22px 20px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: `${T.amber}12`, border: `1px solid ${T.amber}40`,
            color: T.amber, fontFamily: "monospace",
            fontSize: 9, letterSpacing: 2, textTransform: "uppercase",
            padding: "3px 10px", borderRadius: 3, marginBottom: 11,
          }}>
            <span style={{ width: 5, height: 5, background: T.amber, borderRadius: "50%", animation: "blink 1.8s infinite" }} />
            ISF DIGITAL TWIN
          </div>
          <h1 style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 28, letterSpacing: 4, color: "#fff", lineHeight: 1.05 }}>
            ZINC <span style={{ color: T.amber }}>ISF</span><br />CONTROL
          </h1>
          <p style={{ fontFamily: "monospace", fontSize: 9, color: T.sub, letterSpacing: 1, textTransform: "uppercase", marginTop: 6 }}>
            SOP-ISF-001 · Rev 1.0
          </p>
        </div>

        {/* clock + live toggle */}
        <div style={{ padding: "11px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontFamily: "monospace", fontSize: 16, color: T.amber, letterSpacing: 1 }}>{now.toLocaleTimeString()}</div>
            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.sub, marginTop: 2 }}>{now.toLocaleDateString()}</div>
          </div>
          <button onClick={() => setPaused(p => !p)} style={{
            background: paused ? `${T.amber}18` : `${T.green}14`,
            border: `1px solid ${paused ? T.amberLo : T.tealLo}`,
            color: paused ? T.amber : T.green,
            borderRadius: 5, padding: "4px 9px", cursor: "pointer",
            fontFamily: "monospace", fontSize: 9, letterSpacing: 1,
          }}>
            {paused ? "\u25B6 PLAY" : "\u23F8 LIVE"}
          </button>
        </div>

        {/* nav */}
        <nav style={{ flex: 1, padding: "14px 12px", overflowY: "auto" }}>
          <div style={{ fontFamily: "monospace", fontSize: 9, letterSpacing: 2, color: T.sub, textTransform: "uppercase", padding: "0 8px 10px" }}>Navigation</div>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
              display: "flex", alignItems: "center", gap: 10,
              width: "100%", padding: "11px 14px", marginBottom: 3,
              borderRadius: 8, border: `1px solid ${activeTab === t.id ? `${T.amber}50` : "transparent"}`,
              background: activeTab === t.id ? `${T.amber}0e` : "transparent",
              color: activeTab === t.id ? T.amber : T.sub,
              fontSize: 13, fontWeight: 500, cursor: "pointer",
              transition: "all .15s", textAlign: "left",
            }}>
              <span style={{ fontSize: 18, width: 24, textAlign: "center", opacity: activeTab === t.id ? 1 : 0.45 }}>{t.icon}</span>
              <div style={{ flex: 1 }}>
                <div>{t.label}</div>
                <div style={{ fontSize: 9, fontFamily: "monospace", color: activeTab === t.id ? `${T.amber}70` : T.sub, marginTop: 1 }}>{t.sub}</div>
              </div>
              {activeTab === t.id && <span style={{ width: 6, height: 6, borderRadius: "50%", background: T.amber, boxShadow: `0 0 8px ${T.amber}`, flexShrink: 0 }} />}
            </button>
          ))}

          {/* status counts */}
          <div style={{ margin: "18px 0 8px", fontFamily: "monospace", fontSize: 9, letterSpacing: 2, color: T.sub, textTransform: "uppercase", padding: "0 8px" }}>Live Status</div>
          {[
            { label: "In Range",    color: T.green,  count: statusCounts.optimal  },
            { label: "Warnings",    color: T.amber,  count: statusCounts.warning  },
            { label: "Out of Spec", color: T.red,    count: statusCounts.critical },
          ].map(s => (
            <div key={s.label} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "7px 14px", borderRadius: 6, marginBottom: 3,
              background: `${s.color}0a`, border: `1px solid ${s.color}1c`,
            }}>
              <span style={{ fontSize: 11, color: T.label }}>{s.label}</span>
              <span style={{ fontFamily: "monospace", fontSize: 16, fontWeight: 700, color: s.color }}>{s.count}</span>
            </div>
          ))}

          {/* cycle info */}
          <div style={{ margin: "16px 0 8px", fontFamily: "monospace", fontSize: 9, letterSpacing: 2, color: T.sub, textTransform: "uppercase", padding: "0 8px" }}>System</div>
          <div style={{ padding: "10px 14px", borderRadius: 6, background: `${T.teal}08`, border: `1px solid ${T.teal}22` }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: T.label }}>Cycle</span>
              <span style={{ fontFamily: "monospace", fontSize: 11, color: T.text }}>{tick}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, color: T.label }}>Update</span>
              <span style={{ fontFamily: "monospace", fontSize: 11, color: paused ? T.amber : T.green }}>{paused ? "PAUSED" : "3s LIVE"}</span>
            </div>
          </div>
        </nav>

        {/* footer */}
        <div style={{ padding: "12px 16px", borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontFamily: "monospace", fontSize: 9, color: T.sub, lineHeight: 2 }}>
            <div><span style={{ color: T.label }}>DOC</span> ISF-SOP-001 Rev 1.0</div>
            <div><span style={{ color: T.label }}>STD</span> ISO 9001:2015</div>
          </div>
        </div>
      </aside>

      {/* MAIN */}
      <div style={{ marginLeft: 238, flex: 1, display: "flex", flexDirection: "column", minHeight: "100vh" }}>
        {/* topbar */}
        <header style={{
          background: T.surface, borderBottom: `1px solid ${T.border}`,
          padding: "14px 30px", display: "flex", justifyContent: "space-between", alignItems: "center",
          position: "sticky", top: 0, zIndex: 200,
        }}>
          <div>
            <h2 style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 21, letterSpacing: 3, color: "#fff", margin: 0 }}>
              <span style={{ color: T.amber }}>{TABS.find(t => t.id === activeTab)?.label}</span>
              {activeTab === "overview"        && " \u2014 Live Process Status"}
              {activeTab === "recommendations" && " \u2014 Parameter Optimisation"}
              {activeTab === "simulation"      && " \u2014 What-if Scenarios"}
            </h2>
            <div style={{ fontFamily: "monospace", fontSize: 9, color: T.sub, marginTop: 2, letterSpacing: 1 }}>
              Imperial Smelting Furnace · Digital Twin v1.0
            </div>
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <div style={{ fontFamily: "monospace", fontSize: 10, color: T.sub }}>
              Cycle: <span style={{ color: T.label }}>{tick}</span>
            </div>
            <div style={{
              display: "flex", alignItems: "center", gap: 6,
              background: `${T.green}0e`, border: `1px solid ${T.green}44`,
              color: T.green, fontFamily: "monospace",
              fontSize: 10, letterSpacing: 1.5, padding: "5px 13px", borderRadius: 20,
            }}>
              <span style={{ width: 6, height: 6, background: paused ? T.amber : T.green, borderRadius: "50%", animation: paused ? "none" : "blink 1.8s infinite" }} />
              {paused ? "PAUSED" : "\u25CF OPERATIONAL"}
            </div>
          </div>
        </header>

        {/* content */}
        <main style={{ padding: "24px 30px 60px", flex: 1 }}>
          {activeTab === "overview"        && <OverviewTab        live={live} hist={hist} />}
          {activeTab === "recommendations" && <RecommendationsTab />}
          {activeTab === "simulation"      && <SimulationTab />}
        </main>
      </div>
    </div>
  );
}
