import os from "node:os";
import type { NextConfig } from "next";

const ipsLocales = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i!.address);

const nextConfig: NextConfig = {
  allowedDevOrigins: ["*.trycloudflare.com", ...ipsLocales],
  serverExternalPackages: ["xlsx"],
};

export default nextConfig;
