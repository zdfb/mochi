import { execFile } from "node:child_process";
export function alertText(state, room) {
  if (state.notifications === "silent") return;
  if (room.error) return "任务需要处理";
  if (room.stage === "approve") return "方案等待审批";
  if (room.stage === "accept") return "变更等待验收";
  if (state.notifications === "all") return "任务已结束";
}
export function notify(state, room) {
  const text = alertText(state, room);
  if (!text || process.platform !== "darwin") return;
  execFile(
    "/usr/bin/osascript",
    ["-e", `display notification "${text}" with title "Mochi"`],
    { timeout: 5000 },
    (err) => {
      if (err) console.warn("系统通知发送失败");
    },
  );
}
