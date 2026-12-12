// Static page served by proxy.ts while the storefront is closed. It cannot use React,
// next/font or CSS modules, so it only references public assets the proxy lets through
// (/fonts, /brand, /vintage-frame, /envelope-textures images).
const css = String.raw`
@font-face{font-family:"Be Vietnam Pro";font-weight:400;font-display:swap;src:url(/fonts/be-vietnam-pro/400-vi.woff2) format("woff2");unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}
@font-face{font-family:"Be Vietnam Pro";font-weight:400;font-display:swap;src:url(/fonts/be-vietnam-pro/400-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Be Vietnam Pro";font-weight:600;font-display:swap;src:url(/fonts/be-vietnam-pro/600-vi.woff2) format("woff2");unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}
@font-face{font-family:"Be Vietnam Pro";font-weight:600;font-display:swap;src:url(/fonts/be-vietnam-pro/600-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
*{box-sizing:border-box;margin:0}
html,body{min-height:100%}
body{position:relative;isolation:isolate;display:flex;flex-direction:column;min-height:100svh;padding:max(30px,env(safe-area-inset-top)) clamp(22px,5vw,90px) max(24px,env(safe-area-inset-bottom));overflow-x:hidden;color:#eadcc3;color-scheme:dark;font:14px/1.6 "Be Vietnam Pro",system-ui,sans-serif;background:radial-gradient(ellipse at 50% 42%,#7a55352b,transparent 58%),linear-gradient(125deg,#1c1510,#120d09)}
body::before{position:fixed;z-index:-2;inset:0;content:"";opacity:.04;background:url(/envelope-textures/paper-dark.webp) center/700px auto repeat;pointer-events:none}
.lotus{position:fixed;z-index:-1;left:-40px;bottom:-30px;width:min(420px,46vw);opacity:.32;pointer-events:none}
.cloud{position:fixed;z-index:-1;right:4vw;top:22vh;width:min(260px,30vw);opacity:.4;pointer-events:none}
.frame{position:fixed;z-index:3;inset:8px;border:1px solid #bda37a4d;pointer-events:none}
.corner{position:fixed;z-index:4;width:clamp(48px,5vw,72px);pointer-events:none}
.tl{top:4px;left:4px}.tr{top:4px;right:4px}.bl{bottom:4px;left:4px}.br{bottom:4px;right:4px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:flex;align-items:center;gap:10px;color:#f2e6cf;text-decoration:none}
.brand img{width:34px;height:34px;border-radius:50%}
.brand span{font:italic 600 22px/1 "Times New Roman",Times,"Noto Serif",serif;letter-spacing:-.02em}
.brand b{color:#c4553f}
.status{display:inline-flex;align-items:center;gap:8px;color:#c7a776;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}
.status i{width:7px;height:7px;border-radius:50%;background:#d0a85c;box-shadow:0 0 0 0 #d0a85c88;animation:pulse 2.2s ease-out infinite}
main{flex:1;display:grid;place-items:center;padding-block:34px}
.letter{position:relative;isolation:isolate;width:min(100%,560px);padding:34px clamp(24px,5vw,46px) 32px;border:1px solid #ccb28a;border-radius:6px;color:#2b1f15;text-align:center;background:radial-gradient(ellipse at 0 0,#fff7e866,transparent 62%),linear-gradient(120deg,#fff7e51a,#bd966017),#efe2c9;box-shadow:0 26px 60px #0006,inset 0 1px #fff9;animation:rise .7s cubic-bezier(.2,.7,.2,1) both}
.letter::before{position:absolute;z-index:-1;inset:9px;border:1px solid #9c754338;content:"";pointer-events:none}
.letter::after{position:absolute;z-index:-1;inset:0;content:"";opacity:.12;background:url(/envelope-textures/paper-light.webp) center/480px auto;pointer-events:none}
.stamp{position:absolute;top:-22px;right:28px;display:grid;place-items:center;width:74px;height:86px;padding:6px;background:radial-gradient(circle,#0000 2.6px,#f6ecd8 3px) -4px -4px/8px 8px;transform:rotate(5deg);filter:drop-shadow(0 6px 10px #0005)}
.stamp div{display:grid;place-items:center;width:100%;height:100%;border:1px solid #8a3b2c;background:linear-gradient(160deg,#8f3f2e,#6e2c20);color:#f6e7cc;font:italic 600 15px/1.1 "Times New Roman",Times,"Noto Serif",serif}
.stamp small{display:block;margin-top:4px;font:600 7px/1 "Be Vietnam Pro",sans-serif;letter-spacing:.14em;font-style:normal}
.postmark{position:absolute;top:22px;left:24px;display:grid;place-items:center;width:78px;height:78px;border:1.5px solid #8a3b2c66;border-radius:50%;color:#8a3b2c99;font-size:8px;font-weight:600;letter-spacing:.16em;line-height:1.5;transform:rotate(-12deg)}
.postmark::after{position:absolute;inset:6px;border:1px dashed #8a3b2c4d;border-radius:50%;content:""}
.eyebrow{display:flex;align-items:center;justify-content:center;gap:14px;padding-bottom:20px;border-bottom:1px solid #aa895f60;color:#7a3a2b;font-size:13px;font-weight:600;letter-spacing:.18em}
h1{margin-top:30px;font:400 clamp(30px,5.4vw,42px)/1.2 "Times New Roman",Times,"Noto Serif",serif;letter-spacing:-.03em;color:#2b1f15}
h1 em{color:#7a3a2b}
.lead{max-width:400px;margin:12px auto 0;color:#6d5a46;font-size:14px;line-height:1.8}
.open{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px}
.open span{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid #a98a6166;border-radius:999px;background:#fff8ea80;color:#4e3828;font-size:12px;font-weight:600}
.open span::before{width:6px;height:6px;border-radius:50%;background:#4f7a4a;content:""}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:28px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 16px;border-radius:4px;font-size:14px;font-weight:600;text-decoration:none;transition:transform .15s,background .15s}
.btn:hover{transform:translateY(-1px)}
.btn:focus-visible{outline:2px solid #7a3a2b;outline-offset:3px}
.primary{background:#7e3b2d;color:#f8ecd6;box-shadow:inset 0 1px #ffffff26,0 6px 14px #5a231833}
.primary:hover{background:#6c3125}
.ghost{border:1px solid #a98a61;background:#fff8ea99;color:#4e3828}
.ghost:hover{background:#fff8ea}
.sign{margin-top:26px;padding-top:18px;border-top:1px dashed #aa895f80;color:#8a755f;font:italic 15px/1.5 "Times New Roman",Times,"Noto Serif",serif}
footer{display:flex;justify-content:space-between;gap:16px;color:#9c8a72;font-size:11px}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pulse{70%{box-shadow:0 0 0 8px #d0a85c00}100%{box-shadow:0 0 0 0 #d0a85c00}}
@media (max-width:560px){
 .postmark{display:none}
 .stamp{top:-18px;right:18px;width:60px;height:70px}
 .stamp div{font-size:12px}
 .eyebrow{font-size:11px;gap:10px;padding-right:46px;padding-left:46px}
 .actions{grid-template-columns:1fr}
 .status span{display:none}
 footer span+span{display:none}
 footer{justify-content:center}
}
@media (prefers-reduced-motion:reduce){.letter,.status i{animation:none}}
`;

export const storefrontMaintenanceHtml = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#16100b"><title>Đang bảo trì · acc re</title><link rel="icon" href="/favicon.ico"><style>${css}</style></head><body>
<img class="lotus" src="/brand/login-art/lotus-engraving-v1.webp" alt="" aria-hidden="true">
<img class="cloud" src="/brand/login-art/cloud-ornament-v1.webp" alt="" aria-hidden="true">
<div class="frame" aria-hidden="true"></div>
<img class="corner tl" src="/vintage-frame/corner-tl.png" alt="" aria-hidden="true"><img class="corner tr" src="/vintage-frame/corner-tr.png" alt="" aria-hidden="true"><img class="corner bl" src="/vintage-frame/corner-bl.png" alt="" aria-hidden="true"><img class="corner br" src="/vintage-frame/corner-br.png" alt="" aria-hidden="true">
<header class="top"><a class="brand" href="/" aria-label="acc re"><img src="/brand/acc-re-logo.png" alt=""><span>acc re<b>.</b></span></a></header>
<main><article class="letter">
<div class="postmark" aria-hidden="true">ACC RE</div>
<div class="stamp" aria-hidden="true"><div><span>acc re</span></div></div>
<p class="eyebrow"><span aria-hidden="true">✦</span>ĐANG BẢO TRÌ<span aria-hidden="true">✦</span></p>
<h1>Sẽ sớm <em>trở lại.</em></h1>
<p class="lead">Vẫn đăng nhập và lấy OTP bình thường.</p>
<div class="actions"><a class="btn primary" href="/login">Đăng nhập</a><a class="btn ghost" href="/otp">Lấy OTP</a></div>
</article></main>

</body></html>`;
