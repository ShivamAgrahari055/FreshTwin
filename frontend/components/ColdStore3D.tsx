"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { FlaskConical, TrendingUp, Radio } from "lucide-react";

interface Props {
  avgTempC: number;
  totalBatches: number;
  totalWeightKg: number;
  highRiskBatches: number;
  valueAtRiskInr: number;
  marketValueInr: number;
}

export default function ColdStore3D({
  avgTempC,
  totalBatches,
  totalWeightKg,
  highRiskBatches,
  valueAtRiskInr,
  marketValueInr,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglOk, setWebglOk] = useState(true);

  const isAlert = highRiskBatches > 0 || avgTempC > 14.5;
  const accentHex = isAlert ? 0xf59e0b : 0x10b981;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglOk(false);
      return;
    }

    const w = el.clientWidth || 460;
    const h = el.clientHeight || 280;
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(4.8, 3.6, 5.4);
    camera.lookAt(0, 0.4, 0);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);
    const coolLight = new THREE.PointLight(accentHex, 2.2, 12);
    coolLight.position.set(0, 2.2, 0);
    scene.add(coolLight);

    const root = new THREE.Group();
    scene.add(root);

    // Cold room base & translucent enclosure
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.12, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x0f2440, metalness: 0.4, roughness: 0.5 })
    );
    floor.position.y = -0.6;
    root.add(floor);

    const grid = new THREE.GridHelper(4.0, 10, accentHex, 0x334155);
    grid.position.y = -0.53;
    root.add(grid);

    const chamberGeo = new THREE.BoxGeometry(4.0, 2.3, 3.0);
    const chamberEdges = new THREE.EdgesGeometry(chamberGeo);
    const chamberWire = new THREE.LineSegments(
      chamberEdges,
      new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.65 })
    );
    chamberWire.position.y = 0.6;
    root.add(chamberWire);

    const glassWall = new THREE.Mesh(
      chamberGeo,
      new THREE.MeshStandardMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.06,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    glassWall.position.y = 0.6;
    root.add(glassWall);

    // Cooling evaporator unit on back wall
    const evap = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.45, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.6, roughness: 0.3 })
    );
    evap.position.set(0, 1.35, -1.25);
    root.add(evap);

    // Stacked mango crates with golden-amber mangoes
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const mangoMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.1 });
    const cratePositions = [
      [-1.0, -0.32, -0.4],
      [0.0, -0.32, -0.4],
      [1.0, -0.32, -0.4],
      [-0.5, -0.32, 0.6],
      [0.5, -0.32, 0.6],
      [0.0, 0.14, -0.4],
    ];
    cratePositions.forEach(([cx, cy, cz]) => {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.36, 0.68), crateMat);
      crate.position.set(cx, cy, cz);
      root.add(crate);

      for (let mx = -0.22; mx <= 0.22; mx += 0.22) {
        const mango = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), mangoMat);
        mango.scale.set(1.25, 0.9, 0.95);
        mango.position.set(cx + mx, cy + 0.2, cz);
        root.add(mango);
      }
    });

    // Cold-air particles flowing from evaporator
    const count = 90;
    const pGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 3.6;
      positions[i * 3 + 1] = Math.random() * 2.0 - 0.3;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2.6;
    }
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: isAlert ? 0xfbbf24 : 0x67e8f9, size: 0.055, transparent: true, opacity: 0.85 })
    );
    root.add(particles);

    // Interactive drag to rotate
    let dragging = false;
    let prevX = 0;
    let targetRotY = 0.35;
    const onDown = (e: PointerEvent) => { dragging = true; prevX = e.clientX; };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      targetRotY += (e.clientX - prevX) * 0.008;
      prevX = e.clientX;
    };
    const onUp = () => { dragging = false; };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      if (!dragging) targetRotY += 0.0035;
      root.rotation.y += (targetRotY - root.rotation.y) * 0.08;

      const posAttr = pGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let z = posAttr.getZ(i) + 0.015;
        if (z > 1.35) z = -1.3;
        posAttr.setZ(i, z);
      }
      posAttr.needsUpdate = true;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 460;
      const nh = el.clientHeight || 280;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [accentHex, isAlert]);

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1b33] via-[#0f2440] to-[#0b3b36] p-6 text-white shadow-lg ring-1 ring-white/10">
      <div className="grid items-center gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30">
            <span className={`h-2 w-2 rounded-full ${isAlert ? "bg-amber-400 animate-pulse" : "bg-emerald-400"}`} />
            Live 3D Cold-Chain Digital Twin · Malihabad ODOP
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Simulate before you store. <span className="text-emerald-300">Predict before you spoil.</span>
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-slate-300">
            Physics-informed heat transfer &amp; Arrhenius quality intelligence for Uttar Pradesh cold storages—combining SciPy ODE simulation, ICAR-CISH envelopes, Open-Meteo weather, and AGMARKNET mandi pricing.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/10">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Avg Chamber</p>
              <p className="text-lg font-bold text-emerald-300">{avgTempC.toFixed(1)} °C</p>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/10">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Stored Stock</p>
              <p className="text-lg font-bold">{totalBatches} · {(totalWeightKg / 1000).toFixed(1)}t</p>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/10">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">ODOP Protected</p>
              <p className="text-lg font-bold text-amber-300">₹{Math.round(marketValueInr - valueAtRiskInr).toLocaleString()}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <Link href="/predictions" className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400">
              <TrendingUp className="h-4 w-4" /> Situation Advisor
            </Link>
            <Link href="/twin" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/20">
              <FlaskConical className="h-4 w-4" /> Twin Lab
            </Link>
            <Link href="/iot" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/20">
              <Radio className="h-4 w-4" /> Virtual IoT
            </Link>
          </div>
        </div>

        <div className="relative flex flex-col items-center">
          {webglOk ? (
            <div ref={mountRef} className="h-64 w-full cursor-grab active:cursor-grabbing sm:h-72" title="Drag to rotate 3D cold-storage chamber" />
          ) : (
            <div className="flex h-64 w-full items-center justify-center rounded-2xl bg-white/5 text-xs text-slate-300">
              3D Cold-Storage Twin (WebGL preview unavailable in this browser)
            </div>
          )}
          <span className="mt-1 text-[11px] text-slate-400">
            Interactive 3D Twin (Three.js) — drag to rotate · glow reflects chamber thermal status
          </span>
        </div>
      </div>
    </section>
  );
}
