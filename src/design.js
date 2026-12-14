const allowedShapes = new Set(["spiral", "orb", "long", "forked"]);

export function parseDesign(markdown) {
  const block = markdown.match(/```json\s*([\s\S]*?)```/);
  if (!block) throw new Error("No fenced JSON block was found.");
  let data;
  try {
    data = JSON.parse(block[1]);
  } catch {
    throw new Error("The fenced JSON block is malformed.");
  }
  if (data?.schemaVersion !== 1 || !allowedShapes.has(data.shell) || !allowedShapes.has(data.tentacle)) {
    throw new Error("Unsupported version or shape. Use schema version 1 and the listed shapes.");
  }
  return { shell: data.shell, tentacle: data.tentacle };
}
