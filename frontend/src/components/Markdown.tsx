import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { hasMath, normaliseMath } from '../mathText';
import { CodeBlock, labelActivities } from './CodeBlock';

type Katex = typeof import('katex').default;
let katex: Katex | null = null;

// Drawn straight into the page: KaTeX's HTML output has style attributes, which the content security policy
// stops. A formula that cannot be read is shown as it was written.
function Formula({ tex, display }: { tex: string; display: boolean }) {
  const element = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (element.current) {
      katex?.render(tex, element.current, {
        displayMode: display,
        throwOnError: false,
        errorColor: 'inherit',
      });
    }
  }, [tex, display]);
  return <span ref={element} />;
}

// Fenced code becomes a labelled block with a copy button; draft blocks become a message card.
const components: Components = {
  img: () => null,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  code: ({ className, children }) =>
    className?.includes('math-inline') ? (
      <Formula tex={String(children)} display={false} />
    ) : (
      <code className={className}>{children}</code>
    ),
  pre: ({ node, children }) => {
    const code = node?.children[0];
    if (code?.type !== 'element' || code.tagName !== 'code') {
      return <pre>{children}</pre>;
    }
    const classes = code.properties.className;
    const language = Array.isArray(classes)
      ? (classes
          .map(String)
          .find((c) => c.startsWith('language-'))
          ?.slice(9) ?? '')
      : '';
    const text = code.children.map((child) => (child.type === 'text' ? child.value : '')).join('');
    if (Array.isArray(classes) && classes.includes('math-display')) {
      return <Formula tex={text} display />;
    }
    return <CodeBlock lang={language} code={text.replace(/\n$/, '')} />;
  },
};

type Plugins = Pick<Options, 'remarkPlugins'>;
const plain: Plugins = { remarkPlugins: [remarkGfm] };
let withMath: Plugins | null = null;
let loading: Promise<Plugins> | null = null;

// The formula renderer and its fonts are fetched the first time an answer contains a formula.
function loadMath() {
  loading ??= Promise.all([
    import('remark-math'),
    import('katex'),
    import('katex/dist/katex.min.css'),
  ]).then(([remarkMath, loaded]) => {
    katex = loaded.default;
    withMath = {
      remarkPlugins: [remarkGfm, [remarkMath.default, { singleDollarTextMath: false }]],
    };
    return withMath;
  });
  return loading;
}

// The server ends an answer with the pages it used, under an English heading that other parts look for.
function swedishSources(text: string) {
  const start = text.lastIndexOf('\n### Sources\n');
  if (start < 0) {
    return text;
  }
  const list = text.slice(start).replace('### Sources', '### Källor');
  return text.slice(0, start) + list.replace(/^- \[Source (\d+)/gm, '- [Källa $1');
}

export function Markdown({ text }: { text: string }) {
  const math = hasMath(text);
  const [plugins, setPlugins] = useState<Plugins>(() => withMath ?? plain);
  useEffect(() => {
    if (!math || plugins !== plain) {
      return;
    }
    let current = true;
    loadMath()
      .then((loaded) => {
        if (current) {
          setPlugins(loaded);
        }
      })
      // Without the renderer the formula stays readable as text.
      .catch(() => {
        loading = null;
      });
    return () => {
      current = false;
    };
  }, [math, plugins]);

  const source = useMemo(() => {
    const labelled = labelActivities(swedishSources(text));
    return math && plugins !== plain ? normaliseMath(labelled) : labelled;
  }, [text, math, plugins]);

  return (
    <ReactMarkdown {...plugins} components={components}>
      {source}
    </ReactMarkdown>
  );
}
