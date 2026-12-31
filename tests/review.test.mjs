import { test } from "node:test";
import assert from "node:assert/strict";
import { independentReviewers } from "../server/review.mjs";

test("reviewers exclude past implementers, current owners and prospective handoffs", () => {
  const team = ["old", "current", "next", "other", "last"].map((id) => ({
    id,
  }));
  const room = { implementers: ["old"], tasks: [{ owner: "current" }] };
  assert.deepEqual(independentReviewers(team, room), ["next", "other", "last"]);
  assert.deepEqual(independentReviewers(team, room, [{ owner: "next" }]), [
    "current",
    "other",
    "last",
  ]);
  assert.deepEqual(independentReviewers([...team, team[4]], room), [
    "next",
    "other",
    "last",
  ]);
  assert.equal(room.tasks[0].owner, "current");
});
