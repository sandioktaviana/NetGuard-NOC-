import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Orbit, Rocket, ShieldCheck, User } from 'lucide-react';
import { LoginSpaceScene } from './three/LoginSpaceScene';

interface LoginLandingProps {
  onLoginSuccess: (operatorId: string) => void;
}

export function LoginLanding({ onLoginSuccess }: LoginLandingProps) {
  const [operatorId, setOperatorId] = useState('NOC-OP-01');
  const [password, setPassword] = useState('nocguard2026');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLaunching) return;
    const cleanId = operatorId.trim();
    if (!cleanId) {
      setError('ID Operator wajib diisi.');
      return;
    }
    if (password.trim().length < 4) {
      setError('Kata sandi minimal 4 karakter.');
      return;
    }
    setError(null);
    setIsLaunching(true);
  };

  const handleComplete = () => {
    onLoginSuccess(operatorId.trim() || 'NOC-OP-01');
  };

  return (
    <div className="relative min-h-screen bg-[#05030A] text-slate-100 overflow-hidden flex flex-col justify-between">
      {/* Interactive 3D Outer-Space Globe, Satellite, Cyber Wave & Rocket Warp Scene */}
      <LoginSpaceScene isLaunching={isLaunching} onLaunchComplete={handleComplete} />

      {/* Top Cosmic Navigation Bar */}
      <header
        className={`relative z-10 w-full max-w-[1380px] mx-auto px-5 sm:px-10 pt-6 flex items-center justify-between gap-4 transition-opacity duration-500 ${
          isLaunching ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/40 bg-[#0D081D]">
            <Orbit className="h-5 w-5 text-cyan-400" />
          </div>
          <div className="leading-tight">
            <div className="text-xs font-bold tracking-[0.2em] text-white">NETGUARD NOC</div>
            <div className="text-[10px] tracking-[0.14em] text-cyan-300/80 uppercase">
              Space Telemetry Wall
            </div>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-[11px] font-semibold tracking-[0.16em] text-slate-300 uppercase">
          <span className="text-cyan-300">PING REAL-TIME</span>
          <span>AUTO-LAPOR CS</span>
          <span>TIKET TEKNISI</span>
          <span>PETA 3D ORBIT</span>
        </nav>

        <button
          type="button"
          onClick={() => {
            const input = document.getElementById('noc-operator-id');
            input?.focus();
          }}
          className="inline-flex items-center gap-2.5 rounded-full border border-[#3B2A6E] bg-[#0B0718] pl-4 pr-1.5 py-1.5 text-[11px] font-semibold tracking-wider text-white uppercase hover:border-cyan-400/60 transition-colors"
        >
          <span>AKSES OPERATOR</span>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#05030A]">
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </header>

      {/* Main Hero & Login Form */}
      <main
        id="top"
        className={`relative z-10 flex-1 w-full max-w-[1380px] mx-auto px-5 sm:px-10 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center transition-all duration-500 ${
          isLaunching ? 'opacity-0 scale-95 pointer-events-none' : 'opacity-100 scale-100'
        }`}
      >
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              Pantau Ping &amp; Lapor Gangguan{' '}
              <span className="block font-light text-slate-200 mt-1">
                Dalam Hitungan Detik
              </span>
            </h1>
            <p className="max-w-lg text-xs sm:text-sm text-slate-300 leading-relaxed">
              Pusat komando jaringan internet real-time berbasis topologi luar angkasa 3D.
              Deteksi lonjakan ping, kabel putus (LOS), dan kirim laporan proaktif ke CS
              sebelum pelanggan melapor.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="max-w-md rounded-2xl border border-[#2E2157] bg-[#0B0718]/92 p-5 sm:p-6 shadow-[0_20px_70px_rgba(217,70,239,0.16)] space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#241A47] pb-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-cyan-400" />
                <span>Otentikasi Operator NOC</span>
              </div>
              <span className="font-mono text-[10px] text-fuchsia-300">PORTAL 3D</span>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="noc-operator-id"
                  className="block text-[11px] font-medium text-slate-300 mb-1.5"
                >
                  ID Operator
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-cyan-400" />
                  <input
                    id="noc-operator-id"
                    type="text"
                    value={operatorId}
                    onChange={(e) => setOperatorId(e.target.value)}
                    placeholder="NOC-OP-01"
                    className="w-full rounded-xl border border-[#32235C] bg-[#060311] py-2.5 pl-10 pr-3 text-xs font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="noc-operator-pass"
                  className="block text-[11px] font-medium text-slate-300 mb-1.5"
                >
                  Kata Sandi Akses
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fuchsia-400" />
                  <input
                    id="noc-operator-pass"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-xl border border-[#32235C] bg-[#060311] py-2.5 pl-10 pr-10 text-xs font-mono text-white placeholder:text-slate-500 focus:border-fuchsia-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-cyan-300"
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-1 flex items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-[#EC4899] via-[#D946EF] to-[#9333EA] pl-5 pr-2 py-2 text-xs font-bold tracking-wider text-white uppercase shadow-[0_0_28px_rgba(217,70,239,0.5)] hover:brightness-110 transition-all"
              >
                <span>Masuk Dasbor NOC</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#6B21A8]">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* Right spacer allowing clear view of the interactive 3D Cyber Planet, Satellite & Rocket */}
        <div className="hidden lg:block lg:col-span-6 h-[420px] pointer-events-none" />
      </main>

      {/* Bottom Cosmic Telemetry Strip */}
      <footer
        className={`relative z-10 w-full max-w-[1380px] mx-auto px-5 sm:px-10 pr-20 sm:pr-48 pb-6 flex flex-wrap items-center justify-between gap-4 text-[11px] text-slate-400 transition-opacity duration-500 ${
          isLaunching ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-5 font-mono">
          <span className="text-cyan-300">SSE STREAM · 2 DETIK</span>
          <span className="text-fuchsia-300">AUTO-CS PROAKTIF</span>
        </div>
        <div className="font-mono text-slate-400">
          NetGuard NOC 3D Space Command Center
        </div>
      </footer>

      {/* Launch Hyperspace HUD Overlay while 3D Rocket flies inward into the Dashboard */}
      {isLaunching && (
        <div className="fixed inset-x-0 bottom-10 z-20 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-cyan-400/50 bg-[#0B0718]/92 px-5 py-2.5 text-xs font-semibold tracking-wider text-cyan-300 uppercase shadow-[0_0_30px_rgba(34,211,238,0.28)]">
            <Rocket className="h-4 w-4 text-fuchsia-400" />
            <span>Meluncur Ke Pusat Komando 3D NOC...</span>
          </div>
          <button
            type="button"
            onClick={handleComplete}
            className="text-[11px] font-medium text-slate-300 hover:text-white underline underline-offset-4"
          >
            Lewati Animasi →
          </button>
        </div>
      )}
    </div>
  );
}
