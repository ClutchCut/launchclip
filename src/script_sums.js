// The arithmetic in a script, worked out in code. A writer (a person or a
// model) gives the inputs and the expressions; this gives the results, and
// the script check holds the spoken figure to them. No eval: a small
// recursive-descent parser over numbers, names, + - * / ^ ( ) and a few
// functions.
//
//   evaluateSum("monthly * 12", { monthly: 100 }) → 1200
//   workSums({inputs: [{name, value}], steps: [{name, sum, said}]})
//     → {values, steps: [{name, sum, said, value, uses: [input names]}], problems: [text]}

const FUNCTIONS = Object.freeze({ round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, ln: Math.log, log10: Math.log10, exp: Math.exp });
const MAX_LENGTH = 300;
const MAX_DEPTH = 40;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The value of an expression over named numbers. Throws with what is wrong. */
export function evaluateSum(source, names = {}, used = new Set()) {
  const text = String(source ?? "").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");
  if (!text.trim()) throw new Error("the sum is empty");
  if (text.length > MAX_LENGTH) throw new Error(`the sum is longer than ${MAX_LENGTH} characters`);
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/^(),]))/y;
  let at = 0;
  while (at < text.length) {
    if (!text.slice(at).trim()) break;
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (!match) throw new Error(`cannot read "${text.slice(at).trim().slice(0, 12)}" in the sum`);
    tokens.push(match[1] !== undefined ? { number: Number(match[1]) } : match[2] !== undefined ? { name: match[2] } : { op: match[3] });
    at = pattern.lastIndex;
  }
  let index = 0;
  const is = (...ops) => tokens[index]?.op !== undefined && ops.includes(tokens[index].op);
  const expect = (op) => { if (!is(op)) throw new Error(`the sum is missing "${op}"`); index += 1; };
  const guard = (depth) => { if (depth > MAX_DEPTH) throw new Error("the sum is nested too deeply"); };
  function add(depth) {
    guard(depth);
    let left = multiply(depth);
    while (is("+", "-")) { const { op } = tokens[index++]; const right = multiply(depth); left = op === "+" ? left + right : left - right; }
    return left;
  }
  function multiply(depth) {
    let left = signed(depth);
    while (is("*", "/")) { const { op } = tokens[index++]; const right = signed(depth); left = op === "*" ? left * right : left / right; }
    return left;
  }
  function signed(depth) {
    guard(depth);
    if (is("-")) { index += 1; return -signed(depth + 1); }
    if (is("+")) { index += 1; return signed(depth + 1); }
    const base = atom(depth);
    if (is("^")) { index += 1; return base ** signed(depth + 1); }
    return base;
  }
  function atom(depth) {
    const token = tokens[index];
    if (!token) throw new Error("the sum stops too early");
    index += 1;
    if (token.number !== undefined) return token.number;
    if (token.name !== undefined) {
      if (is("(")) {
        if (!Object.hasOwn(FUNCTIONS, token.name)) throw new Error(`the sum uses ${token.name}(), which is not one of ${Object.keys(FUNCTIONS).join(", ")}`);
        index += 1;
        const args = [add(depth + 1)];
        while (is(",")) { index += 1; args.push(add(depth + 1)); }
        expect(")");
        return FUNCTIONS[token.name](...args);
      }
      if (!Object.hasOwn(names, token.name)) throw new Error(`the sum uses "${token.name}", which is not an input or an earlier step`);
      used.add(token.name);
      return Number(names[token.name]);
    }
    if (token.op === "(") { const inner = add(depth + 1); expect(")"); return inner; }
    throw new Error(`the sum has "${token.op}" where a number should be`);
  }
  const value = add(0);
  if (index < tokens.length) throw new Error("the sum has something left over; write * for multiply");
  if (!Number.isFinite(value)) throw new Error("the sum has no finite result");
  return value;
}

/** Work a script's sums out in order. Every step may use the inputs and the steps before it. */
export function workSums(sums) {
  const values = {};
  const problems = [];
  const roots = new Map();
  for (const input of sums?.inputs ?? []) {
    if (!NAME.test(String(input?.name ?? ""))) { problems.push(`the input "${input?.name ?? ""}" needs a name of letters and _ only`); continue; }
    if (!Number.isFinite(Number(input.value))) { problems.push(`the input ${input.name} has no number`); continue; }
    values[input.name] = Number(input.value);
    roots.set(input.name, new Set([input.name]));
  }
  const steps = [];
  for (const step of sums?.steps ?? []) {
    const used = new Set();
    try {
      if (!NAME.test(String(step?.name ?? ""))) throw new Error("it needs a name of letters and _ only");
      const value = evaluateSum(step.sum, values, used);
      const uses = new Set([...used].flatMap((name) => [...(roots.get(name) ?? [])]));
      values[step.name] = value;
      roots.set(step.name, uses);
      steps.push({ name: step.name, sum: step.sum, said: String(step.said ?? ""), value, uses: [...uses] });
    } catch (error) {
      problems.push(`the sum "${step?.name ?? "?"}" cannot be worked out: ${error.message}`);
    }
  }
  return { values, steps, problems };
}
