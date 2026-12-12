import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, Link2, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ShareKind } from "@shared/share";

/**
 * Opt-in public link for a hero or a finished adventure (server/play/share/routes.ts).
 * Shows nothing to anyone who can't share this thing. Off until the player turns it
 * on; turning it off kills the old link.
 */
interface ShareStatus {
  canShare: boolean;
  shared: boolean;
  path: string | null;
}

const WHAT_SHOWS: Record<ShareKind, string> = {
  character:
    "Anyone with the link sees this hero's name, portrait, race, class, level, background, alignment, ability scores, AC and hit point maximum. Not your account name, gold, gear or backstory.",
  adventure:
    "Anyone with the link can read this whole finished story, with the party's character names. Player account names aren't shown. In a group game, the other players' turns are part of the story.",
};

export function ShareToggle({ kind, id }: { kind: ShareKind; id: number }) {
  const key = [`/api/share/${kind}/${id}`];
  const { data } = useQuery<ShareStatus>({ queryKey: key, retry: false, staleTime: 60 * 1000 });
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const turnOn = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/share/${kind}/${id}`)).json(),
    onSuccess: (res: { path: string }) => queryClient.setQueryData(key, { canShare: true, shared: true, path: res.path }),
  });
  const turnOff = useMutation({
    mutationFn: async () => (await apiRequest("DELETE", `/api/share/${kind}/${id}`)).json(),
    onSuccess: () => {
      queryClient.setQueryData(key, { canShare: true, shared: false, path: null });
      setOpen(false);
    },
  });

  if (!data?.canShare) return null;
  const url = data.path ? `${window.location.origin}${data.path}` : null;
  const noun = kind === "character" ? "hero" : "tale";

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the link is selectable in the box */
    }
  };
  const nativeShare = async () => {
    if (!url || !navigator.share) return;
    try {
      await navigator.share({ url });
    } catch {
      /* the player closed the share sheet */
    }
  };

  if (!data.shared && !open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} data-testid={`share-${kind}-open`}>
        <Share2 className="mr-1.5 h-4 w-4" />Share this {noun}
      </Button>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3 text-left text-sm" data-testid={`share-${kind}-panel`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="font-medium flex items-center gap-1.5"><Link2 className="h-4 w-4" />{data.shared ? `Your ${noun} has a public link` : `Share this ${noun}`}</p>
        {!data.shared && (
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setOpen(false)} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{WHAT_SHOWS[kind]}</p>
      {data.shared && url ? (
        <>
          <div className="flex gap-2">
            <input readOnly value={url} className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button type="button" size="sm" onClick={copy}>
              {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}{copied ? "Copied" : "Copy"}
            </Button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button type="button" size="sm" variant="secondary" onClick={nativeShare}><Share2 className="h-4 w-4" /></Button>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" className="mt-2 text-muted-foreground" disabled={turnOff.isPending} onClick={() => turnOff.mutate()}>
            Stop sharing (the link stops working)
          </Button>
        </>
      ) : (
        <Button type="button" size="sm" disabled={turnOn.isPending} onClick={() => turnOn.mutate()} data-testid={`share-${kind}-create`}>
          Make a share link
        </Button>
      )}
      {(turnOn.isError || turnOff.isError) && <p className="mt-2 text-xs text-red-500">That didn't work. Try again in a moment.</p>}
    </div>
  );
}

export default ShareToggle;
