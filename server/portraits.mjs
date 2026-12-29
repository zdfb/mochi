import { characters, decorations } from "../shared/office.mjs";
import { createHash } from "node:crypto";
export function portraits(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS portraits(project TEXT,member TEXT,hash TEXT,body TEXT,PRIMARY KEY(project,member))",
  );
  return function (p, team, data) {
    if (data.op === "images")
      return Object.fromEntries(
        db
          .prepare("SELECT hash,body FROM portraits WHERE project=?")
          .all(p.id)
          .map((row) => [row.hash, row.body]),
      );
    const { member, character, decoration, image } = data;
    if (
      !team.some((a) => a.id === member) ||
      !Object.hasOwn(characters, character) ||
      !decorations.includes(decoration)
    )
      throw Error("角色设置无效");
    const looks = (p.looks ??= {});
    const look = { character, decoration };
    if (image) {
      if (
        typeof image !== "string" ||
        image.length > 60000 ||
        !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(image)
      )
        throw Error("头像格式无效");
      const bytes = Buffer.from(image.split(",")[1], "base64");
      if (
        bytes.length < 32 ||
        bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
        bytes.readUInt32BE(16) !== 96 ||
        bytes.readUInt32BE(20) !== 96
      )
        throw Error("请上传 96px PNG");
      look.hash = createHash("sha256").update(bytes).digest("hex");
      db.prepare("INSERT OR REPLACE INTO portraits VALUES(?,?,?,?)").run(
        p.id,
        member,
        look.hash,
        image,
      );
    } else if (data.keep && looks[member]?.hash) look.hash = looks[member].hash;
    else
      db.prepare("DELETE FROM portraits WHERE project=? AND member=?").run(
        p.id,
        member,
      );
    looks[member] = look;
    return true;
  };
}
