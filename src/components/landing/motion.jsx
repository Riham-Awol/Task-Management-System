"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Tilts its child in 3D toward the pointer. Static when reduced motion is on. */
export function Tilt({ children, className, max = 10, base = { x: 0, y: 0 }, style }) {
  const ref = useRef(null);
  const frame = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        el.style.setProperty("--rx", `${base.x - py * max}deg`);
        el.style.setProperty("--ry", `${base.y + px * max}deg`);
      });
    };
    const onLeave = () => {
      el.style.setProperty("--rx", `${base.x}deg`);
      el.style.setProperty("--ry", `${base.y}deg`);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave); cancelAnimationFrame(frame.current); };
  }, [max, base.x, base.y]);
  return (
    <div ref={ref} className={cn("[perspective:1400px]", className)} style={{ "--rx": `${base.x}deg`, "--ry": `${base.y}deg`, ...style }}>
      <div className="h-full w-full transition-transform duration-300 ease-out [transform-style:preserve-3d]" style={{ transform: "rotateX(var(--rx)) rotateY(var(--ry))" }}>
        {children}
      </div>
    </div>
  );
}

/** Fades and lifts content in when it scrolls into view. */
export function Reveal({ children, className, delay = 0, as: Tag = "div" }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion() || !("IntersectionObserver" in window)) { setVisible(true); return; }
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={cn("lp-reveal", visible && "is-visible", className)} style={{ transitionDelay: `${delay}ms` }}>{children}</Tag>;
}

/** Header that turns into a frosted bar once the page scrolls. */
export function StickyNav({ children }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-all duration-300", scrolled ? "bg-[#0e1a2b]/95 shadow-lg shadow-black/20 backdrop-blur-xl" : "bg-transparent")}>
      {children}
    </header>
  );
}
