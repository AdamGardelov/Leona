// Models write formulas in several ways: $x$, $$x$$, \(x\) and \[x\]. The Markdown parser is told only about
// double dollars, so a price such as "$5 och $10" stays text; this turns the other forms into those.
const code = /(^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\2[ \t]*$|$(?![\s\S]))|`+[^`\n]*`+)/gm;

export function hasMath(text: string) {
  return /\$|\\\(|\\\[/.test(text);
}

function block(indent: string, formula: string) {
  const lines = formula
    .trim()
    .split('\n')
    .map((line) => indent + line.trim());
  return `\n${indent}$$\n${lines.join('\n')}\n${indent}$$\n`;
}

function convert(text: string) {
  return (
    text
      .replace(/^([ \t]*)\\\[([\s\S]+?)\\\][ \t]*$/gm, (_, indent, formula) =>
        block(indent, formula),
      )
      .replace(/^([ \t]*)\$\$([\s\S]+?)\$\$[ \t]*$/gm, (_, indent, formula) =>
        block(indent, formula),
      )
      .replace(/\\\[(.+?)\\\]/g, (_, formula) => `$$${formula.trim()}$$`)
      .replace(/\\\((.+?)\\\)/g, (_, formula) => `$$${formula.trim()}$$`)
      // A single dollar opens a formula only right before a character and closes it right after one, and
      // never before a digit: the rule Pandoc uses to tell formulas from prices.
      .replace(
        /(^|[^\\$\w])\$(?![\s$])((?:\\.|[^$\\\n])*?[^\s$\\])\$(?![\d$])/gm,
        (_, before, formula) => `${before}$$${formula}$$`,
      )
  );
}

export function normaliseMath(text: string) {
  let result = '';
  let end = 0;
  for (const match of text.matchAll(code)) {
    result += convert(text.slice(end, match.index)) + match[0];
    end = match.index + match[0].length;
  }
  return result + convert(text.slice(end));
}
