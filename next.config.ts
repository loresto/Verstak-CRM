import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 — нативный модуль, его нельзя бандлить в серверный чанк
  serverExternalPackages: ["better-sqlite3", "pdfmake"],
  typedRoutes: false,
};

export default nextConfig;
