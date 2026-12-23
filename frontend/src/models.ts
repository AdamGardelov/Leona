// Model names as people read them. Ollama calls them qwen3.5:4b; the menus show what a model is good for,
// with its real name below. The labels come from the evals in tests/evals on the 8 GB card Leona runs on.
const labels: Record<string, string> = {
  'gemma4:e4b': 'Snabb',
  'qwen3.5:4b': 'Noggrann',
};

// qwen3.5:4b becomes Qwen 3.5 4B.
export function modelName(id: string) {
  const [family, variant] = id.replace(/:latest$/, '').split(':');
  const name = family
    .split('/')
    .pop()!
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
  return variant ? `${name} ${variant.toUpperCase()}` : name;
}

export function modelLabel(id: string) {
  return labels[id] ?? modelName(id);
}

// One line for native menus, where a second line is not possible.
export function modelOption(id: string) {
  return labels[id] ? `${labels[id]} · ${modelName(id)}` : modelName(id);
}
