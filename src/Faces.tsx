const palette = {
  Momo: ["#ff9c50", "#ffe3c6"],
  Pando: ["#faf9f2", "#cdebe1"],
  Dudu: ["#6eadee", "#dcedff"],
  Pip: ["#fff6f5", "#ffdbe8"],
  Olli: ["#b593da", "#e9e0fa"],
};
export function Face({
  who,
  size = 42,
  active = false,
}: {
  who: string;
  size?: number;
  active?: boolean;
}) {
  const [fur, bg] = palette[who] || ["#80cfaa", "#def2da"];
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
      height={size}
      viewBox="0 0 100 100"
      aria-label={who}
    >
      <circle cx="50" cy="50" r="49" fill={bg} />
      <g
        stroke={ink}
        strokeWidth="2.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {[false, true].map((i) => (
          <g key={String(i)} transform={i ? "translate(100) scale(-1,1)" : ""}>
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
        {fox && (
          <path
            d="M13 56Q31 52 50 69Q68 52 87 56C91 95 9 95 13 56"
            stroke="none"
            fill="#fff8e8"
          />
        )}
        {whale && (
          <path d="M19 73Q50 59 81 73Q51 96 19 73" stroke="none" fill="white" />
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
                transform={"rotate(" + (x < 50 ? 28 : -28) + " " + x + " 54)"}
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
        {owl ? (
          <path d="M45 59L55 59L50 66Z" fill="#ffa444" />
        ) : (
          <>
            <path d="M43 63Q46 69 50 63Q54 69 57 63" fill="none" />
            {!whale && <path d="M47 60L53 60L50 63Z" fill={ink} />}
          </>
        )}
        {fox && <path d="M42 33L45 37M51 31L53 36" stroke="#ffda97" />}
      </g>
    </svg>
  );
}
export const ids = Object.keys(palette);
export function Squad() {
  return (
    <div className="squad">
      {["Olli", "Pando", "Momo", "Pip", "Dudu"].map((v, i) => (
        <Face key={v} who={v} size={[64, 83, 102, 83, 64][i]} />
      ))}
    </div>
  );
}
