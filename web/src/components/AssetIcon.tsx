import { useState } from "react";
import type { Kind } from "@/lib/types";

/** Asset logo, falling back to the ticker letters when no logo exists. */
export function AssetIcon({ symbol, kind, size = 32 }: { symbol: string; kind: Kind; size?: number }) {
  const [failed, setFailed] = useState(false);
  const stock = kind === "stock";
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-active font-medium ${stock ? "rounded-lg" : "rounded-full"}`}
      style={{ width: size, height: size, fontSize: size * 0.3 }}
    >
      {failed ? (
        symbol.slice(0, 4)
      ) : (
        <img
          src={`/api/icon?kind=${stock ? "stock" : "crypto"}&symbol=${encodeURIComponent(symbol)}`}
          alt=""
          width={size}
          height={size}
          className={stock ? "h-full w-full object-contain p-[14%]" : "h-full w-full object-cover"}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
