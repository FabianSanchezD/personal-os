import { api } from "./api";
import { tx } from "./i18n";
import { inMacApp } from "./native";

/** The server's side is server/src/passkey.rs. Dates are in milliseconds. */
export type Passkey = { id: string; name: string; createdAt: number; usedAt: number | null };

/** The Mac app's web view can't use the passkeys of a website. */
export const canUsePasskeys = !inMacApp && window.isSecureContext && "PublicKeyCredential" in window;

/** Chrome 132 and Safari 26; TypeScript doesn't know it yet. */
type Signals = { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> };

const encode = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const decode = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

/** Null when the prompt was closed, timed out or was aborted: browsers don't say which. */
async function ask(prompt: Promise<Credential | null>) {
  try {
    return (await prompt) as PublicKeyCredential | null;
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "AbortError") return null;
    if (name === "InvalidStateError") throw new Error(tx("Este dispositivo ya tiene una llave de acceso."));
    throw new Error(tx("Este dispositivo no pudo usar la llave de acceso."));
  }
}

/** Logs in. False if nothing was chosen. "conditional" offers the passkeys in the password field instead of asking. */
export async function logIn(mediation: "optional" | "conditional", signal: AbortSignal): Promise<boolean> {
  const { challenge } = await api<{ challenge: string }>("/api/login/challenge", undefined, { signal });
  if (signal.aborted) return false;
  const c = await ask(navigator.credentials.get({ mediation, signal, publicKey: { challenge: decode(challenge), userVerification: "required" } }));
  if (!c || signal.aborted) return false;
  const r = c.response as AuthenticatorAssertionResponse;
  await api("/api/login/passkey", {
    id: encode(c.rawId),
    client: encode(r.clientDataJSON),
    data: encode(r.authenticatorData),
    signature: encode(r.signature),
  });
  return true;
}

export const canAutofill = async () => canUsePasskeys && !!(await PublicKeyCredential.isConditionalMediationAvailable?.());

/** False if the prompt was closed. */
export async function createPasskey(name: string, password: string): Promise<boolean> {
  const { challenge, known } = await api<{ challenge: string; known: Passkey[] }>("/api/passkeys", { type: "start", password });
  const c = await ask(
    navigator.credentials.create({
      publicKey: {
        challenge: decode(challenge),
        rp: { name: "Personal OS" },
        // Always the same id, so a new passkey replaces a forgotten one in the same password manager.
        user: { id: new TextEncoder().encode("personal-os"), name: "personal-os", displayName: "Personal OS" },
        pubKeyCredParams: [-7, -257].map((alg) => ({ type: "public-key", alg })),
        authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
        excludeCredentials: known.map((k) => ({ type: "public-key", id: decode(k.id) })),
        attestation: "none",
      },
    }),
  );
  if (!c) return false;
  const r = c.response as AuthenticatorAttestationResponse;
  await api("/api/passkeys", {
    type: "add",
    name,
    id: encode(c.rawId),
    client: encode(r.clientDataJSON),
    data: encode(r.getAuthenticatorData()),
    key: encode(r.getPublicKey() ?? new ArrayBuffer(0)),
    alg: r.getPublicKeyAlgorithm(),
  });
  return true;
}

export async function removePasskey(id: string) {
  await api("/api/passkeys", { type: "remove", id });
  // So the password manager stops offering it, where the browser can say so.
  if (canUsePasskeys) void (PublicKeyCredential as Signals).signalUnknownCredential?.({ rpId: location.hostname, credentialId: id }).catch(() => {});
}

/** "iPhone (Safari)": what tells passkeys apart in the list. */
export function deviceName() {
  const first = (options: [RegExp, string][]) => options.find(([r]) => r.test(navigator.userAgent))?.[1];
  // An iPad says it is a Mac.
  const device = first([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Macintosh/, navigator.maxTouchPoints > 1 ? "iPad" : "Mac"], [/Windows/, "Windows"], [/Linux/, "Linux"]]);
  const browser = first([[/Edg/, "Edge"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  return browser && device ? `${device} (${browser})` : (device ?? browser ?? tx("Llave de acceso"));
}
