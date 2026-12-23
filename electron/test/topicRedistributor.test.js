import assert from "node:assert/strict";
import test from "node:test";
import { resolveRedistributedTopic } from "../services/topicRedistributor.js";

test("resolveRedistributedTopic uses first tag for Imported and sub-tag when dividing an existing section", async () => {
  const fromImported = await resolveRedistributedTopic(
    {
      title: "3Sum",
      topic: "Imported",
      difficulty: "Medium",
      metadata: { tags: ["Array", "Two Pointers", "Sorting"] },
    },
    { divideSection: "Imported" },
  );
  assert.equal(fromImported.topic, "Array");

  const dividedFromArrays = await resolveRedistributedTopic(
    {
      title: "3Sum",
      topic: "Arrays",
      difficulty: "Medium",
      metadata: { tags: ["Array", "Two Pointers", "Sorting"] },
    },
    { divideSection: "Arrays" },
  );
  assert.equal(dividedFromArrays.topic, "Two Pointers");
});
