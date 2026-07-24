"use client";

import { Check, Maximize2, X } from "lucide-react";
import { useEffect, useState } from "react";

export function FrameTestClient() {
  const [modalOpen, setModalOpen] = useState(false);
  const [edgeClicks, setEdgeClicks] = useState(0);
  const [viewport, setViewport] = useState({ height: 0, width: 0 });

  useEffect(() => {
    function updateViewport() {
      setViewport({ height: window.innerHeight, width: window.innerWidth });
    }

    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  return (
    <main
      className="relative z-10 min-h-[300vh] overflow-x-clip bg-[#17130f] text-[#eadcc5]"
      style={{
        paddingBottom: "max(72px, env(safe-area-inset-bottom))",
        paddingLeft: "max(28px, env(safe-area-inset-left))",
        paddingRight: "max(28px, env(safe-area-inset-right))",
        paddingTop: "max(72px, env(safe-area-inset-top))",
      }}
    >
      <header className="sticky top-12 z-50 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 border border-[#be9c67]/50 bg-[#17130f]/95 px-4 py-3 shadow-xl">
        <div>
          <p className="font-mono text-[11px] uppercase text-[#be9c67]">Frame laboratory</p>
          <h1 className="mt-1 font-serif text-xl font-semibold sm:text-2xl">Responsive vintage frame</h1>
        </div>
        <button
          className="inline-flex min-h-10 items-center gap-2 border border-[#be9c67] bg-[#be9c67] px-4 text-sm font-semibold text-[#17130f] transition-colors hover:bg-[#eadcc5]"
          onClick={() => setModalOpen(true)}
          type="button"
        >
          <Maximize2 aria-hidden="true" size={15} />
          Mở modal
        </button>
      </header>

      <section className="mx-auto flex min-h-screen w-full max-w-5xl items-center py-24">
        <div className="max-w-3xl">
          <p className="font-mono text-xs uppercase text-[#be9c67]">01 / Fixed frame</p>
          <h2 className="mt-5 font-serif text-5xl leading-tight sm:text-7xl">
            Cuộn trang để kiểm tra khung đứng yên.
          </h2>
          <p className="mt-7 max-w-2xl text-base leading-8 text-[#cdbda5] sm:text-lg">
            Bốn corner, bốn ornament và các đường nối CSS hoạt động độc lập với
            document flow. Không asset nào bị kéo giãn hoặc đổi màu bằng filter.
          </p>
        </div>
      </section>

      <section className="mx-auto flex min-h-screen w-full max-w-5xl items-center border-y border-[#be9c67]/25 py-24">
        <div className="grid w-full gap-10 md:grid-cols-2">
          <article className="border border-[#be9c67]/45 bg-[#211b16] p-7">
            <p className="font-mono text-xs uppercase text-[#be9c67]">02 / Scroll</p>
            <h2 className="mt-4 font-serif text-3xl">Nội dung vẫn cuộn bình thường</h2>
            <p className="mt-5 leading-7 text-[#cdbda5]">
              Frame không nằm trong container cuộn và không tạo thay đổi kích thước
              tài liệu. Trang này đủ dài để kiểm tra từ hai đến ba màn hình.
            </p>
          </article>
          <article className="border border-[#be9c67]/45 bg-[#211b16] p-7">
            <p className="font-mono text-xs uppercase text-[#be9c67]">03 / Pointer</p>
            <h2 className="mt-4 font-serif text-3xl">Frame không chặn thao tác</h2>
            <p className="mt-5 leading-7 text-[#cdbda5]">
              Nút sát cạnh phải nằm dưới lớp frame về z-index nhưng vẫn nhận click
              vì toàn bộ trang trí dùng pointer-events: none.
            </p>
          </article>
        </div>
      </section>

      <section className="mx-auto flex min-h-screen w-full max-w-5xl items-center py-24">
        <div className="w-full text-center">
          <p className="font-mono text-xs uppercase text-[#be9c67]">04 / Modal layer</p>
          <h2 className="mx-auto mt-5 max-w-3xl font-serif text-4xl leading-tight sm:text-6xl">
            Modal luôn nằm phía trên frame.
          </h2>
          <button
            className="mt-8 inline-flex min-h-11 items-center gap-2 border border-[#be9c67] px-5 font-semibold text-[#eadcc5] transition-colors hover:bg-[#be9c67] hover:text-[#17130f]"
            onClick={() => setModalOpen(true)}
            type="button"
          >
            Mở lại modal kiểm tra
          </button>
        </div>
      </section>

      <button
        className="fixed right-0 top-1/2 z-10 flex min-h-12 -translate-y-1/2 items-center gap-2 border border-r-0 border-[#be9c67] bg-[#211b16] px-3 text-xs font-semibold text-[#eadcc5]"
        onClick={() => setEdgeClicks((count) => count + 1)}
        type="button"
      >
        <Check aria-hidden="true" size={14} />
        Click cạnh: {edgeClicks}
      </button>

      <output className="fixed bottom-10 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap border border-[#be9c67]/70 bg-[#17130f]/95 px-3 py-2 font-mono text-[11px] text-[#eadcc5] shadow-xl">
        Viewport {viewport.width || "-"} × {viewport.height || "-"}
      </output>

      {modalOpen ? (
        <div
          aria-label="Modal kiểm tra z-index"
          aria-modal="true"
          className="fixed inset-0 z-[200] grid place-items-center bg-black/70 p-5"
          role="dialog"
        >
          <button
            aria-label="Đóng modal"
            className="absolute inset-0 cursor-default"
            onClick={() => setModalOpen(false)}
            tabIndex={-1}
            type="button"
          />
          <section className="relative z-[201] w-full max-w-md border border-[#be9c67] bg-[#211b16] p-7 shadow-2xl">
            <button
              aria-label="Đóng modal"
              className="absolute right-4 top-4 grid h-9 w-9 place-items-center border border-[#be9c67]/60 text-[#eadcc5] hover:bg-[#be9c67] hover:text-[#17130f]"
              onClick={() => setModalOpen(false)}
              type="button"
            >
              <X aria-hidden="true" size={17} />
            </button>
            <p className="font-mono text-xs uppercase text-[#be9c67]">z-index 200</p>
            <h2 className="mt-4 pr-10 font-serif text-3xl">Modal nằm trên frame</h2>
            <p className="mt-5 leading-7 text-[#cdbda5]">
              Nếu bạn đọc được toàn bộ nội dung này mà không bị corner, ornament
              hoặc đường nối che lên, thứ tự lớp đang hoạt động đúng.
            </p>
            <button
              className="mt-7 min-h-11 w-full border border-[#be9c67] bg-[#be9c67] px-4 font-semibold text-[#17130f] hover:bg-[#eadcc5]"
              onClick={() => setModalOpen(false)}
              type="button"
            >
              Đóng kiểm tra
            </button>
          </section>
        </div>
      ) : null}
    </main>
  );
}
