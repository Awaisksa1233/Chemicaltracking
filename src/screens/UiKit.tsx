import { Inbox, WifiOff } from "lucide-react";
import { KBadge, PageHeader, SeverityBadge, StatusBadge } from "../components/ui";
import { useStore } from "../store";

export function UiKit() {
  const { s } = useStore();
  return (
    <div className="space-y-5">
      <PageHeader title={s.uikit.title} subtitle={s.uikit.subtitle} />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="card space-y-2 p-5 text-center">
          <div className="text-xs font-bold uppercase text-muted">{s.uikit.empty}</div>
          <Inbox className="mx-auto h-8 w-8 text-muted" />
          <div className="font-bold">{s.uikit.emptyTitle}</div>
          <div className="text-xs text-muted">{s.uikit.emptyBody}</div>
        </div>
        <div className="card animate-pulse space-y-3 p-5">
          <div className="text-xs font-bold uppercase text-muted">{s.uikit.loading}</div>
          <div className="h-5 w-2/3 rounded-lg bg-line" />
          <div className="h-3.5 w-full rounded-lg bg-line" />
          <div className="h-4 w-24 rounded-lg bg-line" />
        </div>
        <div className="card space-y-2 border-2 border-crit bg-critbg p-5 text-crit">
          <div className="text-xs font-bold uppercase">{s.uikit.error}</div>
          <div className="flex items-center gap-2 font-extrabold">
            <WifiOff className="h-5 w-5" />
            {s.uikit.errorTitle}
          </div>
          <div className="text-xs">{s.uikit.errorBody}</div>
        </div>
      </div>
      <div className="card space-y-3 p-5">
        <h2 className="font-extrabold">{s.uikit.badges}</h2>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status="ok" />
          <StatusBadge status="low" />
          <StatusBadge status="critical" />
          <SeverityBadge severity="high" />
          <SeverityBadge severity="medium" />
          <SeverityBadge severity="low" />
          <KBadge k={1.01} />
          <KBadge k={1.13} />
          <KBadge k={1.22} />
        </div>
        <h2 className="pt-2 font-extrabold">{s.uikit.buttons}</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary">{s.uikit.primary}</button>
          <button type="button" className="btn btn-outline">{s.uikit.outline}</button>
        </div>
      </div>
    </div>
  );
}
