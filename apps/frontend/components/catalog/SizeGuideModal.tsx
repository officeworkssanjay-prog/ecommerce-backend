"use client";

import { useStore } from "@/context/StoreContext";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { RichText } from "@/components/policy/RichText";

/** Size chart edited under Admin → Store content. */
export function SizeGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { sizes } = useStore().content;
  const title = sizes.guideTitle || "Size guide";
  return (
    <Modal open={open} onClose={onClose} title={title} size="md" footer={<Button onClick={onClose}>Got it</Button>}>
      <div className="space-y-5">
        <svg viewBox="0 0 170 80" role="img" aria-label="Where to measure: the inner diameter" className="mx-auto h-28 w-auto text-gold-dark">
          <circle cx="60" cy="40" r="32" fill="none" stroke="currentColor" strokeWidth="6" />
          <line x1="28" y1="40" x2="92" y2="40" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
          <path d="M28 36v8M92 36v8" stroke="currentColor" strokeWidth="1.5" />
          <text x="102" y="44" fontSize="9" fill="currentColor">
            inner diameter
          </text>
        </svg>
        <div className="space-y-2 text-sm text-ink/75">
          <RichText text={sizes.guideText} />
        </div>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-sand text-xs uppercase tracking-wider text-ink/55">
              <th scope="col" className="py-2">
                Size
              </th>
              <th scope="col" className="py-2">
                Inner diameter
              </th>
              <th scope="col" className="py-2">
                Inches
              </th>
            </tr>
          </thead>
          <tbody>
            {sizes.items.map((s) => (
              <tr key={s.size} className="border-b border-sand/60">
                <th scope="row" className="py-2 font-semibold text-ink">
                  {s.size}
                </th>
                <td className="py-2">{s.cm || "-"}</td>
                <td className="py-2">{s.inch || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
