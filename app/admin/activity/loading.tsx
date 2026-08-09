export default function AdminActivityLoading() {
  return (
    <div aria-busy="true" aria-label="Đang tải dữ liệu theo dõi" className="space-y-4">
      <div className="h-20 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-12 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => <div className="h-32 animate-pulse rounded-lg border border-slate-200 bg-white" key={index} />)}
      </div>
      <div className="h-96 animate-pulse rounded-lg border border-slate-200 bg-white" />
    </div>
  );
}
