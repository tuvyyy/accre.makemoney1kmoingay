export default function OrderLookupLoading() {
  return (
    <main
      className="min-h-screen px-5 py-6 text-[#f4ecdc] sm:px-8 lg:px-12"
      style={{
        background:
          "radial-gradient(circle at 16% 10%, rgba(255,92,57,0.22), transparent 28rem), radial-gradient(circle at 86% 16%, rgba(244,236,220,0.12), transparent 24rem), #0a0f1c",
        fontFamily: "var(--font-store-sans)",
      }}
    >
      <div className="mx-auto grid max-w-[1180px] gap-7">
        <div className="flex items-center justify-between">
          <div className="h-11 w-44 animate-pulse rounded-full bg-[#f4ecdc]/10" />
          <div className="hidden h-10 w-40 animate-pulse rounded-full bg-[#f4ecdc]/10 sm:block" />
        </div>
        <div className="grid gap-6 rounded-[38px] border border-[#f4ecdc]/12 bg-[#0d1424]/86 p-5 shadow-[0_34px_120px_rgba(0,0,0,0.34)] sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <div className="h-9 w-48 animate-pulse rounded-full bg-[#ff5c39]/16" />
              <div className="mt-5 h-24 max-w-xl animate-pulse rounded-3xl bg-[#f4ecdc]/10" />
              <div className="mt-5 h-16 max-w-2xl animate-pulse rounded-2xl bg-[#f4ecdc]/8" />
            </div>
            <div className="h-52 animate-pulse rounded-[28px] bg-[#f4ecdc]/8" />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div className="h-32 animate-pulse rounded-2xl bg-[#f4ecdc]/8" key={item} />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
