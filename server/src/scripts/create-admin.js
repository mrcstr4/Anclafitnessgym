import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { getConfig } from "../config/env.js";
import { User } from "../models/User.js";

async function createInitialAdmin() {
  const config = getConfig();
  const { INITIAL_ADMIN_EMAIL, INITIAL_ADMIN_NAME, INITIAL_ADMIN_PASSWORD } = process.env;
  if (!INITIAL_ADMIN_EMAIL || !INITIAL_ADMIN_NAME || !INITIAL_ADMIN_PASSWORD) {
    throw new Error("Set all INITIAL_ADMIN_* values in the project .env before running this command.");
  }
  if (INITIAL_ADMIN_PASSWORD.length < 12 || Buffer.byteLength(INITIAL_ADMIN_PASSWORD, "utf8") > 72) {
    throw new Error("Initial admin password must be at least 12 characters and no more than 72 bytes.");
  }

  await connectDatabase(config.mongoUri, config.dnsServers);
  if (await User.exists({ role: "admin" })) {
    throw new Error("An administrator already exists; initial setup is disabled.");
  }

  await User.create({
    fullName: INITIAL_ADMIN_NAME.trim(),
    email: INITIAL_ADMIN_EMAIL.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(INITIAL_ADMIN_PASSWORD, 12),
    role: "admin"
  });
  console.info("Initial administrator created. Remove the bootstrap credentials from the environment.");
}

createInitialAdmin()
  .catch((error) => {
    console.error("Could not create initial administrator.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
