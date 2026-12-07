import Link from "next/link";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

export function AppHeader() {
  return (
    <header className="relative z-10 flex items-center justify-between px-5 py-4">
      <div className="flex items-center gap-6">
        <Logo />
        <Link href="/projects" className="hidden text-sm text-muted hover:text-white sm:block">
          Projects
        </Link>
      </div>
      <UserMenu />
    </header>
  );
}
