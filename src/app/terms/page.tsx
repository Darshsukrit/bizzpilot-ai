import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-12 space-y-6">
      <div className="border-b pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-xs font-mono text-muted-foreground mt-1">
          Status: Draft Structure — [PENDING OWNER LEGAL REVIEW]
        </p>
      </div>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">1. Contracting Entity</h2>
        <p>[PENDING OWNER LEGAL ENTITY NAME AND GOVERNING JURISDICTION]</p>
      </section>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">2. Decision-Support Scope</h2>
        <p>
          BizPilot AI is a commercial decision-support platform and does not replace certified accounting, tax, or legal advice.
        </p>
      </section>

      <section className="space-y-2 text-sm text-muted-foreground">
        <h2 className="text-base font-semibold text-foreground">3. Acceptable Use & Billing</h2>
        <p>[PENDING OWNER SUBSCRIPTION, ACCEPTABLE USE, AND LIABILITY TERMS]</p>
      </section>

      <div className="pt-4 border-t text-xs">
        <Link href="/login" className="text-primary hover:underline">
          ← Back to Sign In
        </Link>
      </div>
    </main>
  );
}
