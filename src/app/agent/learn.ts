export type Skill = {
  examples: string[];
  action: "reply" | "task" | "note" | "list";
  text: string;
};
export type Vector = Record<string, number>;
export const words = (s: string) =>
  s
    .toLowerCase()
    .normalize()
    .match(/[\p{L}\p{N}]+/gu) || [];
function features(s: string) {
  const v: Vector = {};
  for (const w of words(s)) {
    v["w:" + w] = 2;
    const token = "^" + w + "$";
    for (let j = 0; j + 3 <= token.length; j++)
      v["g:" + token.slice(j, j + 3)] = 1;
  }
  return v;
}
function unit(v: Vector) {
  const n = Math.sqrt(Object.values(v).reduce((a, b) => a + b * b, 0)) || 1;
  for (const k in v) v[k] /= n;
  return v;
}
export function train(skills: Skill[]) {
  const groups = skills.map((s) => s.examples.map(features));
  const idf: Vector = {};
  let count = 0;
  for (const group of groups)
    for (const sample of group) {
      count++;
      for (const key in sample) idf[key] = (idf[key] || 0) + 1;
    }
  for (const key in idf) idf[key] = 1 + Math.log((count + 1) / (1 + idf[key]));
  const centers = groups.map((group) => {
    const center: Vector = {};
    for (const sample of group) {
      for (const k in sample) sample[k] *= idf[k];
      unit(sample);
      for (const k in sample) center[k] = (center[k] || 0) + sample[k];
    }
    return unit(center);
  });
  return { idf, centers };
}
export function predict(
  text: string,
  skills: Skill[],
  model: ReturnType<typeof train>,
) {
  const v = features(text);
  for (const k in v) v[k] *= model.idf[k] || 1;
  unit(v);
  const scores = model.centers
    .map((center, index) => {
      const exact = skills[index].examples.some(
        (s) => words(s).join(" ") === words(text).join(" "),
      );
      let dot = 0;
      for (const k in v) dot += v[k] * (center[k] || 0);
      return { index, score: exact ? 2 : dot };
    })
    .sort((a, b) => b.score - a.score);
  const best = scores[0];
  return best &&
    best.score >= 0.43 &&
    best.score - (scores[1]?.score || 0) > 0.07
    ? skills[best.index]
    : undefined;
}
export function validate(raw: unknown): Skill[] {
  if (!Array.isArray(raw) || raw.length > 100)
    throw Error("Допустимо до 100 навичок.");
  const seen = new Set<string>();
  return raw.map((s) => {
    if (
      !s ||
      !["reply", "task", "note", "list"].includes(s.action) ||
      typeof s.text !== "string" ||
      s.text.length > 1000 ||
      (!s.text.trim() && s.action === "reply") ||
      !Array.isArray(s.examples) ||
      !s.examples.length ||
      s.examples.length > 20
    )
      throw Error(
        "Додайте 1–20 прикладів та заповніть відповідь (до 1000 символів).",
      );
    const examples = s.examples.map((x: unknown) => {
      if (
        typeof x !== "string" ||
        x.length > 120 ||
        x.includes(":") ||
        !words(x).length
      )
        throw Error(
          "Приклад має містити слова без двокрапки, до 120 символів.",
        );
      const key = words(x).join(" ");
      if (seen.has(key)) throw Error("Цей приклад уже є: " + x);
      seen.add(key);
      return x.trim();
    });
    return { examples, action: s.action, text: s.text.trim() };
  });
}
