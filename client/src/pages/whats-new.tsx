import { Link } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { WhatsNewCards } from "@/components/whats-new/WhatsNew";
import { EARLIER, EARLIER_TITLE, RELEASE_INTRO, RELEASE_TITLE } from "@shared/whatsNew";

/** Public page, so a Discord post or email can link straight to it. */
export default function WhatsNewPage() {
  const { user } = useAuth();
  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-serif text-3xl text-amber-200">{RELEASE_TITLE}</h1>
      <p className="mt-2 text-stone-300">{RELEASE_INTRO}</p>
      <div className="mt-6"><WhatsNewCards /></div>
      <h2 className="mt-10 font-serif text-2xl text-amber-200/90">{EARLIER_TITLE}</h2>
      <div className="mt-4"><WhatsNewCards cards={EARLIER} /></div>
      <div className="mt-8 flex flex-wrap gap-3">
        {user ? (
          <Link href="/campaigns"><Button>Back to your campaigns</Button></Link>
        ) : (
          <>
            <Link href="/auth"><Button>Start playing free</Button></Link>
            <Link href="/how-it-works"><Button variant="outline">How it works</Button></Link>
          </>
        )}
      </div>
    </main>
  );
}
