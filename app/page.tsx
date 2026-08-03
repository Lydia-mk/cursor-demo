import Link from "next/link";
import UploadZone from "@/components/UploadZone";

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="atmosphere-orb pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_center,rgba(31,122,108,0.35),transparent_68%)]"
      />
      <div
        aria-hidden
        className="atmosphere-orb pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,rgba(11,36,38,0.22),transparent_70%)]"
        style={{ animationDelay: "-4s" }}
      />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6 pb-16 pt-8 sm:px-10">
        <header className="animate-rise flex items-center justify-between gap-4">
          <p className="font-[family-name:var(--font-display)] text-lg tracking-tight text-[var(--ink)]">
            Marketing Intelligence Hub
          </p>
          <Link
            href="/report"
            className="text-sm text-[var(--muted)] transition hover:text-[var(--accent-deep)]"
          >
            Open report
          </Link>
        </header>

        <section className="mt-16 flex flex-1 flex-col justify-center gap-12 lg:mt-10 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <div className="max-w-xl animate-rise-delay">
            <h1 className="font-[family-name:var(--font-display)] text-[clamp(2.8rem,8vw,5.4rem)] leading-[0.95] tracking-[-0.03em] text-[var(--ink)]">
              Marketing
              <br />
              Intelligence
              <br />
              Hub
            </h1>
            <div className="brand-underline mt-5 h-1 w-28 rounded-full" />
            <p className="mt-6 max-w-md text-lg leading-relaxed text-[var(--muted)]">
              Drop a campaign CSV or a PDF / Markdown / Word brief. See metrics or
              an extract — then ask for an executive summary grounded in your file.
            </p>
          </div>

          <div className="animate-rise-delay-2 w-full max-w-xl lg:pb-2">
            <UploadZone variant="hero" />
          </div>
        </section>

        <footer className="mt-16 text-xs text-[var(--muted)]">
          No account required. Report stays in this browser session.
        </footer>
      </div>
    </main>
  );
}
