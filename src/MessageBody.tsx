import React, { memo, lazy, Suspense, useState } from "react";
import { tr } from "./locale";
const Renderer = lazy(() => import("react-markdown"));
let clock: Intl.DateTimeFormat | undefined;
export function messageTime(at: number) {
  if (!Number.isFinite(at) || Math.abs(at) > 8.64e15) return "";
  clock ??= new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return clock.format(at);
}
export function Markdown(props: React.ComponentProps<typeof Renderer>) {
  return (
    <Suspense fallback={<p>{props.children}</p>}>
      <Renderer {...props} />
    </Suspense>
  );
}
const components: import("react-markdown").Components = {
  img: () => null,
  a: ({ children }) => <span>{children}</span>,
};
export const MessageBody = memo(function MessageBody({
  text,
}: {
  text: string;
}) {
  // Skip Markdown only for a single plain line without markup or indentation.
  if (
    /^[\p{L}\p{N}][\p{L}\p{N} ，。！？、：；,.!?]*$/u.test(text) &&
    !/^\d+\. /.test(text) &&
    !text.endsWith(" ")
  )
    return <p>{text}</p>;
  return (
    <Markdown skipHtml components={components}>
      {text}
    </Markdown>
  );
});
export function MessageTools({
  pinned,
  children,
}: {
  pinned?: boolean;
  children: () => React.ReactNode;
}) {
  const [expanded, set] = useState(false);
  return (
    <details
      className="message-tools"
      onToggle={(e) => set(e.currentTarget.open)}
    >
      <summary>
        {pinned ? tr("已固定 · ") : ""}
        {tr("消息操作 ")}
      </summary>
      {expanded && children()}
    </details>
  );
}
