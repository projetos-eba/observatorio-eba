import { z } from "zod";
import { readJsonRequest, RequestBodyError } from "../../../../lib/http-body";
import { validDate } from "../../../carteira/csv";
import { fail, reply, sameOrigin } from "../../../conteudo/server";
import { today } from "../../../crm/model";
import { activeClient } from "../../../lixeira/server";
import { accountScope, getCrmMember } from "../../../crm/session";
import { consult } from "../../../performance/consultation";
import { catalog, dayGap, type Metric } from "../../../performance/model";

const date = z.string().refine(validDate);
const input = z.object({ from: date, through: date, question: z.string().trim().min(1).max(180),
  company: z.string().max(180).optional(), source: z.string().uuid().optional(),
  metric: z.custom<Metric>(value => typeof value === "string" && Object.hasOwn(catalog, value)).optional(),
}).strict();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Origem inválida.", 403);
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para consultar a performance.", 401);
    const data = input.safeParse(await readJsonRequest(request));
    if (!data.success || data.data.through > today() || data.data.from > data.data.through ||
      dayGap(data.data.through, data.data.from) > 91) return fail("Confira a pergunta e o período.");
    const { company, ...query } = data.data;
    const allowed = accountScope(session, "a.company");
    const scope = { sql: `(${allowed.sql}) AND ${activeClient("a.company")}`, args: allowed.args };
    return reply(await consult(session.db, company ? { sql: `(${scope.sql}) AND a.company=?`, args: [...scope.args, company] } : scope,
      query));
  } catch (error) {
    return error instanceof RequestBodyError ? fail(error.message, error.status) : fail("Não foi possível consultar as evidências.", 503);
  }
}
