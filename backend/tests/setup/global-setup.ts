import { execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("No se pudo obtener un puerto libre")));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

export default async function setup(project: TestProject) {
  const port = await getFreePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fedtucgym-pg-"));
  const logFile = path.join(dataDir, "postgres.log");

  const cleanupDir = () => {
    fs.rmSync(dataDir, { recursive: true, force: true });
  };

  try {
    execFileSync(
      "initdb",
      ["-D", dataDir, "-U", "postgres", "--auth=trust", "--no-sync", "--encoding=UTF8", "--locale=C"],
      { stdio: "pipe" },
    );

    execFileSync(
      "pg_ctl",
      [
        "-D",
        dataDir,
        "-o",
        `-h 127.0.0.1 -p ${port} -k ${dataDir} -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=100`,
        "-l",
        logFile,
        "-w",
        "start",
      ],
      { stdio: "pipe" },
    );
  } catch (error) {
    cleanupDir();
    throw error;
  }

  project.provide("pgConfig", {
    host: "127.0.0.1",
    port,
    user: "postgres",
    password: "test_password",
    schema: "fedtucgym",
  });

  return () => {
    try {
      execFileSync("pg_ctl", ["-D", dataDir, "-m", "immediate", "-w", "stop"], {
        stdio: "pipe",
      });
    } finally {
      cleanupDir();
    }
  };
}
