import type { taskKinds } from "./model";

export type DeliveryTaskInput = {
  id: string;
  company: string;
  owner: string;
  title: string;
  kind: typeof taskKinds[number];
  due: string;
  estimate: number | null;
};

export function insertDeliveryTask(db: D1Database, task: DeliveryTaskInput) {
  const { id, company, owner, title, kind, due, estimate } = task;
  return db.prepare(`INSERT INTO delivery_tasks(id,company,owner,title,kind,status,due,estimate,revision)
    VALUES(?,?,?,?,?,'A fazer',?,?,1)`).bind(id, company, owner, title, kind, due, estimate);
}
