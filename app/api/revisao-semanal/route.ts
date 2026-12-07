import { z } from "zod";
import { validDate } from "../../carteira/csv";
import { monday } from "../../carteira/model";
import { today } from "../../crm/model";
import { accountScope } from "../../crm/session";
import { activeClient, activeItem } from "../../lixeira/server";
import { readSpaceJson, reply, spaceRequest } from "../../meu-espaco/server";
import { reviewSections } from "../../workspace/review-model";

export const dynamic = "force-dynamic";
const weekSchema = z.string().refine(week=>validDate(week)&&monday(week)===week);
const command = z.object({week:weekSchema,section:z.enum(reviewSections),reviewed:z.boolean()}).strict();

export async function GET(request: Request) {
  return spaceRequest(request,async ({db,id,...session},query)=>{
    const day=today();
    const week=weekSchema.parse(query.get("semana")||monday(day));
    const tasks=accountScope({db,id,...session},"t.company");
    const [inbox,overdue,review]=await db.batch<{count?:number;section?:string;reviewed?:number}>([
      db.prepare(`SELECT count(*) count FROM space_captures c WHERE c.owner=? AND c.archived_at IS NULL
        AND ${activeItem("capture","c.id","c.owner")} AND NOT EXISTS(SELECT 1 FROM space_conversions x WHERE x.capture=c.id AND x.completed=1)`).bind(id),
      db.prepare(`SELECT count(*) count FROM delivery_tasks t WHERE ${tasks.sql} AND ${activeClient("t.company")}
        AND t.owner=? AND t.status<>'Concluída' AND t.due<>'' AND t.due<?`).bind(...tasks.args,id,day),
      db.prepare("SELECT section,reviewed FROM workspace_weekly_reviews WHERE member=? AND week=?").bind(id,week),
    ]);
    return reply({pending:inbox.results[0]?.count??0,overdue:overdue.results[0]?.count??0,
      checked:Object.fromEntries(review.results.map(row=>[row.section,!!row.reviewed]))});
  });
}

export async function POST(request: Request) {
  return spaceRequest(request,async ({db,id})=>{
    const {week,section,reviewed}=command.parse(await readSpaceJson(request));
    await db.prepare(`INSERT INTO workspace_weekly_reviews(member,week,section,reviewed) VALUES(?,?,?,?)
      ON CONFLICT(member,week,section) DO UPDATE SET reviewed=excluded.reviewed`).bind(id,week,section,Number(reviewed)).run();
    return reply({week,section,reviewed});
  });
}
