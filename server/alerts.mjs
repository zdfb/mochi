import { promisify } from "node:util";
import { execFile } from "node:child_process";
export function alertText(state, room, previousStage, previousReviews = 0) {
  const en = state.language === "en";
  if (state.notifications === "silent") return;
  if (room.error) return en ? "Task needs attention" : "任务需要处理";
  if (
    room.stage === "review" &&
    room.reviewHistory?.length > previousReviews &&
    Object.values(room.reviews || {}).some((item) => item.pass === false)
  )
    return en ? "Review needs a decision" : "审查需要人工处理";
  if (previousStage !== room.stage && room.stage === "approve")
    return en ? "Proposal awaiting approval" : "方案等待审批";
  if (previousStage !== room.stage && room.stage === "accept")
    return en ? "Change awaiting acceptance" : "变更等待验收";
  if (state.notifications === "all") return en ? "Task finished" : "任务已结束";
}
const execute = promisify(execFile);
async function submit(text) {
  await execute(
    "/usr/bin/osascript",
    [
      "-e",
      "on run argv",
      "-e",
      'display notification (item 1 of argv) with title "Mochi"',
      "-e",
      "end run",
      "--",
      text,
    ],
    { timeout: 5000 },
  );
}
export async function probe(state, send = submit) {
  if (state.notifications === "silent") return "silent";
  if (send === submit && process.platform !== "darwin") return "unsupported";
  try {
    await send(
      state.language === "en" ? "Mochi test notification" : "Mochi 测试通知",
    );
    return "submitted";
  } catch {
    return "failed";
  }
}
export function notify(state, room, previousStage, previousReviews) {
  const text = alertText(state, room, previousStage, previousReviews);
  if (!text || process.platform !== "darwin") return;
  submit(text).catch(() => console.warn("系统通知发送失败"));
}
