"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";

export interface ResetLink {
  name: string;
  email: string;
  phone?: string | null;
  url: string;
  expiresAt: string;
}

/** Shows a new reset link once. Render it only while there is a link. */
export function ResetLinkModal({ link, onClose }: { link: ResetLink; onClose: () => void }) {
  const { toast } = useFeedback();
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      // Clipboard is blocked (permission, or not https): leave it selected for a manual copy.
      field.current?.select();
      toast.info("Press Ctrl+C to copy the selected link");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Password reset link"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
          <Button icon={copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} onClick={copy}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm text-ink">
        <p className="break-words">
          For <strong>{link.name}</strong> ({link.email}). It works once and expires on <strong>{formatDateTime(link.expiresAt)}</strong>.
        </p>
        <p className="break-words">
          Send it only to <strong>{link.email}</strong>
          {link.phone && (
            <>
              {" "}
              or <strong>{link.phone}</strong>
            </>
          )}
          , the contact details registered on the account.
        </p>
        <Input ref={field} label="Reset link" readOnly value={link.url} onFocus={(e) => e.target.select()} hint="Copy it now: it is not shown again after you close this window." />
        <p role="note" className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-danger">
          Anyone with this link can take over the account. Check the customer&apos;s identity first, and never send it to an address or number given in a message.
        </p>
        <span role="status" className="sr-only">
          {copied ? "Link copied" : ""}
        </span>
      </div>
    </Modal>
  );
}
