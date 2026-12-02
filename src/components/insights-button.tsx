import Link from "next/link";
import { Icon, icons } from "@/components/icons";

/** The way into Insights: one round button at the top. A dot on it means something needs him today. */
export function InsightsButton({ dot = false }: { dot?: boolean }) {
  return (
    <Link href="/insights" aria-label={dot ? "Insights: something needs you today" : "Insights"} className="icon-chip relative bg-white">
      <Icon d={icons.bulb} />
      {dot && <span className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-wait ring-2 ring-white" />}
    </Link>
  );
}
