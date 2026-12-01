import { code128 } from "@/lib/code128";

/** Code 128 barcode that fills the width of its container. */
export function Barcode({ value, height = "14mm" }: { value: string; height?: string }) {
  const widths = code128(value);
  const starts = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
  const total = widths.reduce((a, b) => a + b, 0);
  return (
    // 10 modules of white on each side: the quiet zone scanners need.
    <svg viewBox={`-10 0 ${total + 20} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barcode ${value}`} className="block w-full bg-white" style={{ height }}>
      {widths.map((w, i) => (i % 2 === 0 ? <rect key={i} x={starts[i]} y={0} width={w} height={1} fill="#000" /> : null))}
    </svg>
  );
}
