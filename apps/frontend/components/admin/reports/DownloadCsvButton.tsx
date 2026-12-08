"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { Button } from "@/components/ui/Button";
import type { ButtonSize, ButtonVariant } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";

export function DownloadCsvButton({
  endpoint,
  fileName,
  label = "Export CSV",
  disabled,
  variant = "outline",
  size,
  title,
}: {
  endpoint: string;
  fileName: string;
  label?: string;
  disabled?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  title?: string;
}) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      await downloadFile(endpoint, fileName);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant={variant} size={size} icon={<Download className="h-4 w-4" aria-hidden />} loading={busy} disabled={disabled} title={title} onClick={() => void download()}>
      {label}
    </Button>
  );
}
