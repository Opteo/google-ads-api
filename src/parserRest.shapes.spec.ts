import { setFlagsFromString } from "node:v8";
import { decamelizeKeys } from "./parserRest.js";

// Run in a separate Jest environment because this fills the transition table for {}.
it("shares hidden classes for repeated REST rows and nested messages when {} is full", () => {
  setFlagsFromString("--allow-natives-syntax");
  const sameMap = new Function("a", "b", "return %HaveSameMap(a, b)");
  setFlagsFromString("--no-allow-natives-syntax");

  function holder(key: string) {
    const obj: Record<string, number> = {};
    obj[key] = 1;
    return obj;
  }

  const holders = [];
  for (let i = 0; i < 3000; i++) {
    const key = "parser_rest_" + i;
    const row = holder(key);
    if (!sameMap(row, holder(key))) break;
    holders.push(row);
  }

  // Fresh keys avoid depending on which transitions other imports already used.
  const rows = Array.from({ length: 50 }, () =>
    decamelizeKeys({
      newResource: { newMessage: {} },
      metrics: { clicks: "3" },
    })
  );
  expect(sameMap(holder("unseen_key"), holder("unseen_key"))).toBe(false);
  expect(rows[0]).toStrictEqual({
    new_resource: { new_message: {} },
    metrics: { clicks: 3 },
  });
  expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
  expect(Object.getPrototypeOf(rows[0].new_resource)).toBe(Object.prototype);
  expect(rows.every((row) => sameMap(row, rows[0]))).toBe(true);
  expect(
    rows.every((row) => sameMap(row.new_resource, rows[0].new_resource))
  ).toBe(true);
  holders.length = 0;
});
