"use client";

import { useEffect, type ReactNode } from "react";
import { GrainOverlay } from "@/components/vintage/GrainOverlay";
import { VintageBackground } from "@/components/vintage/VintageBackground";
import { VintageFrame } from "@/components/vintage/VintageFrame";

export function VintageShell({
  children,
  header,
  overlay,
}: {
  children: ReactNode;
  header: ReactNode;
  overlay?: ReactNode;
}) {
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;

    root.classList.add("customer-scroll-locked");
    body.classList.add("customer-scroll-locked");

    return () => {
      root.classList.remove("customer-scroll-locked");
      body.classList.remove("customer-scroll-locked");
    };
  }, []);

  return (
    <div className="customerViewport vintage-root">
      <VintageBackground />
      <GrainOverlay />
      <VintageFrame />

      <div className="frameWindow">
        <div className="headerSlot">{header}</div>

        <div className="scrollMask">
          <div
            className="pageScroller"
            data-scroll-owner="customer"
            id="customer-content-scroller"
          >
            <main className="customerMain">{children}</main>
          </div>
        </div>
      </div>

      <div className="customerPortalLayer">{overlay}</div>
    </div>
  );
}
