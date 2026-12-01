"use client";

import { Banknote, CreditCard } from "lucide-react";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Field";
import { cn } from "@/lib/cn";

export type PaymentChoice = "COD" | "RAZORPAY";

interface Props {
  /** Methods the store offers. */
  online: boolean;
  cod: boolean;
  /** The method that will be used; null when none is available. */
  value: PaymentChoice | null;
  onChange: (v: PaymentChoice) => void;
  onPlace: () => void;
  placing: boolean;
  /** Null while the amount for the selected method is being calculated. */
  total: number | null;
  disabled?: boolean;
  /** COD cannot be used for the chosen address's pincode. */
  codBlocked?: boolean;
  /** Amounts from the server's own pricing; zero means nothing to say. */
  hints: { prepaidDiscount: number; codFee: number; giftWrapFee: number };
  giftWrap: boolean;
  onGiftWrap: (v: boolean) => void;
}

export function PaymentStep({ online, cod, value, onChange, onPlace, placing, total, disabled, codBlocked, hints, giftWrap, onGiftWrap }: Props) {
  const option = (id: PaymentChoice, title: string, text: string, icon: React.ReactNode, hint?: string, off?: boolean) => (
    <label
      className={cn(
        "flex items-start gap-3 rounded-md border p-4 text-sm focus-within:outline-2 focus-within:outline-gold",
        off ? "cursor-not-allowed border-sand bg-white opacity-60" : "cursor-pointer",
        !off && (value === id ? "border-gold bg-parchment" : "border-sand bg-white hover:bg-parchment/50")
      )}
    >
      <input type="radio" name="payment" disabled={off} checked={value === id} onChange={() => onChange(id)} className="mt-1 accent-gold" />
      <span className="text-gold-dark">{icon}</span>
      <span>
        <span className="block font-semibold text-ink">{title}</span>
        <span className="text-xs text-ink/60">{text}</span>
        {hint && <span className={cn("mt-0.5 block text-xs font-medium", off ? "text-danger" : "text-success")}>{hint}</span>}
      </span>
    </label>
  );
  const prepaidHint = hints.prepaidDiscount > 0 ? `Save ${formatPrice(hints.prepaidDiscount)} on online payment` : undefined;
  const codHint = codBlocked ? "Cash on delivery is not available for this pincode" : hints.codFee > 0 ? `COD fee ${formatPrice(hints.codFee)}` : undefined;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink/70">Choose a secure payment method.</p>
      <fieldset className="space-y-3">
        <legend className="sr-only">Payment method</legend>
        {online && option("RAZORPAY", "UPI, Cards & Netbanking (via Razorpay)", "You will complete the payment in the secure Razorpay window.", <CreditCard className="h-5 w-5" aria-hidden />, prepaidHint)}
        {cod && option("COD", "Cash on delivery", "Pay when your order arrives.", <Banknote className="h-5 w-5" aria-hidden />, codHint, codBlocked)}
      </fieldset>
      {value === null ? (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {cod
            ? "Cash on delivery is not available for this pincode and online payment is not available right now. Please choose a different address."
            : "No payment method is available right now, so orders cannot be placed. Please try again later."}
        </p>
      ) : (
        <>
          {!online && <p className="text-xs text-ink/60">Online payment is not available right now.</p>}
          {!cod && <p className="text-xs text-ink/60">Cash on delivery is not available right now.</p>}
        </>
      )}
      {(hints.giftWrapFee > 0 || giftWrap) && (
        <Checkbox label={hints.giftWrapFee > 0 ? `Add gift wrap (+${formatPrice(hints.giftWrapFee)})` : "Add gift wrap"} checked={giftWrap} onChange={(e) => onGiftWrap(e.target.checked)} />
      )}
      <Button size="lg" className="w-full" loading={placing} disabled={disabled} onClick={onPlace}>
        {value === "RAZORPAY" ? "Pay" : "Place order"}
        {total !== null && (value === "RAZORPAY" ? ` ${formatPrice(total)}` : ` · ${formatPrice(total)}`)}
      </Button>
      <p className="text-xs text-ink/60">By placing your order, you agree to our Terms &amp; Conditions. Online payments are securely encrypted.</p>
    </div>
  );
}
