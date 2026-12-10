import { Star } from "lucide-react";
import { fmtDate } from "@/lib/utils";

function Stars({ value, size = "size-4" }) {
  return (
    <span className="inline-flex" aria-label={`${value} of 5`} role="img">
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`${size} ${n <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />)}
    </span>
  );
}

/** Internal view of the client's ratings for one project (last 90 days vs the 90 before). */
export function ClientSatisfaction({ summary, portalEnabled }) {
  if (!summary.count && !summary.recent.length) {
    return <p className="text-sm text-muted-foreground">{portalEnabled ? "The client hasn't rated this project yet. Portal users can rate it from the project page in their portal." : "Turn on the client portal for this project so the client can rate it."}</p>;
  }
  const max = Math.max(1, ...summary.distribution);
  return (
    <div className="space-y-4">
      {summary.count > 0 ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <div className="flex items-baseline gap-2"><span className="text-3xl font-semibold tabular-nums">{summary.average.toFixed(1)}</span><span className="text-sm text-muted-foreground">/ 5</span></div>
            <Stars value={summary.average} />
            <div className="mt-1 text-xs text-muted-foreground">
              {summary.count} rating{summary.count === 1 ? "" : "s"} in the last 90 days
              {summary.change !== null && <> · <span className={summary.change > 0 ? "text-emerald-700" : summary.change < 0 ? "text-red-700" : ""}>{summary.change > 0 ? "+" : ""}{summary.change.toFixed(1)} vs the 90 days before</span></>}
            </div>
          </div>
          <table className="text-xs" aria-label="Ratings by score, last 90 days">
            <tbody>
              {[5, 4, 3, 2, 1].map((n) => (
                <tr key={n}>
                  <th scope="row" className="pr-2 text-right font-normal text-muted-foreground">{n}★</th>
                  <td className="w-32 py-0.5"><div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-amber-400" style={{ width: `${(summary.distribution[n - 1] / max) * 100}%` }} /></div></td>
                  <td className="pl-2 tabular-nums text-slate-600">{summary.distribution[n - 1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-muted-foreground">No ratings in the last 90 days.</p>}
      {summary.recent.length > 0 && (
        <ul className="divide-y border-t">
          {summary.recent.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Stars value={r.rating} size="size-3.5" /><span className="font-medium text-slate-700">{r.author.name}</span><span>· {fmtDate(r.updatedAt)}</span></div>
              {r.comment && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
