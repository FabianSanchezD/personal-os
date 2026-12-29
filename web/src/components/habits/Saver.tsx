import { FlameIcon } from "@/components/icons";
import { toast } from "@/components/Toast";
import { Button } from "@/components/ui";
import { inline, MONTHS, relDate, shortDate } from "@/lib/dates";
import { locale, tx } from "@/lib/i18n";
import { useToday } from "@/lib/now";
import { useItems } from "@/lib/store";
import { rescueOf, spendSaver } from "@/lib/streak";

/** Offers the streak saver when a missed day broke a streak. With `status` it otherwise says whether there is one left. */
export function Saver({ status, className = "" }: { status?: boolean; className?: string }) {
  const today = useToday();
  const savers = useItems("saver");
  const rescue = rescueOf(useItems("habit"), useItems("hlog"), savers, today);

  if (rescue) {
    const names = new Intl.ListFormat(locale).format(rescue.habits.map((h) => `${h.name} (${h.count})`));
    const use = () => toast(tx("Racha salvada"), spendSaver(rescue.day));
    return (
      <section aria-label={tx("Salvador de racha")} className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line-strong bg-surface-2 p-3.5 ${className}`}>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm">{tx("Perdiste la racha de {0}", names)}</p>
          <p className="mt-0.5 text-xs text-muted">{tx("Faltaste {0}. Tu salvador del mes la recupera.", inline(relDate(rescue.day)))}</p>
        </div>
        <Button className="flex items-center gap-1.5 pointer-coarse:h-11" onClick={use}>
          <FlameIcon size={14} />
          {tx("Usar salvador")}
        </Button>
      </section>
    );
  }
  if (!status) return null;
  const used = savers.find((x) => x.id === today.slice(0, 7));
  const next = MONTHS[Number(today.slice(5, 7)) % 12];
  return (
    <p className={`text-xs text-muted ${className}`}>
      {used ? tx("Salvador de racha usado para el {0}. Vuelve el 1 {1}.", shortDate(used.day), next) : tx("Salvador de racha: te queda 1 este mes.")}
    </p>
  );
}
