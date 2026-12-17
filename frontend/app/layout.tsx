import type { Metadata } from "next";
import Link from "next/link";
import { LayoutDashboard, Package, FlaskConical, TrendingUp, BellRing, Zap, Truck, BotMessageSquare, Settings, Leaf } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: "FreshTwin AI — Physics-Informed Cold-Chain Digital Twin",
  description: "Simulated agricultural cold-chain digital twin for Malihabad mango supply chains. SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS.",
};

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/batches", label: "Batch Management", icon: Package },
  { href: "/twin", label: "Digital Twin", icon: FlaskConical },
  { href: "/predictions", label: "Predictions", icon: TrendingUp },
  { href: "/alerts", label: "Anomaly Monitoring", icon: BellRing },
  { href: "/energy", label: "Energy Optimization", icon: Zap },
  { href: "/dispatch", label: "Smart Dispatch", icon: Truck },
  { href: "/copilot", label: "AI Copilot", icon: BotMessageSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-100 text-slate-800 antialiased">
        <div className="flex min-h-screen">
          <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#0f2440] text-white md:flex">
            <div className="flex items-center gap-2 px-5 py-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500"><Leaf className="h-5 w-5" /></span>
              <div>
                <p className="text-base font-bold leading-tight">FreshTwin AI</p>
                <p className="text-[11px] leading-tight text-slate-300">Cold-Chain Digital Twin</p>
              </div>
            </div>
            <nav className="flex-1 space-y-1 px-3">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-white/10 hover:text-white">
                  <n.icon className="h-4 w-4 shrink-0" />{n.label}
                </Link>
              ))}
            </nav>
            <p className="px-5 py-4 text-[10px] leading-relaxed text-slate-400">
              SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS. Illustrative, unvalidated parameters.
            </p>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[11px] font-semibold tracking-wide text-amber-800 md:text-left">
              SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS · Demonstration around Malihabad, UP · No live traffic / GPS
            </div>
            {/* mobile nav */}
            <nav className="flex gap-1 overflow-x-auto bg-[#0f2440] px-3 py-2 md:hidden">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10">{n.label}</Link>
              ))}
            </nav>
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6">{children}</main>
            <footer className="px-6 pb-6 text-center text-[11px] text-slate-400">
              FreshTwin AI — physics-informed estimates on illustrative parameters. Not food-safety advice, not experimentally validated.
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
