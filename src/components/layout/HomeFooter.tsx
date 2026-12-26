import Link from "next/link";

export function HomeFooter() {
  return (
    <footer className="border-t border-outline bg-surface">
      <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-md px-md py-lg sm:flex-row sm:items-center md:px-2xl">
        <p className="text-body-sm text-on-surface-variant">
          Twiggy Genie · Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune
        </p>
        <div className="flex flex-wrap items-center gap-x-lg gap-y-sm text-body-sm text-on-surface-variant">
          <Link href="/profile" className="transition-colors hover:text-on-surface">
            Diet &amp; allergies
          </Link>
          <Link href="/connect" className="transition-colors hover:text-on-surface">
            Connect assistant
          </Link>
          <Link href="/states" className="transition-colors hover:text-on-surface">
            System states
          </Link>
        </div>
      </div>
    </footer>
  );
}
