import React, { createContext, useContext, useState, useEffect } from "react";
import { characters as palette, decorations } from "../shared/office.mjs";
import { tr } from "./locale";
const Looks = createContext<any>({});
export function Portraits({ p, api, children, style, className }) {
  const [images, set] = useState<any>({});
  const hashes = Object.values(p?.looks || {})
    .map((v: any) => v.hash)
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    let stale = false;
    if (hashes)
      api("portrait", { op: "images", project: p.id, room: p.rooms[0].id })
        .then((result) => {
          if (!stale) set(result);
        })
        .catch(() => {});
    else set({});
    return () => {
      stale = true;
    };
  }, [p?.id, hashes]);
  const value = Object.fromEntries(
    Object.entries(p?.looks || {}).map(([id, v]: any) => [
      id,
      { ...v, image: images[v.hash] },
    ]),
  );
  return (
    <Looks.Provider value={value}>
      <div style={style} className={className}>
        {children}
      </div>
    </Looks.Provider>
  );
}
export function useLooks() {
  return useContext(Looks);
}
// One observer per scroll container so the preload margin applies inside the feed.
const watchers = new WeakMap<Element, IntersectionObserver>();
const visibility = new WeakMap<Element, (visible: boolean) => void>();

export function ChatAvatar({ who, label, active, onClick }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const button = ref.current;
    const feed = button?.closest(".feed");
    if (!button || !feed || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    let observer = watchers.get(feed);
    if (!observer) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            visibility.get(entry.target)?.(entry.isIntersecting);
        },
        { root: feed, rootMargin: "360px 0px" },
      );
      watchers.set(feed, observer);
    }
    visibility.set(button, setVisible);
    observer.observe(button);
    return () => {
      visibility.delete(button);
      observer.unobserve(button);
    };
  }, []);
  return (
    <button className="avatar" ref={ref} aria-label={label} onClick={onClick}>
      {visible && <Face who={who} active={active} />}
    </button>
  );
}

export function Face({
  who,
  size = 42,
  active = false,
  shadow = false,
  bust = false,
  preview,
}: {
  who: string;
  size?: number;
  active?: boolean;
  shadow?: boolean;
  bust?: boolean;
  preview?: any;
}) {
  const look = useLooks()[who] || {};
  const { character = who, decoration, image } = preview || look;
  who = character;
  const [fur, bg, kind] = palette[who] || palette.Nori;
  const fox = who === "Momo",
    panda = who === "Pando",
    whale = who === "Dudu",
    bunny = who === "Pip",
    owl = who === "Olli";
  const ink = "#373235";
  return (
    <svg
      className={active ? "face active" : "face"}
      width={size}
      height={bust ? size * 1.26 : size}
      viewBox={bust ? "0 0 100 126" : "0 0 100 100"}
      aria-label={who}
    >
      {shadow && (
        <circle cx="50" cy={50 + 500 / size} r="49" fill="var(--line)" />
      )}
      <circle cx="50" cy="50" r="49" fill={bg} />
      {bust && (
        <g stroke={ink} strokeWidth="2.8" strokeLinejoin="round">
          <path d="M19 118Q17 72 50 75Q84 72 81 118Z" fill={fur} />
          <path d="M28 118Q27 90 50 91Q73 90 72 118" fill="#fffbec" />
          <path d="M26 83Q50 97 74 83L71 94Q50 105 29 94Z" fill="#4aaf9e" />
          <ellipse cx="79" cy="106" rx="10" ry="12" fill={fur} />
          <g className={active ? "pawMotion" : ""}>
            <ellipse cx="20" cy="106" rx="10" ry="12" fill={fur} />
          </g>
        </g>
      )}
      {image ? (
        <image
          href={image}
          x="7"
          y="7"
          width="86"
          height="86"
          style={{ clipPath: "circle(42% at 50% 50%)" }}
        />
      ) : (
        <>
          <g
            stroke={ink}
            strokeWidth="2.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {[false, true].map((i) => (
              <g
                key={String(i)}
                transform={i ? "translate(100) scale(-1,1)" : ""}
              >
                {fox && (
                  <>
                    <path d="M16 51Q8 8 17 12L44 31" fill={fur} />
                    <path d="M20 40L18 22L31 34" fill="#ffad9a" stroke="none" />
                  </>
                )}
                {bunny && (
                  <>
                    <ellipse
                      cx="34"
                      cy="29"
                      rx="11"
                      ry="25"
                      fill={fur}
                      transform="rotate(-12 34 29)"
                    />
                    <ellipse
                      cx="34"
                      cy="28"
                      rx="5"
                      ry="17"
                      fill="#ffb5bd"
                      stroke="none"
                      transform="rotate(-12 34 29)"
                    />
                  </>
                )}
                {["bear", "otter"].includes(kind) && (
                  <>
                    <circle
                      cx="24"
                      cy="31"
                      r={kind === "bear" ? 15 : 10}
                      fill={fur}
                    />
                    <circle
                      cx="24"
                      cy="31"
                      r="7"
                      fill="#f6bdab"
                      stroke="none"
                    />
                  </>
                )}
                {kind === "frog" && (
                  <circle cx="30" cy="35" r="17" fill={fur} />
                )}
                {kind === "cat" && (
                  <>
                    <path d="M13 53L16 13L42 32" fill={fur} />
                    <path d="M19 38L21 22L33 32" fill="#ffbfbc" stroke="none" />
                  </>
                )}
                {kind === "axolotl" && (
                  <path
                    d="M18 68 Q-1 70 7 59L13 56Q-5 46 10 45L17 48Q2 25 16 32L28 46"
                    fill="#df5270"
                  />
                )}
                {panda && <circle cx="24" cy="31" r="14" fill={ink} />}
                {owl && <path d="M17 50L11 18L42 30" fill={fur} />}
                {whale && <path d="M18 58Q-5 49 9 73L22 77" fill={fur} />}
              </g>
            ))}
            {whale && (
              <path
                d="M48 26Q28 6 44 9Q52 9 50 23Q58 4 65 13Q69 20 52 24"
                fill="#86d5ff"
              />
            )}
            <path
              d={
                bunny
                  ? "M12 65Q13 35 50 35Q88 35 88 65C88 96 12 96 12 65Z"
                  : "M11 61Q12 26 50 26Q88 26 89 61C89 96 11 96 11 61Z"
              }
              fill={fur}
            />
            {kind === "cat" && (
              <path
                d="M17 64L4 60M18 69L5 72M82 64L96 60M82 69L95 72M43 27L45 36M54 27L53 36"
                fill="none"
              />
            )}
            {kind === "penguin" && (
              <path
                d="M17 63Q23 25 50 46Q78 25 83 63Q80 85 50 86Q20 85 17 63"
                stroke="none"
                fill="#fff9ec"
              />
            )}
            {kind === "chick" && (
              <path d="M42 28Q25 7 50 20Q72 4 59 28" fill={fur} />
            )}
            {kind === "frog" && (
              <path d="M24 36Q30 29 36 36M64 36Q70 29 76 36" fill="none" />
            )}
            {["bear", "otter"].includes(kind) && (
              <ellipse
                cx="50"
                cy="66"
                rx={kind === "otter" ? 24 : 16}
                ry="13"
                fill="#ffe5c1"
                stroke="none"
              />
            )}
            {fox && (
              <path
                d="M13 56Q31 52 50 69Q68 52 87 56C91 95 9 95 13 56"
                stroke="none"
                fill="#fff8e8"
              />
            )}
            {whale && (
              <path
                d="M19 73Q50 59 81 73Q51 96 19 73"
                stroke="none"
                fill="white"
              />
            )}
            {[32, 68].map((x) => (
              <g key={x}>
                {panda && (
                  <ellipse
                    cx={x}
                    cy="54"
                    rx="10"
                    ry="13"
                    fill="#433e43"
                    transform={
                      "rotate(" + (x < 50 ? 28 : -28) + " " + x + " 54)"
                    }
                  />
                )}
                {owl && <circle cx={x} cy="53" r="16" fill="#fff5da" />}
                <ellipse
                  cx={x}
                  cy="54"
                  rx="4"
                  ry="5.4"
                  fill={panda ? "white" : ink}
                  stroke="none"
                />
                <circle
                  cx={x - 1}
                  cy="52"
                  r="1.5"
                  fill={panda ? ink : "white"}
                  stroke="none"
                />
                <ellipse
                  cx={x < 50 ? 23 : 77}
                  cy="66"
                  rx="6.4"
                  ry="3.6"
                  fill="#ff958e"
                  opacity=".83"
                  stroke="none"
                />
              </g>
            ))}
            {["chick", "penguin"].includes(kind) ? (
              <path d="M39 62 Q50 54 61 62 Q50 76 39 62Z" fill="#ffa632" />
            ) : owl ? (
              <path d="M45 59L55 59L50 66Z" fill="#ffa444" />
            ) : (
              <>
                <path d="M43 63Q46 69 50 63Q54 69 57 63" fill="none" />
                {!whale && <path d="M47 60L53 60L50 63Z" fill={ink} />}
              </>
            )}
            {fox && <path d="M42 33L45 37M51 31L53 36" stroke="#ffda97" />}
          </g>
        </>
      )}
      <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
        {decoration === "leaf" && (
          <path
            d="M48 30Q20 26 28 7Q47 7 48 25Q55 2 74 7Q73 25 48 30"
            fill="#8aca76"
          />
        )}
        {decoration === "star" && (
          <path
            d="M74 12L80 22L92 22L84 31L87 43L75 37L64 43L66 31L58 22L69 22Z"
            fill="#ffe071"
          />
        )}
        {decoration === "bow" && (
          <>
            <path d="M72 26Q41 2 56 38L72 31Q102 50 90 16Z" fill="#fb8895" />
            <circle cx="73" cy="28" r="6" fill="#ffe0d2" />
          </>
        )}
        {decoration === "headphones" && (
          <>
            <path d="M9 58C3 1 97 1 91 58" fill="none" strokeWidth="6" />
            {[4, 84].map((x) => (
              <rect
                key={x}
                x={x}
                y="44"
                width="13"
                height="25"
                rx="6"
                fill="#77cec3"
              />
            ))}
          </>
        )}
      </g>
    </svg>
  );
}
export const ids = Object.keys(palette);
export function Squad() {
  return (
    <div className="squad">
      {["Olli", "Pando", "Momo", "Pip", "Dudu"].map((v, i) => (
        <Face key={v} who={v} shadow size={[64, 83, 102, 83, 64][i]} />
      ))}
    </div>
  );
}
export function Customize({ a, act }) {
  const current = useLooks()[a.id];
  const [open, toggle] = useState(false),
    [style, set] = useState<any>(null),
    [error, warn] = useState("");
  const look = style ||
    current || {
      character: ids.includes(a.id) ? a.id : "Nori",
      decoration: "plain",
    };
  async function upload(file: File) {
    warn("");
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5000000
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      const side = Math.min(bitmap.width, bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 96;
      canvas
        .getContext("2d")!
        .drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          96,
          96,
        );
      bitmap.close();
      set({ ...look, image: canvas.toDataURL(), hash: undefined });
    } catch {
      warn(tr("请上传不超过 5 MB 的 PNG、JPEG 或 WebP"));
    }
  }
  if (!open)
    return <button onClick={() => toggle(true)}>{tr("装扮角色")}</button>;
  return (
    <div className="wardrobe">
      <Face who={a.id} preview={look} bust active size={92} />
      <div className="characters">
        {ids.map((id) => (
          <button
            key={id}
            title={id}
            aria-pressed={!look.image && id === look.character}
            onClick={() => set({ character: id, decoration: look.decoration })}
          >
            <Face who={id} preview={{ character: id }} size={44} />
          </button>
        ))}
      </div>
      <select
        aria-label={tr("装饰")}
        value={look.decoration}
        onChange={(e) => set({ ...look, decoration: e.target.value })}
      >
        {decorations.map((id, i) => (
          <option key={id} value={id}>
            {tr(["无装饰", "嫩芽", "星星", "蝴蝶结", "耳机"][i])}
          </option>
        ))}
      </select>
      <label>
        {tr("上传头像")}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            if (e.target.files?.[0]) void upload(e.target.files[0]);
          }}
        />
      </label>
      {error && <p className="bad">{error}</p>}
      <button
        className="primary"
        onClick={async () => {
          if (
            await act("portrait", {
              member: a.id,
              character: look.character,
              decoration: look.decoration,
              image: look.hash ? undefined : look.image,
              keep: !!look.hash,
            })
          ) {
            toggle(false);
            set(null);
          }
        }}
      >
        {tr("保存装扮")}
      </button>
    </div>
  );
}
