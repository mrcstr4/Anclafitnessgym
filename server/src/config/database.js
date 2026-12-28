import dns from "node:dns";
import mongoose from "mongoose";

export async function connectDatabase(uri, dnsServers = []) {
  mongoose.set("strictQuery", true);
  if (dnsServers.length) dns.setServers(dnsServers);

  try {
    await mongoose.connect(uri);
  } catch (error) {
    if (error.syscall === "querySrv" && ["ECONNREFUSED", "ETIMEOUT"].includes(error.code)) {
      throw new Error(
        `MongoDB Atlas SRV DNS lookup failed (${error.code}). Check the machine's DNS resolver or set DNS_SERVERS in the project .env file.`,
        { cause: error }
      );
    }
    throw error;
  }
  console.info("Connected to MongoDB.");
}
