export default function AppLoading() {
  return (
    <div className="animate-pulse">
      <div className="mb-6 flex items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-lg bg-surface-sunken" />
          <div className="h-3.5 w-72 max-w-full rounded bg-surface-sunken" />
        </div>
        <div className="hidden gap-2 sm:flex">
          <div className="h-7 w-28 rounded-lg bg-surface-sunken" />
          <div className="h-7 w-24 rounded-lg bg-surface-sunken" />
        </div>
      </div>
      <div className="mb-4 flex gap-1.5">
        <div className="h-8 w-24 rounded-lg bg-surface-sunken" />
        <div className="h-8 w-24 rounded-lg bg-surface-sunken" />
        <div className="h-8 w-28 rounded-lg bg-surface-sunken" />
      </div>
      <div className="h-[320px] rounded-xl2 border border-line bg-surface card-shadow" />
    </div>
  );
}
