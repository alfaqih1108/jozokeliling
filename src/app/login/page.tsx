"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  User,
} from "lucide-react";
import { JozoLogo, JozoSparkle } from "@/components/JozoLogo";

interface CaptchaData {
  challengeId: string;
  imageDataUrl: string;
  refreshSeconds: number;
}

const DEMO_ACCOUNTS = [
  { role: "Owner (Super Admin)", user: "owner", pass: "JozoOwner2026!" },
  { role: "HRD", user: "hrd", pass: "JozoHrd2026!" },
  { role: "Finance (1 Driver 1 QRIS)", user: "finance", pass: "JozoFinance2026!" },
  { role: "Kitchen (Stok Gerobak)", user: "kitchen", pass: "JozoKitchen2026!" },
  { role: "Supervisor", user: "supervisor", pass: "JozoSpv2026!" },
  { role: "Driver 1 (QRIS-JOZO-01)", user: "driver1", pass: "Driver123!" },
  { role: "Driver 2 (QRIS-JOZO-02)", user: "driver2", pass: "Driver123!" },
];

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [captchaLoading, setCaptchaLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    try {
      const res = await fetch("/api/auth/captcha", { cache: "no-store" });
      if (res.ok) {
        const data: CaptchaData = await res.json();
        setCaptcha(data);
        setSecondsLeft(data.refreshSeconds || 60);
      }
    } catch {
      // ignore transient network error
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/captcha", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CaptchaData | null) => {
        if (active && data) {
          setCaptcha(data);
          setSecondsLeft(data.refreshSeconds || 60);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Auto-refresh CAPTCHA every 1 minute ONLY while the CAPTCHA text box is empty
  useEffect(() => {
    if (captchaAnswer.trim().length > 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [captchaAnswer]);

  useEffect(() => {
    if (secondsLeft === 0 && captchaAnswer.trim().length === 0) {
      const t = setTimeout(() => {
        loadCaptcha();
      }, 0);
      return () => clearTimeout(t);
    }
  }, [secondsLeft, captchaAnswer, loadCaptcha]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          captchaId: captcha?.challengeId ?? "",
          captchaAnswer,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || "Login gagal.");
        setCaptchaAnswer("");
        await loadCaptcha();
        return;
      }

      try {
        sessionStorage.setItem("jozo_driver_greeting", "1");
      } catch {
        // ignore storage restrictions
      }

      window.location.assign(data.redirectTo || "/");
    } catch {
      setErrorMsg("Koneksi bermasalah. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  const isCaptchaTyping = captchaAnswer.trim().length > 0;

  return (
    <div className="min-h-screen bg-white jozo-grid-bg flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-white border-2 border-[#163F5B] rounded-2xl shadow-[6px_6px_0px_0px_#163F5B] p-6 sm:p-8">
        {/* Header Brand */}
        <div className="flex flex-col items-center text-center mb-6">
          <JozoLogo size="lg" />
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7F4ED] border border-[#163F5B]/20 text-xs font-bold text-[#163F5B]">
            <JozoSparkle className="w-3.5 h-3.5" color="#C22026" />
            <span>SISTEM OPERASIONAL KOPI KELILING</span>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-5 rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-semibold text-[#C22026]"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Username */}
          <div>
            <label
              htmlFor="username"
              className="block text-xs font-extrabold uppercase tracking-wider text-[#163F5B] mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <User className="w-5 h-5 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username (cth: driver1)"
                className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border-2 border-slate-300 bg-white text-[#0F293A] font-semibold focus:border-[#163F5B] focus:outline-none"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="password"
              className="block text-xs font-extrabold uppercase tracking-wider text-[#163F5B] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-5 h-5 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full min-h-[48px] pl-11 pr-12 rounded-xl border-2 border-slate-300 bg-white text-[#0F293A] font-semibold focus:border-[#163F5B] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#163F5B]"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Dynamic 60s CAPTCHA */}
          <div className="rounded-xl border-2 border-[#163F5B]/25 bg-[#F8FAFC] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#163F5B]">
                <ShieldCheck className="w-4 h-4 text-[#C22026]" />
                Verifikasi CAPTCHA
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  isCaptchaTyping
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-[#163F5B]/10 text-[#163F5B]"
                }`}
              >
                <Clock className="w-3 h-3" />
                {isCaptchaTyping ? "Timer dijeda" : `Ganti dalam ${secondsLeft}d`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 h-16 rounded-lg border-2 border-[#163F5B]/30 bg-white flex items-center justify-center overflow-hidden">
                {captcha?.imageDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={captcha.imageDataUrl}
                    alt="Kode CAPTCHA Login"
                    className="h-14 w-auto select-none"
                  />
                ) : (
                  <span className="text-xs text-slate-400 font-semibold">
                    Memuat CAPTCHA...
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCaptchaAnswer("");
                  loadCaptcha();
                }}
                disabled={captchaLoading}
                title="Muat ulang CAPTCHA"
                className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border-2 border-[#163F5B] bg-white text-[#163F5B] hover:bg-[#163F5B] hover:text-white active:scale-95 transition-all cursor-pointer"
              >
                <RefreshCw
                  className={`w-5 h-5 ${captchaLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            <input
              type="text"
              required
              value={captchaAnswer}
              onChange={(e) => setCaptchaAnswer(e.target.value.toUpperCase())}
              placeholder="Ketik 5 karakter di atas"
              maxLength={8}
              className="w-full min-h-[48px] px-4 rounded-xl border-2 border-slate-300 bg-white text-center font-mono text-lg font-extrabold tracking-[0.25em] text-[#163F5B] uppercase focus:border-[#C22026] focus:outline-none"
            />
            <p className="text-[11px] text-[#64748B]">
              CAPTCHA otomatis berganti tiap 60 detik bila kolom masih kosong.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#C22026] bg-[#C22026]/5 px-4 py-3 text-sm font-semibold text-[#C22026]"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[52px] rounded-xl bg-[#C22026] text-white font-extrabold text-base tracking-wide shadow-sm hover:bg-[#a61b20] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
          >
            {submitting ? "Memverifikasi..." : "Masuk ke Sistem"}
          </button>
        </form>

        {/* Helper Demo Accounts Switcher */}
        <div className="mt-5 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowDemo((v) => !v)}
            className="w-full min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-bold text-[#163F5B] hover:text-[#C22026] cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>
              {showDemo
                ? "Tutup Daftar Akun Demo"
                : "Lihat Akun Demo (Owner, HRD, Finance, Driver)"}
            </span>
          </button>

          {showDemo && (
            <div className="mt-3 space-y-1.5 bg-[#F7F4ED] rounded-xl p-3 border border-[#163F5B]/15">
              <p className="text-[11px] font-bold text-[#163F5B] mb-2">
                Klik salah satu untuk mengisi username & password otomatis:
              </p>
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.user}
                  type="button"
                  onClick={() => {
                    setUsername(acc.user);
                    setPassword(acc.pass);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-[#163F5B] flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="font-bold text-[#163F5B]">{acc.role}</span>
                  <span className="font-mono text-[#64748B]">{acc.user}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
