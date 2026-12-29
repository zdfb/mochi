import { useEffect, useRef, useState } from "react";
import { desktopVersion } from "../shared/mochi-version.mjs";
import { tr } from "./locale";

type Asset = { name: string; size: number; sha256: string };
function Verify({ asset }: { asset: Asset }) {
  const worker = useRef<Worker | null>(null);
  const [result, set] = useState("");
  useEffect(() => () => worker.current?.terminate(), []);
  function verify(file: File) {
    worker.current?.terminate();
    if (file.size !== asset.size) {
      set("校验不匹配，请勿安装。");
      return;
    }
    set("0%");
    try {
      const job = new Worker(
        new URL("./verifyUpdate.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = job;
      function finish(message: string) {
        if (worker.current !== job) return;
        set(message);
        job.terminate();
        worker.current = null;
      }
      job.onmessage = ({ data }) => {
        if (worker.current !== job) return;
        if (typeof data.progress === "number") set(data.progress + "%");
        else
          finish(
            data.error
              ? "无法读取安装包"
              : data.digest === asset.sha256
                ? "SHA-256 匹配"
                : "校验不匹配，请勿安装。",
          );
      };
      job.onerror = () => finish("无法读取安装包");
      job.postMessage(file);
    } catch {
      worker.current?.terminate();
      set("无法读取安装包");
    }
  }
  return (
    <div className="card">
      <b>{asset.name}</b>
      <small style={{ overflowWrap: "anywhere", display: "block" }}>
        SHA-256 · {asset.sha256}
      </small>
      <label>
        {tr("校验已下载的文件")}
        <input
          type="file"
          aria-label={asset.name}
          accept={"." + asset.name.split(".").pop()}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) verify(file);
          }}
        />
      </label>
      {result && <p role="status">{tr(result)}</p>}
    </div>
  );
}

export default function MochiUpdate({ api }) {
  const [result, set] = useState<{
    status: string;
    available?: boolean;
    latest?: string;
    files?: Asset[];
  }>({ status: "idle" });
  const [failed, fail] = useState(false);
  const busy = result.status === "checking";
  return (
    <>
      <h2>Mochi {desktopVersion}</h2>
      <small>macOS · Apple Silicon</small>
      <p>
        {tr(
          "仅在点击检查时查询 GitHub 正式版。不会自动安装，也不会更新 Agent 工具。",
        )}
      </p>
      <div className="row">
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            set({ status: "checking" });
            try {
              set(await api("checkMochiUpdate"));
            } catch {
              set({ status: "error" });
            }
          }}
        >
          {tr(busy ? "正在检查…" : "检查 Mochi 更新")}
        </button>
        <button
          onClick={async () => {
            fail(false);
            try {
              await api("openMochiReleases");
            } catch {
              fail(true);
            }
          }}
        >
          {tr("打开 GitHub 发布页")} ↗
        </button>
      </div>
      {failed && <p>https://github.com/zdfb/mochi/releases</p>}
      <p role="status">
        {result.status === "empty" && tr("尚未找到公开正式版。")}
        {result.status === "error" &&
          tr("无法检查更新，请稍后重试或访问发布页。")}
        {result.status === "checked" && (
          <>
            {tr(result.available ? "发现新版本" : "没有更新的正式版")} · v
            {result.latest}
          </>
        )}
      </p>
      {result.available && (
        <>
          {result.files?.length ? (
            result.files.map((asset) => (
              <Verify key={asset.name} asset={asset} />
            ))
          ) : (
            <p>{tr("未找到带校验值的 Apple Silicon 安装包。")}</p>
          )}
        </>
      )}
      <hr />
      <p>
        {tr(
          "手动更新前，请先等待任务结束。从菜单栏停止空闲服务并退出，备份 ~/.mochi 后再替换 Mochi.app。",
        )}
      </p>
      <small>
        {tr("本地校验只确认文件与 GitHub 发布记录一致，不验证开发者身份。")}
      </small>
    </>
  );
}
