import React, { useEffect, useRef, useState } from "react";
import { scene } from "../shared/office.mjs";
import { useLooks, Face } from "./Faces";
import { studio, stations } from "./Studio";
import { tr } from "./locale";
export default function Office({ team, p, r, db, act, activity, show }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [renderer, set] = useState<Awaited<ReturnType<typeof studio>>>(),
    [error, warn] = useState(false),
    [page, go] = useState(0),
    [arrange, toggle] = useState(false),
    [first, pick] = useState("");
  const roster = scene(team, r.seats, db.calls, p.id).map((m) => ({
    ...m,
    status: activity(m),
  }));
  const members = roster.slice(page * 6, page * 6 + 6);
  const looks = useLooks();
  const motion =
    db.appearance?.motion !== false &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    let running = true,
      view;
    studio(canvas.current!)
      .then((v) => {
        if (!running) v.close();
        else {
          view = v;
          set(v);
        }
      })
      .catch((e) => {
        console.error(e);
        warn(true);
      });
    return () => {
      running = false;
      view?.close();
    };
  }, []);
  const key = JSON.stringify(
    members.map((m) => [
      m.id,
      m.status,
      m.meeting,
      looks[m.id]?.hash,
      !!looks[m.id]?.image,
      looks[m.id]?.character,
      looks[m.id]?.decoration,
    ]),
  );
  useEffect(() => {
    renderer?.update(members, looks, motion).catch((e) => {
      console.error(e);
      warn(true);
    });
  }, [renderer, key, motion]);
  function select(id) {
    if (!arrange) return show(id);
    if (!first) return pick(id);
    if (first !== id)
      act("seats", {
        order: roster.map((m) =>
          m.id === first ? id : m.id === id ? first : m.id,
        ),
      });
    pick("");
  }
  return (
    <>
      <div className="officeScene">
        <canvas
          ref={canvas}
          aria-label={tr("像素办公室")}
          width={400}
          height={238}
        />
        {members.map((m, i) => (
          <button
            key={m.id}
            className={"station " + (first === m.id ? "chosen" : "")}
            style={{
              left: stations[i][0] / 4 + "%",
              top: (stations[i][1] + 16) / 2.38 + "%",
            }}
            onClick={() => select(m.id)}
            aria-label={m.name + " · " + tr(m.status)}
          >
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      {error && (
        <p className="bad">{tr("场景加载失败，仍可通过成员列表互动。")}</p>
      )}
      <div className="desks">
        {members.map((m) => (
          <button
            key={m.id}
            onClick={() => select(m.id)}
            aria-pressed={first === m.id}
          >
            <Face who={m.id} size={32} active={m.status !== "待命"} />
            <div>
              <b>{m.name}</b>
              <small>{tr(m.meeting ? "会议中" : m.status)}</small>
            </div>
          </button>
        ))}
      </div>
      <div className="row">
        <button
          className="pill"
          onClick={() => {
            pick("");
            toggle(!arrange);
          }}
        >
          {tr(arrange ? "完成调整" : "调整工位")}
        </button>
        <small>
          {tr(arrange ? "依次选择两位成员交换工位" : "点击成员查看动态或私信")}
        </small>
        {roster.length > 6 && (
          <>
            <div className="spacer" />
            <button disabled={!page} onClick={() => go(page - 1)}>
              ←
            </button>
            {page + 1}/{Math.ceil(roster.length / 6)}
            <button
              disabled={(page + 1) * 6 >= roster.length}
              onClick={() => go(page + 1)}
            >
              →
            </button>
          </>
        )}
      </div>
    </>
  );
}
