import React, { useEffect, useMemo, useRef, useState } from "react";

const AU = 1.495978707e11;

function fmt(value, digits = 3) {
  if (!Number.isFinite(value)) return "—";
  return Number(value).toExponential(digits);
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function buildStars(count) {
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
    const y = Math.abs((Math.sin(i * 78.233) * 24634.6345) % 1);
    const r = 0.45 + Math.abs((Math.sin(i * 31.415) * 10) % 1) * 1.35;
    const a = 0.18 + Math.abs((Math.sin(i * 19.19) * 10) % 1) * 0.45;
    stars.push({ x, y, r, a });
  }
  return stars;
}

export default function App() {
  const [G, setG] = useState(6.6743e-11);
  const [M, setM] = useState(1.989e30);
  const [r1AU, setR1AU] = useState("1.0");
  const [theta1Deg, setTheta1Deg] = useState(0);
  const [r2AU, setR2AU] = useState("1.3");
  const [theta2Deg, setTheta2Deg] = useState(90);
  const [direction, setDirection] = useState(1);
  const [dt, setDt] = useState(100000);
  const [steps, setSteps] = useState(50000);
  const [speed, setSpeed] = useState(6);
  const [zoom, setZoom] = useState("0.9");
  const [running, setRunning] = useState(false);
  const [frame, setFrame] = useState(0);

  const canvasRef = useRef(null);
  const starsRef = useRef(buildStars(120));

  const theta1 = (theta1Deg * Math.PI) / 180;
  const theta2 = (theta2Deg * Math.PI) / 180;
  const r1AUValue = Number(String(r1AU).replace(",", "."));
  const r2AUValue = Number(String(r2AU).replace(",", "."));
  const r1 = r1AUValue * AU;
  const r2 = r2AUValue * AU;

  const orbit = useMemo(() => {
    const mu = G * M;
    const nSteps = Math.max(2, Math.min(200000, Math.floor(Math.abs(steps))));
    const h = Math.abs(dt);
    const c1 = Math.cos(theta1);
    const c2 = Math.cos(theta2);
    const denom = r1 * c1 - r2 * c2;

    const zoomValue = Number(String(zoom).replace(",","."));
    if (![G, M, r1AUValue, r2AUValue, r1, r2, theta1, theta2, dt, steps, speed, zoomValue].every(Number.isFinite)) {
      return { ok: false, error: "Hay entradas no numéricas." };
    }

    if (!Number.isFinite(mu) || mu <= 0 || r1 <= 0 || r2 <= 0 || h <= 0) {
      return { ok: false, error: "G, M, r₁, r₂ y Δt deben ser positivos." };
    }

    if (Math.abs(denom) < 1e-12 * Math.max(r1, r2, 1)) {
      return { ok: false, error: "Condiciones de borde degeneradas." };
    }

    const eps = (r2 - r1) / denom;
    const p = r1 * (1 + eps * c1);

    if (!Number.isFinite(eps) || !Number.isFinite(p) || p <= 0) {
      return { ok: false, error: "No se obtuvo una órbita física con estos dos puntos." };
    }

    const lAbs = Math.sqrt(mu * p);
    const lSigned = direction * lAbs;
    const e = (mu * (eps * eps - 1)) / (2 * p);
    const vr0 = (mu * eps * Math.sin(theta1)) / lSigned;
    const omega0 = lSigned / (r1 * r1);

    function deriv(state) {
      const [r, vr] = state;
      return [vr, (lSigned * lSigned) / (r * r * r) - mu / (r * r), lSigned / (r * r)];
    }

    function rk4(state, step) {
      const k1 = deriv(state);
      const k2 = deriv(state.map((v, i) => v + 0.5 * step * k1[i]));
      const k3 = deriv(state.map((v, i) => v + 0.5 * step * k2[i]));
      const k4 = deriv(state.map((v, i) => v + step * k3[i]));
      return state.map((v, i) => v + (step / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    }

    const pts = [];
    let state = [r1, vr0, theta1];

    for (let i = 0; i < nSteps; i += 1) {
      const [r, vr, theta] = state;
      if (!Number.isFinite(r) || !Number.isFinite(vr) || !Number.isFinite(theta) || r <= 0 || Math.abs(r) > 1e13) break;

      const omega = lSigned / (r * r);
      pts.push({
        t: i * h,
        r,
        theta,
        x: r * Math.cos(theta),
        y: r * Math.sin(theta),
        vr,
        omega,
        speed: Math.sqrt(vr * vr + r * r * omega * omega),
        energy: 0.5 * (vr * vr + (lSigned * lSigned) / (r * r)) - mu / r,
      });

      state = rk4(state, h);
    }

    if (pts.length < 2) return { ok: false, error: "La integración terminó demasiado pronto." };

    let type = "Hiperbólica";
    if (Math.abs(eps) < 1e-3) type = "Circular";
    else if (Math.abs(eps) < 1) type = "Elíptica";
    else if (Math.abs(Math.abs(eps) - 1) < 1e-3) type = "Parabólica aprox.";

    return { ok: true, pts, eps, p, l: lSigned, e, vr0, omega0, type };
  }, [G, M, r1AU, r2AU, r1AUValue, r2AUValue, r1, r2, theta1, theta2, direction, dt, steps, speed, zoom]);

  useEffect(() => {
    setFrame(0);
  }, [G, M, r1AU, r2AU, theta1Deg, theta2Deg, direction, dt, steps]);

  useEffect(() => {
    if (!running || !orbit.ok) return undefined;
    const id = setInterval(() => {
      setFrame((f) => Math.min(f + Math.max(0.5, speed * 0.8), orbit.pts.length - 1));
    }, 20);
    return () => clearInterval(id);
  }, [running, orbit, speed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#07111f");
    bg.addColorStop(0.55, "#070d18");
    bg.addColorStop(1, "#02050c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (const star of starsRef.current) {
      ctx.beginPath();
      ctx.arc(star.x * w, star.y * h, star.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${star.a})`;
      ctx.fill();
    }

    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.strokeStyle = "rgba(180,210,255,0.13)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    if (!orbit.ok || orbit.pts.length < 2) return;

    const pts = orbit.pts;
    const maxAbs = Math.max(...pts.map((pnt) => Math.max(Math.abs(pnt.x), Math.abs(pnt.y))), r1, r2, 1);
    const zoomValue = Number(String(zoom).replace(",", "."));
    const scale = (0.46 * Math.min(w, h) * zoomValue) / maxAbs;
    const X = (x) => cx + x * scale;
    const Y = (y) => cy - y * scale;
    const idx = Math.min(Math.floor(frame), pts.length - 1);
    const current = pts[idx];

    ctx.save();
    for (const q of [0.25, 0.5, 0.75, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxAbs * scale * q, 0, Math.PI * 2);
      ctx.strokeStyle = q === 1 ? "rgba(120,160,220,0.11)" : "rgba(120,160,220,0.06)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(90,160,255,0.18)";
    ctx.beginPath();
    ctx.moveTo(X(pts[0].x), Y(pts[0].y));
    pts.forEach((pnt) => ctx.lineTo(X(pnt.x), Y(pnt.y)));
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const trailLength = 190;
    const start = Math.max(0, idx - trailLength);
    for (let i = start + 1; i <= idx; i += 1) {
      const a = (i - start) / trailLength;
      ctx.strokeStyle = `rgba(${Math.round(80 + 80 * a)}, ${Math.round(180 + 40 * a)}, 255, ${0.08 + 0.72 * a})`;
      ctx.lineWidth = 1.4 + 2.2 * a;
      ctx.beginPath();
      ctx.moveTo(X(pts[i - 1].x), Y(pts[i - 1].y));
      ctx.lineTo(X(pts[i].x), Y(pts[i].y));
      ctx.stroke();
    }
    ctx.restore();

    const sunGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 34);
    sunGrad.addColorStop(0, "rgba(255,245,200,1)");
    sunGrad.addColorStop(0.35, "rgba(255,205,110,0.95)");
    sunGrad.addColorStop(1, "rgba(255,180,60,0)");
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255,230,130,1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fill();

    const particleX = X(current.x);
    const particleY = Y(current.y);
    const pGrad = ctx.createRadialGradient(particleX, particleY, 0, particleX, particleY, 20);
    pGrad.addColorStop(0, "rgba(245,250,255,1)");
    pGrad.addColorStop(0.45, "rgba(150,225,255,0.95)");
    pGrad.addColorStop(1, "rgba(80,165,255,0)");
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(particleX, particleY, 20, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(230,250,255,1)";
    ctx.beginPath();
    ctx.arc(particleX, particleY, 4.8, 0, Math.PI * 2);
    ctx.fill();

    roundRect(ctx, 16, 16, 178, 112, 16);
    ctx.fillStyle = "rgba(8,15,28,0.62)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148,163,184,0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(226,232,240,0.92)";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText(`t   ${fmt(current.t, 2)}`, 30, 40);
    ctx.fillText(`r   ${fmt(current.r / AU, 2)} UA`, 30, 62);
    ctx.fillText(`|v| ${fmt(current.speed, 2)}`, 30, 84);
    ctx.fillText(`E   ${fmt(current.energy, 3)}`, 30, 106);
    ctx.fillText(`zoom ${(zoomValue * 100).toFixed(0)}`, 104, 106);
  }, [orbit, frame, zoom, r1, r2]);

  const current = orbit.ok ? orbit.pts[Math.min(Math.floor(frame), orbit.pts.length - 1)] : null;

  const page = {
    minHeight: "100vh",
    background: "radial-gradient(circle at top left, #0f1b33 0%, #020617 42%, #01030a 100%)",
    color: "#f8fafc",
    fontFamily: "Inter, ui-sans-serif, system-ui, Segoe UI, sans-serif",
  };

  const shell = {
    maxWidth: 1180,
    margin: "0 auto",
    padding: "28px 24px 42px",
  };

  const header = {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 18,
    marginBottom: 18,
  };

  const titleBox = {
    display: "grid",
    gap: 5,
  };

  const buttonRow = {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    justifyContent: "flex-end",
  };

  const primaryButton = {
    border: 0,
    borderRadius: 999,
    padding: "11px 22px",
    fontWeight: 800,
    cursor: "pointer",
    background: "linear-gradient(135deg, #38bdf8, #2563eb)",
    color: "#eff6ff",
    boxShadow: "0 14px 35px rgba(37, 99, 235, 0.28)",
  };

  const secondaryButton = {
    border: "1px solid rgba(148, 163, 184, 0.18)",
    borderRadius: 999,
    padding: "11px 22px",
    fontWeight: 750,
    cursor: "pointer",
    background: "rgba(15, 23, 42, 0.82)",
    color: "#e2e8f0",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
  };

  const glassCard = {
    border: "1px solid rgba(148, 163, 184, 0.16)",
    background: "linear-gradient(180deg, rgba(15, 23, 42, 0.78), rgba(2, 6, 23, 0.72))",
    borderRadius: 30,
    boxShadow: "0 24px 70px rgba(0, 0, 0, 0.34)",
    backdropFilter: "blur(10px)",
  };

  const canvasSection = {
    ...glassCard,
    padding: 14,
    marginBottom: 20,
  };

  const canvasFrame = {
    height: "52vh",
    minHeight: 390,
    maxHeight: 560,
    borderRadius: 24,
    overflow: "hidden",
    border: "1px solid rgba(125, 211, 252, 0.14)",
    background: "#020617",
  };

  const sectionGrid = {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 20,
    marginBottom: 20,
  };

  const fullSection = {
    ...glassCard,
    padding: 24,
  };

  const inputGrid = {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 14,
  };

  const twoInputGrid = {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: 14,
  };

  const input = {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid rgba(125, 211, 252, 0.22)",
    background: "rgba(2, 6, 23, 0.56)",
    color: "#e0f2fe",
    borderRadius: 16,
    padding: "11px 13px",
    fontSize: 14,
    outline: "none",
  };

  const label = {
    display: "grid",
    gap: 7,
    fontSize: 13,
    color: "#cbd5e1",
  };

  const statGrid = {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 14,
  };

  const stat = {
    border: "1px solid rgba(148, 163, 184, 0.14)",
    background: "rgba(2, 6, 23, 0.42)",
    borderRadius: 20,
    padding: "14px 16px",
  };

  const sectionTitle = {
    margin: "0 0 16px",
    fontSize: 20,
    letterSpacing: -0.2,
  };

  return (
    <div style={page}>
      <div style={shell}>
        <div style={header}>
          <div style={titleBox}>
            <h1 style={{ margin: 0, fontSize: 38, letterSpacing: -1.1 }}>Órbita gravitatoria en 2D</h1>
            <p style={{ margin: 0, color: "#94a3b8", fontSize: 14 }}>
              Condiciones de borde en coordenadas polares, cálculo de e y l, e integración RK4.
            </p>
          </div>
          <div style={buttonRow}>
            <button style={primaryButton} onClick={() => setRunning((v) => !v)}>{running ? "Pausa" : "Play"}</button>
            <button style={secondaryButton} onClick={() => { setRunning(false); setFrame(0); }}>Reset</button>
          </div>
        </div>

        <section style={canvasSection}>
          <div style={canvasFrame}>
            <canvas ref={canvasRef} width={1180} height={620} style={{ display: "block", width: "100%", height: "100%" }} />
          </div>
        </section>

        <div style={sectionGrid}>
          <section style={fullSection}>
            <h2 style={sectionTitle}>Condiciones de borde</h2>
            <div style={inputGrid}>
              <label style={label}>G<input style={input} value={G} onChange={(e) => setG(Number(e.target.value))} /></label>
              <label style={label}>M<input style={input} value={M} onChange={(e) => setM(Number(e.target.value))} /></label>
              <label style={label}>r₁ (UA)<input style={input} value={r1AU} onChange={(e) => setR1AU(e.target.value)} /></label>
              <label style={label}>θ₁ grados<input style={input} value={theta1Deg} onChange={(e) => setTheta1Deg(Number(e.target.value))} /></label>
              <label style={label}>r₂ (UA)<input style={input} value={r2AU} onChange={(e) => setR2AU(e.target.value)} /></label>
              <label style={label}>θ₂ grados<input style={input} value={theta2Deg} onChange={(e) => setTheta2Deg(Number(e.target.value))} /></label>
            </div>
          </section>

          <section style={fullSection}>
            <h2 style={sectionTitle}>Simulación y vista</h2>
            <div style={twoInputGrid}>
              <label style={label}>Δt<input style={input} value={dt} onChange={(e) => setDt(Number(e.target.value))} /></label>
              <label style={label}>Pasos<input style={input} value={steps} onChange={(e) => setSteps(Number(e.target.value))} /></label>
              <label style={label}>Velocidad<input style={input} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /></label>
              <label style={label}>Zoom<input style={input} value={zoom} onChange={(e) => setZoom(e.target.value)} /></label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 14 }}>
              <button style={direction === 1 ? primaryButton : secondaryButton} onClick={() => setDirection(1)}>Sentido +</button>
              <button style={direction === -1 ? primaryButton : secondaryButton} onClick={() => setDirection(-1)}>Sentido −</button>
            </div>
          </section>
        </div>

        <section style={fullSection}>
          <h2 style={sectionTitle}>Estado actual</h2>
          {orbit.ok && current ? (
            <div style={statGrid}>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>TIPO</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{orbit.type}</div></div>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>ε</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{fmt(orbit.eps, 3)}</div></div>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>l = L/m</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{fmt(orbit.l, 3)}</div></div>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>e = E/m</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{fmt(orbit.e, 3)}</div></div>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>t</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{fmt(current.t, 2)}</div></div>
              <div style={stat}><div style={{ color: "#64748b", fontSize: 11, letterSpacing: 1.5 }}>r (UA)</div><div style={{ color: "#bae6fd", fontFamily: "monospace", fontSize: 18 }}>{fmt(current.r / AU, 3)}</div></div>
            </div>
          ) : (
            <div style={{ color: "#fecaca", border: "1px solid rgba(248,113,113,0.25)", background: "rgba(127,29,29,0.25)", borderRadius: 18, padding: 14 }}>
              {orbit.error || "No se pudo construir la órbita."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
