import worker from "./.open-next/worker.js";
import { runReminders } from "./src/server/reminders.ts";
export * from "./.open-next/worker.js";
const pilot = {
  ...worker,
  async scheduled(_event, env) {
    await runReminders(env);
  },
};

export default pilot;
