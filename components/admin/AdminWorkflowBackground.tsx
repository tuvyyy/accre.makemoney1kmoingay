"use client";

import { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  color: string;
}

export function AdminWorkflowBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const mouse = { x: -1000, y: -1000, radius: 160 };

    const colors = [
      "rgba(16, 185, 129,", // Emerald
      "rgba(56, 189, 248,", // Sky Cyan
      "rgba(213, 176, 120,", // Champagne Gold
      "rgba(243, 233, 214,", // Warm White
    ];

    // Determine particle count based on screen area
    const particleCount = Math.min(85, Math.floor((width * height) / 16000));
    const particles: Particle[] = [];

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.6,
        radius: Math.random() * 1.8 + 1,
        baseAlpha: Math.random() * 0.5 + 0.3,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };

    const handleMouseLeave = () => {
      mouse.x = -1000;
      mouse.y = -1000;
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseleave", handleMouseLeave);

    const maxLineDistance = 130;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Draw particle connections
      for (let i = 0; i < particles.length; i++) {
        const p1 = particles[i];

        // Move particles
        p1.x += p1.vx;
        p1.y += p1.vy;

        if (p1.x < 0) p1.x = width;
        else if (p1.x > width) p1.x = 0;
        if (p1.y < 0) p1.y = height;
        else if (p1.y > height) p1.y = 0;

        // Interactive mouse connection
        const dxMouse = mouse.x - p1.x;
        const dyMouse = mouse.y - p1.y;
        const distMouse = Math.sqrt(dxMouse * dxMouse + dyMouse * dyMouse);
        if (distMouse < mouse.radius) {
          const force = (1 - distMouse / mouse.radius) * 0.4;
          p1.x -= dxMouse * force * 0.03;
          p1.y -= dyMouse * force * 0.03;

          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = `rgba(16, 185, 129, ${0.35 * (1 - distMouse / mouse.radius)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Draw node-to-node connecting wires
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < maxLineDistance) {
            const alpha = (1 - dist / maxLineDistance) * 0.22;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(148, 163, 184, ${alpha})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }

        // Draw particle dot
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, p1.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${p1.color}${p1.baseAlpha})`;
        ctx.shadowColor = `${p1.color}0.8)`;
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* 1. Deep luxury space base */}
      <div className="absolute inset-0 bg-[#050811]" />

      {/* 2. Fluid morphing Aurora glow spheres (Pure visual luxury, zero text) */}
      <div
        className="aurora-blob-1 absolute -left-20 -top-20 h-[480px] w-[480px] rounded-full bg-gradient-to-br from-emerald-500/25 to-teal-500/10 blur-[100px]"
      />
      <div
        className="aurora-blob-2 absolute -right-20 top-1/4 h-[520px] w-[520px] rounded-full bg-gradient-to-br from-sky-500/20 to-indigo-600/15 blur-[120px]"
      />
      <div
        className="aurora-blob-3 absolute bottom-[-10%] left-1/3 h-[450px] w-[450px] rounded-full bg-gradient-to-br from-[#d5b078]/15 to-emerald-500/10 blur-[110px]"
      />

      {/* 3. Subtle matrix grid */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)
          `,
          backgroundSize: "48px 48px",
        }}
      />

      {/* 4. Interactive Neural Constellation Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-80" />

      {/* 5. Center vignette to frame the card */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,#050811_90%)]" />

      {/* Scoped CSS animation for breathing aurora orbs */}
      <style jsx>{`
        .aurora-blob-1 {
          animation: floatAurora1 18s ease-in-out infinite alternate;
        }
        .aurora-blob-2 {
          animation: floatAurora2 22s ease-in-out infinite alternate;
        }
        .aurora-blob-3 {
          animation: floatAurora3 20s ease-in-out infinite alternate;
        }

        @keyframes floatAurora1 {
          0% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          100% {
            transform: translate3d(120px, 80px, 0) scale(1.18);
          }
        }

        @keyframes floatAurora2 {
          0% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          100% {
            transform: translate3d(-100px, 120px, 0) scale(1.12);
          }
        }

        @keyframes floatAurora3 {
          0% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          100% {
            transform: translate3d(80px, -90px, 0) scale(1.25);
          }
        }
      `}</style>
    </div>
  );
}
