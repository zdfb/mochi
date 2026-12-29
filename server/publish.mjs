import path from "node:path";
import { check, digest, git, head, run } from "./runtime.mjs";

export function policy(value = "local") {
  check(["local", "branch", "pr"].includes(value), "Git 策略无效");
  return value;
}
async function github(root, args) {
  try {
    return await run(root, "gh", args, { timeout: 60000 });
  } catch (e) {
    if (e.code === "ENOENT") throw Error("请先安装 GitHub CLI 并登录");
    throw e;
  }
}
export async function planRelease(p, r, op, gh = github) {
  const mode = policy(p.gitPolicy);
  check(
    r.stage === "archived" &&
      r.final &&
      r.final === (await head(r.cwd)) &&
      !r.remoteMerged,
    "请先归档并核对提交",
  );
  check(!(await git(r.cwd, "status", "--porcelain")), "归档后存在未提交修改");
  const base = r.baseBranch || (await git(p.root, "branch", "--show-current"));
  check(base && base !== r.branch, "请确认目标分支");
  let destination = p.root,
    repo = "",
    number;
  if (op === "merge") {
    check(
      mode === "local" &&
        base === (await git(p.root, "branch", "--show-current")),
      "目标分支或策略已更改",
    );
  } else {
    check(
      mode !== "local" && ["push", "createPR", "mergePR"].includes(op),
      "当前策略不允许该操作",
    );
    destination = await git(
      p.root,
      "remote",
      "get-url",
      "--push",
      "--all",
      "origin",
    );
    const match = destination.match(
      /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+)$/,
    );
    check(
      !destination.includes("\n") && (match || path.isAbsolute(destination)),
      "需要单一 GitHub 或本地 origin 地址",
    );
    repo = match?.[1].replace(/\.git$/, "") || "";
    if (op !== "push") {
      check(
        mode === "pr" &&
          repo &&
          r.pushed === r.final &&
          r.destination === destination,
        "请先推送归档分支到 GitHub",
      );
      if (op === "mergePR") {
        check(Number.isSafeInteger(r.pr), "请先创建 PR");
        number = r.pr;
        const info = JSON.parse(
          await gh(p.root, [
            "pr",
            "view",
            String(number),
            "--repo",
            "github.com/" + repo,
            "--json",
            "headRefOid,baseRefName,headRefName,state",
          ]),
        );
        check(
          info.state === "OPEN" &&
            info.headRefOid === r.final &&
            info.headRefName === r.branch &&
            info.baseRefName === base,
          "PR 已更新，请重新审查",
        );
      } else check(!r.pr, "已创建 PR");
    }
  }
  const plan = {
    op,
    base,
    branch: r.branch,
    final: r.final,
    destination,
    number,
    repo,
  };
  return { ...plan, hash: digest(JSON.stringify(plan)) };
}
export async function publish(p, r, data, gh = github) {
  check(data.confirmed === true, "请确认 Git 操作");
  const plan = await planRelease(p, r, data.op, gh);
  check(plan.hash === data.hash, "目标已变化，请重新确认");
  const { op, base, branch, final, repo, destination, number } = plan;
  if (op === "push") {
    await git(
      p.root,
      "-c",
      "push.followTags=false",
      "push",
      "--no-force",
      "--recurse-submodules=no",
      destination,
      final + ":refs/heads/" + branch,
    );
    r.pushed = final;
    r.destination = destination;
  } else if (op === "createPR") {
    const url = await gh(p.root, [
      "pr",
      "create",
      "--repo",
      "github.com/" + repo,
      "--base",
      base,
      "--head",
      branch,
      "--title",
      r.slug,
      "--body",
      "OpenSpec " + r.slug + " · " + final,
    ]);
    check(
      url.startsWith("https://github.com/" + repo + "/pull/") &&
        /\/pull\/\d+$/.test(url),
      "请在 GitHub 核对 PR",
    );
    r.pr = Number(url.split("/").pop());
    r.prUrl = url;
  } else if (op === "mergePR") {
    await gh(p.root, [
      "pr",
      "merge",
      String(number),
      "--repo",
      "github.com/" + repo,
      "--merge",
      "--match-head-commit",
      final,
    ]);
    const result = JSON.parse(
      await gh(p.root, [
        "pr",
        "view",
        String(number),
        "--repo",
        "github.com/" + repo,
        "--json",
        "state",
      ]),
    );
    check(result.state === "MERGED", "请在 GitHub 查看合并队列");
    r.remoteMerged = true;
  } else throw Error("请使用本地合并");
  return true;
}
