import { createApp } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { getConfig } from "./config/env.js";

async function start() {
  const config = getConfig();
  await connectDatabase(config.mongoUri, config.dnsServers);
  const app = createApp(config);
  const server = app.listen(config.port, () => {
    console.info(`ANCLA API listening on port ${config.port}.`);
  });

  const shutdown = (signal) => {
    console.info(`${signal} received; closing API server.`);
    server.close(async (error) => {
      if (error) {
        console.error("Failed to close the API server cleanly.", error);
        process.exitCode = 1;
      }
      const mongoose = await import("mongoose");
      await mongoose.default.disconnect();
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error) => {
  console.error("API startup failed.", error);
  process.exitCode = 1;
});
