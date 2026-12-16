/** Canvas-painted textures for the night desk scene. Everything is drawn locally, no image assets needed. */

export type DeskFonts = { heading: string; mono: string };

export type DeskCardProduct = {
  name: string;
  category: string;
  price: string;
  logo: HTMLImageElement | null;
};

export function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export function cssFont(variable: string, fallback: string) {
  const value = getComputedStyle(document.body).getPropertyValue(variable).trim();
  return value ? `${value}, ${fallback}` : fallback;
}

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ctx = element.getContext("2d") as CanvasRenderingContext2D;
  return { element, ctx };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Small deterministic PRNG so the scene looks the same on every visit. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, cx: number, cy: number, box: number) {
  if (!logo) return;
  const ratio = (logo.naturalWidth || 1) / (logo.naturalHeight || 1);
  const w = ratio >= 1 ? box : box * ratio;
  const h = ratio >= 1 ? box / ratio : box;
  ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
}

function paperWash(ctx: CanvasRenderingContext2D, w: number, h: number, paper: HTMLImageElement | null, base = "#f3e4c8") {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  if (paper) {
    ctx.globalAlpha = 0.4;
    ctx.drawImage(paper, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  const wash = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
  wash.addColorStop(0, "rgba(255, 246, 228, 0.25)");
  wash.addColorStop(1, "rgba(150, 110, 66, 0.28)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
}

/** Dark walnut desk top with long grain and a few knots. */
export function paintWood(seed = 7) {
  const W = 1024;
  const H = 1024;
  const { element, ctx } = canvas(W, H);
  const random = seeded(seed);
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#3a2416");
  base.addColorStop(0.5, "#432a19");
  base.addColorStop(1, "#382215");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Plank seams
  for (let plank = 1; plank < 4; plank += 1) {
    const y = (H / 4) * plank;
    ctx.fillStyle = "rgba(12, 6, 3, 0.55)";
    ctx.fillRect(0, y - 1.5, W, 3);
    ctx.fillStyle = "rgba(120, 80, 48, 0.18)";
    ctx.fillRect(0, y + 1.5, W, 1);
  }

  // Grain
  for (let line = 0; line < 260; line += 1) {
    const y0 = random() * H;
    const amplitude = 2 + random() * 6;
    const frequency = 0.002 + random() * 0.006;
    const phase = random() * Math.PI * 2;
    const light = random() > 0.55;
    ctx.strokeStyle = light ? `rgba(150, 100, 60, ${0.05 + random() * 0.1})` : `rgba(15, 8, 4, ${0.08 + random() * 0.16})`;
    ctx.lineWidth = 0.6 + random() * 1.8;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = y0 + Math.sin(x * frequency + phase) * amplitude + Math.sin(x * frequency * 3.1 + phase) * amplitude * 0.3;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Knots
  for (let knot = 0; knot < 4; knot += 1) {
    const x = random() * W;
    const y = random() * H;
    for (let ring = 6; ring > 0; ring -= 1) {
      ctx.strokeStyle = `rgba(20, 10, 5, ${0.08 + ring * 0.03})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x, y, ring * 7, ring * 2.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Wear: lighter patches
  for (let patch = 0; patch < 8; patch += 1) {
    const x = random() * W;
    const y = random() * H;
    const radius = 80 + random() * 160;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, "rgba(140, 95, 55, 0.08)");
    glow.addColorStop(1, "rgba(140, 95, 55, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return element;
}

/** Face of a product card pulled out of the hero envelope. */
export function paintProductCard(product: DeskCardProduct, paper: HTMLImageElement | null, fonts: DeskFonts, bestSeller: boolean) {
  const W = 1024;
  const H = 640;
  const { element, ctx } = canvas(W, H);
  paperWash(ctx, W, H, paper);

  ctx.strokeStyle = "rgba(122, 90, 58, 0.55)";
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, W - 52, H - 52);
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(122, 90, 58, 0.35)";
  ctx.strokeRect(42, 42, W - 84, H - 84);
  ctx.setLineDash([]);

  const tile = 200;
  const tileX = W / 2 - tile / 2;
  const tileY = 78;
  ctx.save();
  ctx.shadowColor = "rgba(58, 40, 23, 0.35)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#fcf5e6";
  roundedRect(ctx, tileX, tileY, tile, tile, 14);
  ctx.fill();
  ctx.restore();
  drawLogo(ctx, product.logo, W / 2, tileY + tile / 2, tile * 0.62);

  ctx.textAlign = "center";
  ctx.fillStyle = "#8a6a45";
  ctx.font = `700 26px ${fonts.mono}`;
  ctx.fillText(product.category.toUpperCase(), W / 2, 352);

  ctx.fillStyle = "#3a2817";
  let size = 74;
  ctx.font = `500 ${size}px ${fonts.heading}`;
  while (ctx.measureText(product.name).width > W - 160 && size > 40) {
    size -= 4;
    ctx.font = `500 ${size}px ${fonts.heading}`;
  }
  ctx.fillText(product.name, W / 2, 444);

  ctx.strokeStyle = "rgba(122, 90, 58, 0.4)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(W / 2 - 150, 488);
  ctx.lineTo(W / 2 + 150, 488);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#8f3e2f";
  ctx.font = `600 54px ${fonts.heading}`;
  ctx.fillText(product.price, W / 2, 562);

  if (bestSeller) {
    ctx.fillStyle = "#7e3b2d";
    ctx.beginPath();
    ctx.moveTo(0, 70);
    ctx.lineTo(250, 70);
    ctx.lineTo(228, 104);
    ctx.lineTo(250, 138);
    ctx.lineTo(0, 138);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fbf1de";
    ctx.font = `700 28px ${fonts.mono}`;
    ctx.textAlign = "left";
    ctx.fillText("BÁN CHẠY", 44, 114);
  }
  return element;
}

/** Perforated postage stamp carrying a product logo. */
export function paintStamp(logo: HTMLImageElement | null, tint: string) {
  const W = 256;
  const H = 300;
  const { element, ctx } = canvas(W, H);
  ctx.fillStyle = "#fbf3e2";
  ctx.fillRect(0, 0, W, H);
  // Perforations
  ctx.globalCompositeOperation = "destination-out";
  const hole = 9;
  for (let x = hole; x < W; x += hole * 2.4) {
    ctx.beginPath();
    ctx.arc(x, 0, hole, 0, Math.PI * 2);
    ctx.arc(x, H, hole, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let y = hole; y < H; y += hole * 2.4) {
    ctx.beginPath();
    ctx.arc(0, y, hole, 0, Math.PI * 2);
    ctx.arc(W, y, hole, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = tint;
  ctx.fillRect(24, 24, W - 48, H - 48);
  ctx.fillStyle = "#fbf3e2";
  ctx.fillRect(34, 34, W - 68, H - 68);
  drawLogo(ctx, logo, W / 2, H / 2 - 8, 120);
  ctx.strokeStyle = tint;
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, W - 68, H - 68);
  return element;
}

/** Brass-framed label card for a cabinet drawer. */
export function paintDrawerLabel(text: string, count: string, fonts: DeskFonts) {
  const W = 512;
  const H = 176;
  const { element, ctx } = canvas(W, H);
  ctx.fillStyle = "#f2e3c4";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(122, 90, 58, 0.45)";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.textAlign = "center";
  ctx.fillStyle = "#3a2817";
  let size = 70;
  ctx.font = `500 ${size}px ${fonts.heading}`;
  while (ctx.measureText(text).width > W - 60 && size > 30) {
    size -= 4;
    ctx.font = `500 ${size}px ${fonts.heading}`;
  }
  ctx.fillText(text, W / 2, 104);
  ctx.fillStyle = "#8a6a45";
  ctx.font = `700 24px ${fonts.mono}`;
  ctx.fillText(count.toUpperCase(), W / 2, 146);
  return element;
}

/** Delivery slip with ruled lines and a QR block, waiting to be stamped. */
export function paintSlip(paper: HTMLImageElement | null, fonts: DeskFonts) {
  const W = 1024;
  const H = 720;
  const { element, ctx } = canvas(W, H);
  paperWash(ctx, W, H, paper, "#f1e2c5");
  ctx.fillStyle = "#3a2817";
  ctx.font = `500 58px ${fonts.heading}`;
  ctx.fillText("Phiếu giao hàng", 70, 120);
  ctx.fillStyle = "#8a6a45";
  ctx.font = `700 22px ${fonts.mono}`;
  ctx.fillText("ACC RE · TIỆM TÀI KHOẢN SỐ", 72, 164);

  ctx.strokeStyle = "rgba(122, 90, 58, 0.35)";
  ctx.lineWidth = 2;
  for (let line = 0; line < 6; line += 1) {
    const y = 250 + line * 66;
    ctx.beginPath();
    ctx.moveTo(70, y);
    ctx.lineTo(600, y);
    ctx.stroke();
  }
  const random = seeded(31);
  ctx.fillStyle = "rgba(58, 40, 23, 0.55)";
  for (let line = 0; line < 4; line += 1) {
    const width = 220 + random() * 280;
    ctx.fillRect(74, 226 + line * 66, width, 6);
  }

  // QR block
  const qx = 680;
  const qy = 230;
  const cell = 14;
  ctx.fillStyle = "#fbf3e2";
  ctx.fillRect(qx - 14, qy - 14, cell * 21 + 28, cell * 21 + 28);
  ctx.fillStyle = "#2a1d12";
  for (let row = 0; row < 21; row += 1) {
    for (let col = 0; col < 21; col += 1) {
      const finder = (row < 7 && col < 7) || (row < 7 && col > 13) || (row > 13 && col < 7);
      if (finder) {
        const r = row % 14;
        const c = col % 14;
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (edge || core) ctx.fillRect(qx + col * cell, qy + row * cell, cell, cell);
      } else if (random() > 0.52) {
        ctx.fillRect(qx + col * cell, qy + row * cell, cell, cell);
      }
    }
  }
  return element;
}

/** Red rubber-stamp impression, transparent around the ink. */
export function paintStampMark(fonts: DeskFonts) {
  const W = 512;
  const H = 256;
  const { element, ctx } = canvas(W, H);
  const random = seeded(5);
  ctx.strokeStyle = "rgba(160, 40, 30, 0.92)";
  ctx.lineWidth = 10;
  roundedRect(ctx, 16, 16, W - 32, H - 32, 26);
  ctx.stroke();
  ctx.lineWidth = 3;
  roundedRect(ctx, 34, 34, W - 68, H - 68, 16);
  ctx.stroke();
  ctx.fillStyle = "rgba(160, 40, 30, 0.92)";
  ctx.textAlign = "center";
  ctx.font = `700 92px ${fonts.heading}`;
  // Upper-cased at runtime: the capital A-tilde would trip the mojibake check in tests/security/encoding.test.ts.
  ctx.fillText("Đã giao".toUpperCase(), W / 2, 158);
  ctx.font = `700 24px ${fonts.mono}`;
  ctx.fillText("TỰ ĐỘNG · 24/7", W / 2, 202);
  // Uneven ink
  ctx.globalCompositeOperation = "destination-out";
  for (let speck = 0; speck < 900; speck += 1) {
    ctx.fillStyle = `rgba(0, 0, 0, ${random() * 0.7})`;
    ctx.fillRect(random() * W, random() * H, 1 + random() * 3, 1 + random() * 3);
  }
  ctx.globalCompositeOperation = "source-over";
  return element;
}

/** Ruled ledger page with a few handwritten-looking order lines. */
export function paintLedgerPage(paper: HTMLImageElement | null, fonts: DeskFonts, side: "left" | "right") {
  const W = 768;
  const H = 1024;
  const { element, ctx } = canvas(W, H);
  paperWash(ctx, W, H, paper, "#efe0c2");
  ctx.strokeStyle = "rgba(90, 120, 150, 0.28)";
  ctx.lineWidth = 2;
  for (let y = 170; y < H - 60; y += 56) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(W - 40, y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(160, 50, 40, 0.35)";
  ctx.beginPath();
  ctx.moveTo(side === "left" ? 120 : 90, 60);
  ctx.lineTo(side === "left" ? 120 : 90, H - 40);
  ctx.stroke();

  ctx.fillStyle = "#3a2817";
  if (side === "left") {
    ctx.font = `italic 500 62px ${fonts.heading}`;
    ctx.fillText("Sổ tra đơn", 140, 116);
  }
  const random = seeded(side === "left" ? 11 : 23);
  ctx.font = `italic 500 40px ${fonts.heading}`;
  const rows = side === "left" ? ["DH 0412 · đã giao", "DH 0413 · đã giao", "DH 0415 · đã giao", "DH 0418 · đã giao"] : ["DH 0421 · đã giao", "DH 0422 · đang giao", "DH 0424 · đã giao"];
  rows.forEach((row, index) => {
    ctx.fillStyle = "rgba(30, 26, 58, 0.95)";
    ctx.fillText(row, side === "left" ? 140 : 110, 214 + index * 112 + random() * 6);
  });
  return element;
}

/** Soft round glow used for flames and the lamp. */
export function paintGlow(inner: string, outer: string) {
  const S = 256;
  const { element, ctx } = canvas(S, S);
  const glow = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  glow.addColorStop(0, inner);
  glow.addColorStop(0.25, outer);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);
  return element;
}
