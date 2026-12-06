// app/page.tsx
import {
  Compass,
  GraduationCap,
  ArrowUpRight,
  ShieldCheck,
  Sparkles,
  Globe,
  Camera,
  FileCheck2,
} from 'lucide-react';

export default function SolutionTeamXHub() {
  return (
    <div className="min-h-screen bg-slate-950 text-white selection:bg-indigo-500/30 relative overflow-hidden flex flex-col justify-between">
      {/* Ambient Background Glows */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-sky-600/10 rounded-full blur-3xl pointer-events-none" />

      <main className="max-w-5xl mx-auto px-6 py-20 sm:py-28 relative z-10 flex flex-col items-center justify-center flex-1 w-full">
        {/* Header / Brand Identity */}
        <div className="text-center max-w-2xl mb-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-slate-900 border border-slate-800 rounded-full text-xs font-medium text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            SolutionTeamX AI Studio
          </div>
          <h1 className="text-4xl sm:text-6xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-slate-100 via-indigo-200 to-slate-400">
            SolutionTeamX
          </h1>
          <p className="text-sm sm:text-base text-slate-400 font-medium leading-relaxed">
            Practical AI-powered web applications built for everyday decisions and learning.
          </p>
        </div>

        {/* Applications Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-4xl">
          {/* Primary Live App: AI Smart Trip Matcher */}
          <a
            href="https://travel.solutionteamx.com"
            className="group relative flex flex-col justify-between p-7 sm:p-8 bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/50 rounded-3xl transition-all hover:-translate-y-1 shadow-2xl overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-36 h-36 bg-indigo-600/10 rounded-full blur-2xl group-hover:bg-indigo-600/20 transition-colors" />

            <div>
              <div className="flex justify-between items-start mb-6">
                <div className="p-3 bg-indigo-500/10 rounded-2xl border border-indigo-500/20 text-indigo-400 group-hover:scale-110 transition-transform">
                  <Compass className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-emerald-950/60 text-emerald-300 rounded-full border border-emerald-800/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live App
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black mb-2.5 flex items-center gap-1.5 group-hover:text-indigo-300 transition-colors">
                AI Smart Trip Matcher
                <ArrowUpRight className="w-5 h-5 text-slate-500 group-hover:text-indigo-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </h2>

              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Enter your departure airport, group size, dates, and total budget to generate 3 tailored trip itineraries with flight, hotel, and daily spending breakdowns.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-800/80">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-800/70 px-2.5 py-1 rounded-full">
                <Sparkles className="w-3 h-3 text-indigo-400" /> All-In Budget Math
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 bg-slate-800/70 px-2.5 py-1 rounded-full">
                <Globe className="w-3 h-3 text-indigo-400" /> EN / 繁 / 简
              </span>
            </div>
          </a>

          {/* Upcoming App: AI Snap & Study Tutor */}
          <div className="relative flex flex-col justify-between p-7 sm:p-8 bg-slate-900/40 border border-slate-800/80 rounded-3xl overflow-hidden">
            <div>
              <div className="flex justify-between items-start mb-6">
                <div className="p-3 bg-slate-800/80 rounded-2xl border border-slate-700/60 text-slate-400">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <span className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-slate-800/90 text-slate-400 rounded-full border border-slate-700/70">
                  Coming Soon
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black mb-2.5 text-slate-200">
                AI Snap &amp; Study Tutor
              </h2>

              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                Snap a photo of any homework or exam question on mobile for step-by-step AI explanations, targeted topic drills, and custom mock exam papers.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-800/60">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 bg-slate-800/40 px-2.5 py-1 rounded-full">
                <Camera className="w-3 h-3 text-slate-500" /> Photo Explanations
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 bg-slate-800/40 px-2.5 py-1 rounded-full">
                <FileCheck2 className="w-3 h-3 text-slate-500" /> Mock Exams
              </span>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full text-center py-6 text-xs text-slate-600 border-t border-slate-900 bg-slate-950 relative z-10">
        &copy; {new Date().getFullYear()} SolutionTeamX. All rights reserved.
      </footer>
    </div>
  );
}