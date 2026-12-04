import { env } from "cloudflare:workers";
const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(
    Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (n) =>
      String.fromCharCode(n),
    ).join(""),
  );
const unbase = (s: string) =>
  new Uint8Array(Array.from(atob(s), (v) => v.charCodeAt(0)));
async function encryption() {
  const key = env.EBA_INTEGRATION_KEY;
  if (!key || !/^\p{ASCII_Hex_Digit}{64}$/u.test(key))
    throw new Error(
      "O cofre de integrações está indisponível. Confira a configuração do ambiente.",
    );
  return crypto.subtle.importKey(
    "raw",
    new Uint8Array(key.match(/../g)!.map((x) => parseInt(x, 16))),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function encrypt(value: unknown, context: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(context) },
    await encryption(), enc.encode(JSON.stringify(value)),
  );
  return b64(iv) + "." + b64(data);
}
export async function decrypt(value: string, context: string): Promise<unknown> {
  const [iv, data] = value.split(".");
  const result = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unbase(iv), additionalData: enc.encode(context) },
    await encryption(), unbase(data),
  );
  return JSON.parse(new TextDecoder().decode(result));
}
