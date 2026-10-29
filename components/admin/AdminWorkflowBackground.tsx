"use client";

import {
  ShieldCheck,
  KeyRound,
  Zap,
  Lock,
  Activity,
  Database,
} from "lucide-react";

export function AdminWorkflowBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* 1. Deep space backdrop with blueprint dot grid */}
      <div
        className="absolute inset-0 bg-[#060913] opacity-100"
        style={{
          backgroundImage: `
            radial-gradient(circle at 50% 50%, rgba(16, 185, 129, 0.08) 0%, transparent 60%),
            radial-gradient(circle at 15% 20%, rgba(56, 189, 248, 0.07) 0%, transparent 45%),
            radial-gradient(circle at 85% 80%, rgba(213, 176, 120, 0.06) 0%, transparent 50%),
            radial-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px)
          `,
          backgroundSize: "100% 100%, 100% 100%, 100% 100%, 36px 36px",
        }}
      />

      {/* 2. Vignette shadow gradient to focus on the center card */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,#060913_90%)]" />

      {/* 3. SVG Workflow Pipelines with flowing energy pulses */}
      <svg
        className="absolute inset-0 h-full w-full opacity-45"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Gradient for circuit pipelines */}
          <linearGradient id="lineGradLeft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.1" />
          </linearGradient>

          <linearGradient id="lineGradRight" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#d5b078" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.1" />
          </linearGradient>

          {/* Glow filter */}
          <filter id="pipelineGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Pipeline 1: Top-Left to Mid-Right */}
        <path
          d="M -50 180 C 250 180, 280 320, 500 320 S 800 220, 1100 220 S 1400 380, 2000 380"
          fill="none"
          stroke="url(#lineGradLeft)"
          strokeWidth="1.5"
          strokeDasharray="6 12"
          className="admin-pipe-slow"
        />

        {/* Pipeline 2: Bottom-Left to Top-Right */}
        <path
          d="M -50 680 C 260 680, 320 520, 580 520 S 880 620, 1180 620 S 1450 480, 2000 480"
          fill="none"
          stroke="url(#lineGradRight)"
          strokeWidth="1.5"
          strokeDasharray="8 14"
          className="admin-pipe-fast"
        />

        {/* Pipeline 3: Vertical-diagonal circuit connecting nodes */}
        <path
          d="M 220 -50 C 220 220, 180 380, 180 600 S 280 850, 280 1200"
          fill="none"
          stroke="rgba(56, 189, 248, 0.15)"
          strokeWidth="1"
          strokeDasharray="4 8"
          className="admin-pipe-reverse"
        />

        <path
          d="M 1250 -50 C 1250 240, 1320 420, 1320 700 S 1220 950, 1220 1200"
          fill="none"
          stroke="rgba(213, 176, 120, 0.15)"
          strokeWidth="1"
          strokeDasharray="4 8"
          className="admin-pipe-slow"
        />

        {/* Center orbital loop */}
        <ellipse
          cx="50%"
          cy="50%"
          rx="340"
          ry="220"
          fill="none"
          stroke="rgba(16, 185, 129, 0.12)"
          strokeWidth="1.2"
          strokeDasharray="6 10"
          filter="url(#pipelineGlow)"
          className="admin-pipe-orbit"
        />
      </svg>

      {/* 4. Floating Workflow Nodes around the center card */}
      <div className="absolute inset-0 hidden lg:block">
        {/* Node 1: Top-Left (API Gateway) */}
        <div
          className="absolute left-[8%] top-[14%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-1"
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <Zap size={14} className="text-emerald-400" />
          <span className="font-mono text-[11px] font-semibold text-white">API Gateway</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-mono text-emerald-400">
            200 OK
          </span>
        </div>

        {/* Node 2: Mid-Left (AES-256 Vault) */}
        <div
          className="absolute left-[5%] top-[46%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-2"
        >
          <Lock size={14} className="text-cyan-400" />
          <div className="flex flex-col">
            <span className="font-mono text-[11px] font-semibold text-white">Vault AES-256</span>
            <span className="text-[9px] text-slate-400">TOTP Secret Store</span>
          </div>
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#38bdf8]" />
        </div>

        {/* Node 3: Bottom-Left (Audit Logger) */}
        <div
          className="absolute left-[10%] bottom-[16%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-3"
        >
          <Database size={14} className="text-amber-400" />
          <span className="font-mono text-[11px] text-slate-200">
            Audit Stream: <strong className="text-amber-300">Live</strong>
          </span>
          <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
            Postgres
          </span>
        </div>

        {/* Node 4: Top-Right (Rate Limiter) */}
        <div
          className="absolute right-[8%] top-[16%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-2"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <ShieldCheck size={14} className="text-emerald-400" />
          <div className="flex flex-col">
            <span className="font-mono text-[11px] font-semibold text-white">Guard Policy</span>
            <span className="text-[9px] text-slate-400">Brute-force Shield</span>
          </div>
        </div>

        {/* Node 5: Mid-Right (2FA OTP Engine) */}
        <div
          className="absolute right-[6%] top-[48%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-1"
        >
          <KeyRound size={14} className="text-[#e2ca9c]" />
          <span className="font-mono text-[11px] font-semibold text-white">2FA Engine</span>
          <span className="rounded bg-[#d5b078]/15 px-1.5 py-0.5 text-[9px] font-mono text-[#ecd8b0]">
            RFC-6238
          </span>
        </div>

        {/* Node 6: Bottom-Right (Active Session Sentinel) */}
        <div
          className="absolute right-[11%] bottom-[15%] flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0d1424]/80 px-3.5 py-2 text-xs text-slate-300 shadow-xl backdrop-blur-md admin-node-float-3"
        >
          <Activity size={14} className="text-emerald-400 animate-pulse" />
          <span className="font-mono text-[11px] text-slate-200">
            Session Sentinel
          </span>
          <span className="flex items-center gap-1 text-[9px] font-mono text-emerald-400">
            <span className="h-1 w-1 rounded-full bg-emerald-400" />
            Armed
          </span>
        </div>
      </div>

      {/* 5. Inline scoped animations for smooth pipeline glow & floating nodes */}
      <style jsx>{`
        .admin-pipe-slow {
          animation: pipeFlow 35s linear infinite;
        }
        .admin-pipe-fast {
          animation: pipeFlow 22s linear infinite;
        }
        .admin-pipe-reverse {
          animation: pipeFlowReverse 28s linear infinite;
        }
        .admin-pipe-orbit {
          animation: pipeFlow 40s linear infinite;
        }

        @keyframes pipeFlow {
          from {
            stroke-dashoffset: 0;
          }
          to {
            stroke-dashoffset: -1000;
          }
        }

        @keyframes pipeFlowReverse {
          from {
            stroke-dashoffset: 0;
          }
          to {
            stroke-dashoffset: 1000;
          }
        }

        .admin-node-float-1 {
          animation: nodeFloat 7s ease-in-out infinite;
        }
        .admin-node-float-2 {
          animation: nodeFloat 8.5s ease-in-out 1.2s infinite;
        }
        .admin-node-float-3 {
          animation: nodeFloat 6.5s ease-in-out 2.5s infinite;
        }

        @keyframes nodeFloat {
          0%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(0, -7px, 0);
          }
        }
      `}</style>
    </div>
  );
}

