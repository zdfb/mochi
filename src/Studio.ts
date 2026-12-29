import "pixi.js/unsafe-eval";
import { CanvasRenderer, Container, Sprite, Texture } from "pixi.js";
import { characters, renderLoop } from "../shared/office.mjs";
const ink = "#54434c",
  wood = "#c27d58",
  light = "#ffe7b9",
  plant = "#538b68";
export const stations = [
  [151, 103],
  [249, 103],
  [82, 137],
  [318, 137],
  [151, 171],
  [249, 171],
];
function pixels(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  function rect(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), width, height);
  }
  function iso(x, y, r, s, color) {
    for (let i = -s; i <= s; i++) {
      const d = Math.floor(r * (1 - Math.abs(i) / s));
      rect(x - d, y + i, d * 2 + 1, 1, color);
    }
  }
  function box(x, y, r, s, d, top, side) {
    for (let i = d; i > 0; i--) iso(x, y + i, r, s, side);
    iso(x, y, r, s, top);
  }
  function pot(x, y) {
    rect(x - 5, y - 10, 10, 10, "#b56d50");
    rect(x - 6, y - 10, 12, 3, "#ffb073");
    rect(x - 5, y - 6, 3, 5, "#ec9665");
    for (let i = -1; i <= 1; i++) {
      rect(x + i * 5 - 3, y - 19 + Math.abs(i) * 4, 6, 6, plant);
      rect(x + i * 5 - 2, y - 21 + Math.abs(i) * 4, 4, 5, "#96c66b");
      rect(x + i * 3 - 1, y - 14, 3, 5, plant);
    }
  }
  return { c, ctx, rect, box, pot, iso };
}
function room(count) {
  const { c, rect, iso, box, pot } = pixels(400, 238);
  rect(0, 0, 400, 238, "#e4f0e2");
  for (let i = 0; i < 83; i++)
    rect((i * 143) % 400, (i * 37) % 238, 2, 2, "#cadecb");
  iso(200, 148, 191, 88, "#bad4c0");
  box(200, 137, 187, 87, 10, "#fae7c3", "#b37356");
  box(200, 137, 187, 87, 6, "#f2d3a5", "#df9767");
  for (let u = 0; u < 10; u++)
    for (let v = 0; v < 10; v++)
      iso(
        200 + (u - v) * 18,
        56 + (u + v) * 9,
        17,
        8,
        (u + v) % 2 ? "#f9debb" : "#f7d7ab",
      );
  for (const side of [-1, 1]) {
    for (let i = 0; i < 187; i++) {
      const x = 200 + side * i,
        y = 50 + Math.floor((i * 87) / 187);
      rect(x, y - 44, 1, 45, side === 1 ? "#bad4c2" : "#d2e1c5");
      rect(x, y - 45, 1, 3, "#fff4ce");
      rect(x, y - 42, 1, 2, "#a47b61");
      rect(x, y - 5, 1, 5, wood);
      rect(x, y - 6, 1, 2, light);
      if (i > 24 && i < 115) {
        rect(x, y - 37, 1, 27, wood);
        rect(x, y - 35, 1, 22, "#9cd4ec");
        rect(x, y - 26, 1, 12, "#c4ebf2");
        if (i % 26 < 13) rect(x, y - 20, 1, 6, "#9ccf9d");
        if (i % 22 < 2) rect(x, y - 36, 1, 26, "#fff9de");
        rect(x, y - 24, 1, 1, "#fff9de");
        rect(x, y - 12, 1, 3, "#fff0c7");
      }
      if (i >= 130 && i < 161) {
        rect(x, y - 32, 1, 22, wood);
        rect(x, y - 30, 1, 17, light);
        if (i % 9 > 2)
          rect(x, y - 27 + (i % 3), 1, 7, side === 1 ? "#f39d86" : "#77b1a2");
      }
    }
  }
  for (const [x, y] of [
    [38, 138],
    [362, 138],
    [200, 68],
    [108, 173],
    [292, 173],
  ])
    pot(x, y);
  iso(200, 140, 49, 24, "#da9569");
  iso(200, 139, 48, 23, "#6ea89d");
  iso(200, 139, 43, 20, "#a9d5be");
  iso(200, 139, 39, 18, "#83bfb0");
  box(200, 129, 29, 13, 11, "#ffe4aa", wood);
  box(200, 128, 27, 12, 2, "#ffeccb", "#d79c61");
  pot(206, 128);
  rect(185, 126, 9, 5, "#fff");
  rect(186, 127, 6, 1, "#a5a5ae");
  rect(186, 129, 4, 1, "#a5a5ae");
  for (const [x, y] of stations.slice(count)) {
    box(x, y, 21, 9, 8, "#f3c485", "#b17c5d");
    box(x, y - 6, 20, 9, 6, "#ffe9bf", "#e49966");
    pot(x - 4, y - 7);
    rect(x + 4, y - 15, 9, 7, "#98aa96");
    rect(x + 3, y - 15, 11, 2, light);
  }
  for (const [x, y] of stations.slice(0, count)) {
    iso(x, y + 9, 32, 12, "#dbb98f");
    rect(x - 12, y - 20, 24, 22, ink);
    rect(x - 11, y - 19, 22, 17, "#bb8880");
  }
  return c;
}
function desk(flip, working) {
  const { c, rect, box } = pixels(74, 50);
  for (const x of [8, 33, 62]) {
    rect(x, 20, 4, 15, wood);
    rect(x, 32, 4, 3, ink);
  }
  box(37, 19, 36, 14, 4, "#ffe0a3", wood);
  box(37, 18, 34, 13, 1, "#ffe8bb", "#f9b673");
  const x = flip ? 19 : 37;
  rect(x + 6, 16, 6, 7, ink);
  rect(x + 3, 21, 13, 2, ink);
  rect(x, 5, 19, 14, ink);
  rect(x + 2, 7, 15, 10, working ? "#225367" : "#506071");
  for (let i = 0; i < 3; i++)
    rect(
      x + 4,
      9 + i * 2,
      10 - i * 2,
      1,
      working ? ["#80f0d0", "#ffbda0", "#c7edff"][i] : "#97afbc",
    );
  const cup = flip ? 48 : 20;
  rect(cup, 13, 6, 7, "#f2a28e");
  rect(cup, 13, 6, 2, "#975e54");
  rect(cup + 6, 15, 2, 3, wood);
  return c;
}
function animal(look, blink, image) {
  const { c, ctx, rect } = pixels(38, 42);
  const [fur, , kind] = characters[look.character] || characters.Nori;
  rect(10, 25, 18, 16, ink);
  rect(11, 26, 16, 13, fur);
  rect(14, 32, 10, 7, "#fff0d7");
  for (const i of [-1, 1]) {
    const x = 19 + i * 9;
    if (
      ["fox", "cat", "owl", "bunny", "panda", "otter", "bear", "frog"].includes(
        kind,
      )
    ) {
      const y = kind === "bunny" ? 1 : 7;
      rect(x - 4, y, 8, 16, ink);
      rect(x - 3, y + 1, 6, 14, kind === "panda" ? ink : fur);
      if (["bunny", "fox", "cat"].includes(kind))
        rect(x - 1, y + 3, 3, 8, "#fbaca5");
    }
    if (["axolotl", "whale"].includes(kind)) rect(17 + i * 16, 17, 5, 7, fur);
  }
  if (kind === "whale" || kind === "chick") {
    rect(18, 6, 2, 7, fur);
    rect(14, 6, 10, 3, fur);
  }
  rect(5, 15, 28, 14, ink);
  rect(8, 12, 22, 20, ink);
  rect(11, 10, 16, 23, ink);
  rect(6, 16, 26, 12, fur);
  rect(9, 13, 20, 18, fur);
  rect(12, 11, 14, 21, fur);
  if (["fox", "penguin", "otter", "bear"].includes(kind))
    rect(12, 24, 14, 6, "#fff2dc");
  for (const x of [12, 24]) {
    if (["owl", "panda", "penguin"].includes(kind))
      rect(x - 2, 17, 7, 8, kind === "panda" ? ink : "#fff0da");
    rect(x, 20, 3, blink ? 1 : 4, kind === "panda" ? "#fff" : ink);
    rect(x + (x < 17 ? -2 : 2), 25, 4, 2, "#ee9381");
  }
  rect(
    18,
    24,
    3,
    2,
    ["owl", "penguin", "chick"].includes(kind) ? "#ea883b" : ink,
  );
  if (image) ctx.drawImage(image, 6, 7, 26, 25);
  if (look.decoration === "leaf") {
    rect(18, 6, 3, 7, plant);
    rect(19, 4, 8, 4, "#74bb6e");
  }
  if (look.decoration === "star") {
    rect(26, 6, 4, 11, "#f4b930");
    rect(23, 9, 10, 4, "#ffda6d");
  }
  if (look.decoration === "bow") {
    rect(21, 7, 12, 6, "#e15e81");
    rect(26, 9, 3, 3, "#ffd9ab");
  }
  if (look.decoration === "headphones") {
    rect(9, 9, 20, 3, ink);
    for (const x of [3, 30]) {
      rect(x, 16, 5, 11, ink);
      rect(x + 1, 18, 3, 7, "#70b7bc");
    }
  }
  return c;
}
export async function studio(canvas: HTMLCanvasElement) {
  const renderer = new CanvasRenderer();
  await renderer.init({
    canvas,
    width: 400,
    height: 238,
    resolution: 1,
    antialias: false,
    background: "#e4f0e2",
  });
  const stage = new Container();
  const add = (c, x, y) => {
    const sprite = new Sprite(Texture.from(c, true));
    sprite.position.set(x, y);
    stage.addChild(sprite);
    return sprite;
  };
  let count = 0;
  let actors: any[] = [],
    tick = 0,
    disposed = false,
    revision = 0;
  function draw() {
    tick++;
    actors.forEach(({ body, blink, mark, working, meeting, y }, i) => {
      const move = working && (tick + i) % 3 === 0 ? 2 : 0;
      body.y = blink.y = y - move;
      blink.visible = (tick + i * 3) % 24 === 0;
      body.visible = !blink.visible;
      mark.y = y - 7 - (meeting ? tick % 3 : 0);
    });
    renderer.render(stage);
    canvas.dataset.frames = String(tick);
  }
  const loop = renderLoop(draw);
  function refresh() {
    loop.show(!document.hidden, canvas.dataset.motion === "true");
  }
  document.addEventListener("visibilitychange", refresh);
  async function update(members, looks, motion) {
    const current = ++revision;
    const images = await Promise.all(
      members.map(async (m) => {
        const src = looks[m.id]?.image;
        if (!src) return;
        const img = new Image();
        img.src = src;
        try {
          await img.decode();
          return img;
        } catch {
          return;
        }
      }),
    );
    if (disposed || current !== revision) return;
    if (count !== members.length) {
      if (stage.children.length)
        stage
          .removeChildren()
          .forEach((s) => s.destroy({ texture: true, textureSource: true }));
      count = members.length;
      add(room(count), 0, 0);
    }
    if (stage.children.length > 1)
      stage
        .removeChildren(1)
        .forEach((s) => s.destroy({ texture: true, textureSource: true }));
    actors = members.map((m, i) => {
      const [x, base] = stations[i],
        y = base - 42,
        look = looks[m.id] || { character: m.id };
      const body = add(animal(look, false, images[i]), x - 19, y);
      const blink = add(animal(look, true, images[i]), x - 19, y);
      const working = m.status !== "待命";
      add(desk(x > 200, working), x - 37, base - 12);
      const { c, rect } = pixels(17, 11);
      if (working) {
        rect(1, 0, 15, 8, m.meeting ? "#fff" : "#d5ffb3");
        rect(3, 7, 3, 3, "#fff");
        for (const j of [4, 8, 12]) rect(j, 3, 2, 2, ink);
      }
      const mark = add(c, x + 7, y - 7);
      return { body, blink, mark, working, meeting: m.meeting, y };
    });
    canvas.dataset.motion = String(motion);
    refresh();
  }
  return {
    update,
    close() {
      disposed = true;
      loop.close();
      document.removeEventListener("visibilitychange", refresh);
      stage.destroy({ children: true, texture: true, textureSource: true });
      renderer.destroy(false);
    },
  };
}
