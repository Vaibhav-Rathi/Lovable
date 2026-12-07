import { Sparkles } from "lucide-react";
import Link from "next/link";
import { APP_NAME } from "../../lib/config";

export function Logo({ showName = true }: { showName?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="brand-gradient grid size-7 place-items-center rounded-lg">
        <Sparkles className="size-4 text-white" />
      </span>
      {showName && <span>{APP_NAME}</span>}
    </Link>
  );
}
