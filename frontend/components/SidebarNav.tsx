"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Package, FlaskConical, Radio, TrendingUp,
  BellRing, Zap, Truck, BotMessageSquare, Settings,
} from "lucide-react";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/batches", label: "Batch Management", icon: Package },
  { href: "/twin", label: "Digital Twin", icon: FlaskConical },
  { href: "/iot", label: "Virtual IoT", icon: Radio },
  { href: "/predictions", label: "Predictions", icon: TrendingUp },
  { href: "/alerts", label: "Anomaly Monitoring", icon: BellRing },
  { href: "/energy", label: "Energy Optimization", icon: Zap },
  { href: "/dispatch", label: "Smart Dispatch", icon: Truck },
  { href: "/copilot", label: "AI Copilot", icon: BotMessageSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function SidebarNav({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  if (mobile) {
    return (
      <nav className="flex gap-1.5 overflow-x-auto bg-[#0f2440] px-3 py-2 md:hidden">
        {NAV.map((n) => {
          const active = pathname === n.href;
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav className="flex-1 space-y-1 px-3 overflow-y-auto">
      {NAV.map((n) => {
        const active = pathname === n.href;
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-emerald-500/20 text-emerald-300 shadow-sm ring-1 ring-emerald-400/30"
                : "text-slate-200 hover:bg-white/10 hover:text-white"
            }`}
          >
            <n.icon className={`h-4 w-4 shrink-0 ${active ? "text-emerald-300" : "text-slate-400"}`} />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
