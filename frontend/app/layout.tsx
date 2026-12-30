import type { Metadata } from "next";
import { Leaf } from "lucide-react";
import { SidebarNav } from "@/components/SidebarNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "FreshTwin AI — Physics-Informed Cold-Chain Digital Twin",
  description: "Simulated agricultural cold-chain digital twin for Uttar Pradesh supply chains. SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50/40 text-slate-800 antialiased">
        <div className="flex min-h-screen">
          <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-gradient-to-b from-[#0b1b33] via-[#0f2440] to-[#0d2d3a] text-white shadow-xl md:flex">
            <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10 mb-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-md shadow-emerald-950/40">
                <Leaf className="h-5 w-5 text-white" />
              </span>
              <div>
                <p className="text-base font-extrabold tracking-tight leading-tight">FreshTwin AI</p>
                <p className="text-[11px] leading-tight text-emerald-300/90 font-medium">Cold-Chain Digital Twin</p>
              </div>
            </div>
            <SidebarNav />
            <div className="m-3 rounded-xl bg-white/5 p-3 text-[10px] leading-relaxed text-slate-300 ring-1 ring-white/10">
              <span className="font-semibold text-amber-300">SIMULATED DATA</span> — NOT CONNECTED TO PHYSICAL SENSORS. Illustrative &amp; literature-anchored parameters.
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="border-b border-amber-200/80 bg-amber-50/90 backdrop-blur-sm px-4 py-2 text-center text-[11px] font-semibold tracking-wide text-amber-800 md:text-left">
              SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS · Uttar Pradesh Cold-Chain Intelligence · AGMARKNET + ICAR-CISH + Open-Meteo
            </div>
            <SidebarNav mobile />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6">{children}</main>
            <footer className="px-6 pb-6 text-center text-[11px] text-slate-400">
              FreshTwin AI — physics-informed estimates on literature-anchored parameters. Not food-safety advice.
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
