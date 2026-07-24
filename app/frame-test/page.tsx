import type { Viewport } from "next";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { FrameTestClient } from "./FrameTestClient";

export const viewport: Viewport = {
  initialScale: 1,
  viewportFit: "cover",
  width: "device-width",
};

export default function FrameTestPage() {
  return (
    <>
      <VintageFrame />
      <FrameTestClient />
    </>
  );
}
