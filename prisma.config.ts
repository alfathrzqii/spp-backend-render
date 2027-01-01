import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Allow `prisma generate` and `prisma validate` (e.g. in CI `npm ci` postinstall)
    // to run without requiring live credentials; migrate/db commands still fail-closed
    // if DATABASE_URL is not provided.
    url:
      process.env["DATABASE_URL"]?.trim() ||
      "postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder?schema=public",
  },
});
