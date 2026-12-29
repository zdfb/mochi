import { useState } from "react";
import { Paperclip, X } from "lucide-react";
import { tr } from "./locale";
export function AttachmentList({ files, act, remove = undefined as any }) {
  const [preview, set] = useState<any>(null);
  if (!files?.length) return null;
  return (
    <div className="attachmentList">
      {files.map((file) => (
        <span key={file.id}>
          <button
            onClick={async () => {
              const data = await act("previewAttachment", { ref: file });
              if (data) set({ file, ...data });
            }}
          >
            {file.name} · {Math.ceil(file.size / 1024)} KiB
          </button>
          {remove && (
            <button
              aria-label={tr("移除 ") + file.name}
              onClick={() => remove(file.id)}
            >
              <X />
            </button>
          )}
        </span>
      ))}
      {preview && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onClose={() => set(null)}
        >
          <button onClick={() => set(null)}>
            <X />
            {preview.file.name}
          </button>
          {preview.url ? (
            <img src={preview.url} alt={preview.file.name} />
          ) : (
            <pre>{preview.text}</pre>
          )}
        </dialog>
      )}
    </div>
  );
}
export function Attach({ act, add, warn, disabled }) {
  const [busy, set] = useState(false);
  return (
    <label className="attach" title={tr("添加附件")}>
      <Paperclip />
      <input
        type="file"
        aria-label={tr("添加附件")}
        disabled={busy || disabled}
        accept=".png,.jpg,.jpeg,.txt,.md,.json,.csv"
        onChange={async (e) => {
          const input = e.currentTarget,
            file = input.files?.[0];
          input.value = "";
          if (!file) return;
          set(true);
          try {
            if (file.size > 360000)
              throw Error(tr("图片最大 360 KB，文档最大 64 KiB"));
            const bytes = new Uint8Array(await file.arrayBuffer());
            let raw = "";
            for (let i = 0; i < bytes.length; i += 8192)
              raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
            const ref = await act("attachment", {
              name: file.name,
              body: btoa(raw),
            });
            if (ref && input.isConnected) add(ref);
          } catch (error: any) {
            warn(error.message);
          } finally {
            set(false);
          }
        }}
      />
    </label>
  );
}
