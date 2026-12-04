import { runWorkspaceSchedule } from "./workspace-schedule";

const worker = {
  async scheduled(_event: ScheduledController, env: Cloudflare.Env) {
    if (!env.DB) throw new Error("Configure o binding DB do Worker.");
    await runWorkspaceSchedule(env.DB, /^[a-f0-9]{64}$/i.test(env.EBA_INTEGRATION_KEY || ""));
  },
};

export default worker;
