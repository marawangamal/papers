import { authorArrayLiteral } from "./author.ts";

Deno.test("an author is always one literal PostgreSQL array element", () => {
  const examples = [
    ["Yoshua Bengio", '{"Yoshua Bengio"}'],
    ["Lee, Alex", '{"Lee, Alex"}'],
    ['A "B" C', String.raw`{"A \"B\" C"}`],
    [String.raw`A\B`, String.raw`{"A\\B"}`],
    ["NULL", '{"NULL"}'],
  ];
  for (const [name, expected] of examples) {
    const actual = authorArrayLiteral(name);
    if (actual !== expected) {
      throw new Error(`Expected ${expected}, got ${actual}`);
    }
  }
});
