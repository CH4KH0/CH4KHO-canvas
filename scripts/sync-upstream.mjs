#!/usr/bin/env node
/**
 * 跟随项目地址更新：从配置的远端（默认 origin）拉取最新代码、安装依赖并重建 Web 产物。
 * 只读取远端公开源码；本地 workspace、API 密钥和生成图片都不会被上传。
 *
 * 用法：
 *   node scripts/sync-upstream.mjs                 # 拉取 origin/main
 *   node scripts/sync-upstream.mjs --remote=origin --branch=main
 *   node scripts/sync-upstream.mjs --no-install     # 只拉代码，不装依赖/不构建
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback;
const remote = option("remote", "origin");
const branch = option("branch", "main");
const skipInstall = args.includes("--no-install");

function run(command, cmdArgs) {
  console.log(`\n$ ${command} ${cmdArgs.join(" ")}`);
  const result = spawnSync(command, cmdArgs, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (result.error) {
    console.error(`命令启动失败：${command} - ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`命令失败：${command}（退出码 ${result.status ?? "unknown"}）`);
    process.exit(result.status || 1);
  }
}

const pnpm = process.platform === "win32" ? "corepack.cmd" : "corepack";
console.log(`同步 ${remote}/${branch} → 本地项目`);
run("git", ["fetch", remote, branch]);
run("git", ["merge", "--ff-only", `${remote}/${branch}`]);

if (!skipInstall) {
  run(pnpm, ["pnpm", "install", "--frozen-lockfile"]);
  run(pnpm, ["pnpm", "build:web"]);
  console.log("\n同步完成，Web 产物位于 apps/web/dist。运行 pnpm dev 或 pnpm build:cli 启动本地版。");
}
