import { ProviderError } from "../../../../performance/google";
import { getCrmMember } from "../../../../crm/session";
import { finishGoogle } from "../../../../performance/google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const redirect = (status: string, outcome?: { provider?: string; company?: string; ticket?: string }) => {
    const query = new URLSearchParams({ grupo: "google", google: status });
    if (outcome?.provider) query.set("app", outcome.provider);
    if (outcome?.company) query.set("cliente", outcome.company);
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/integracoes?" + query + "#fontes-google",
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        ...(outcome?.ticket ? { "Set-Cookie": "eba_google_grant=" + outcome.ticket + "; Path=/api/performance/google; Max-Age=900; HttpOnly; Secure; SameSite=Lax" } : {}),
      },
    });
  };
  try {
    const session = await getCrmMember();
    if (!session?.admin || !/^[a-f0-9]{64}$/.test(state) || !code || code.length > 2048) return redirect("negado");
    const outcome = await finishGoogle(session.db, session.id, state, code, new URL(url.pathname, url).href);
    return redirect(outcome.ticket ? "autorizado" : "servico_autorizado", outcome);
  } catch (error) {
    return redirect(error instanceof ProviderError && error.code === "wrong_account" ? "email_diferente" : "falhou");
  }
}
