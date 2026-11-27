import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12 space-y-6">
      <div className="border-b pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-xs font-mono text-muted-foreground mt-1">
          Status: Draft Structure — [PENDING OWNER LEGAL REVIEW]
        </p>
      </div>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">1. Data Controller & Contact</h2>
        <p>[PENDING OWNER LEGAL ENTITY NAME, REGISTERED ADDRESS, AND PRIVACY CONTACT EMAIL]</p>
      </section>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">2. Scope of Business & User Data</h2>
        <p>
          BizPilot AI stores tenant-isolated operational records, uploaded documents (PDF/TXT), explicit memory items, and
          authentication metadata solely within your authorized workspace boundary.
        </p>
      </section>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">3. Retention, Deletion & Exports</h2>
        <p>
          [PENDING OWNER RETENTION SCHEDULE AND DATA EXPORT / DELETION SLA]
        </p>
      </section>

      <div className="pt-4 border-t text-xs">
        <Link href="/login" className="text-primary hover:underline">
          ← Back to Sign In
        </Link>
      </div>
    </main>
  );
}
