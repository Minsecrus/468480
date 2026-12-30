import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STORY_FILES = [
  'story/act1.md',
  'story/act2-upper.md',
  'story/midpoint.md',
  'story/act2-lower.md',
  'story/act3.md',
  'story/epilogue.md',
];

const OUT_DIR = path.join(ROOT, 'book');
const OUT_TEX = path.join(OUT_DIR, '468480.tex');

function escapeLatexText(str) {
  let out = '';
  for (const ch of str) {
    switch (ch) {
      case '\\': out += '\\textbackslash{}'; break;
      case '{': out += '\\{'; break;
      case '}': out += '\\}'; break;
      case '$': out += '\\$'; break;
      case '&': out += '\\&'; break;
      case '#': out += '\\#'; break;
      case '%': out += '\\%'; break;
      case '_': out += '\\_'; break;
      case '^': out += '\\textasciicircum{}'; break;
      case '~': out += '\\textasciitilde{}'; break;
      case '≥': out += '\\ensuremath{\\ge}'; break;
      case '≤': out += '\\ensuremath{\\le}'; break;
      case '→': out += '\\ensuremath{\\rightarrow}'; break;
      case '×': out += '\\ensuremath{\\times}'; break;
      case '℃': out += '°C'; break;
      default: out += ch;
    }
  }
  return out;
}

function normalizeCjkSpacing(str) {
  let s = str;
  // Remove spaces around full-width vertical bar so spacing is symmetric
  s = s.replace(/[ \t]*｜[ \t]*/g, '｜');
  // Strip explicit Pangu spaces between CJK and Latin/digits/brackets/inline-code so xeCJK's CJKecglue stays 100% symmetric
  let prev;
  do {
    prev = s;
    s = s
      .replace(/([\u4E00-\u9FFF\u3007])[ \t]+([A-Za-z0-9`\[(\+\-#])/g, '$1$2')
      .replace(/([A-Za-z0-9`\]\)%°℃])[ \t]+([\u4E00-\u9FFF\u3007])/g, '$1$2')
      .replace(/([\u4E00-\u9FFF\u3007])[ \t]+(\*\*[A-Za-z0-9`\[(\+\-#])/g, '$1$2')
      .replace(/([A-Za-z0-9`\]\)%°℃]\*\*)[ \t]+([\u4E00-\u9FFF\u3007])/g, '$1$2');
  } while (s !== prev);
  return s;
}

function escapeLatexCode(str) {
  str = normalizeCjkSpacing(str);
  let out = '';
  for (const ch of str) {
    switch (ch) {
      case '\\': out += '\\textbackslash{}'; break;
      case '{': out += '\\{'; break;
      case '}': out += '\\}'; break;
      case '$': out += '\\$'; break;
      case '&': out += '\\&'; break;
      case '#': out += '\\#'; break;
      case '%': out += '\\%'; break;
      case '_': out += '\\_'; break;
      case '^': out += '\\textasciicircum{}'; break;
      case '~': out += '\\textasciitilde{}'; break;
      case '≥': out += '\\ensuremath{\\ge}'; break;
      case '≤': out += '\\ensuremath{\\le}'; break;
      case '→': out += '\\ensuremath{\\rightarrow}'; break;
      case '×': out += '\\ensuremath{\\times}'; break;
      case '℃': out += '°C'; break;
      case '|': out += '\\textbar{}'; break;
      default: out += ch;
    }
  }
  // Allow clean line breaks inside long terminal strings at full-width bars and slashes
  return out
    .replace(/｜/g, '｜\\allowbreak{}')
    .replace(/／/g, '／\\allowbreak{}')
    .replace(/\//g, '/\\allowbreak{}');
}

function convertInline(md) {
  md = normalizeCjkSpacing(md);
  // Tokenize inline code (`...`), bold (**...**), and italic (*...*) cleanly.
  let result = '';
  let i = 0;
  const n = md.length;

  while (i < n) {
    // 1. Inline code: `...`
    if (md[i] === '`') {
      const end = md.indexOf('`', i + 1);
      if (end !== -1) {
        const inner = md.slice(i + 1, end);
        result += `\\term{${escapeLatexCode(inner)}}`;
        i = end + 1;
        continue;
      }
    }

    // 2. Bold: **...**
    if (md[i] === '*' && md[i + 1] === '*') {
      const end = md.indexOf('**', i + 2);
      if (end !== -1) {
        const inner = md.slice(i + 2, end);
        result += `\\textbf{${convertInline(inner)}}`;
        i = end + 2;
        continue;
      }
    }

    // 3. Italic: *...*
    if (md[i] === '*' && md[i + 1] !== '*') {
      let end = -1;
      for (let j = i + 1; j < n; j++) {
        if (md[j] === '*' && md[j - 1] !== '*' && md[j + 1] !== '*') {
          end = j;
          break;
        }
      }
      if (end !== -1) {
        const inner = md.slice(i + 1, end);
        result += `\\emph{${convertInline(inner)}}`;
        i = end + 1;
        continue;
      }
    }

    // Plain character
    result += escapeLatexText(md[i]);
    i++;
  }

  return result;
}

function isPureCodeLine(line) {
  const t = line.trim();
  if (!t) return false;
  // Matches `...` or **`...`** (single backtick span covering the whole line)
  if (/^`[^`]+`$/.test(t)) return true;
  if (/^\*\*`[^`]+`\*\*$/.test(t)) return true;
  return false;
}

function extractPureCodeContent(line) {
  const t = line.trim();
  if (/^\*\*`[^`]+`\*\*$/.test(t)) {
    return { bold: true, text: t.slice(3, -3) };
  }
  return { bold: false, text: t.slice(1, -1) };
}

function convertMarkdownBody(raw) {
  const lines = raw.split(/\r?\n/);
  const out = [];
  let i = 0;

  // Helper to peek next non-empty line
  function nextNonEmpty(idx) {
    for (let k = idx; k < lines.length; k++) {
      if (lines[k].trim() !== '') return lines[k].trim();
    }
    return '';
  }

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      i++;
      continue;
    }

    // H1: Act heading (# 第一幕：十六小时)
    if (trimmed.startsWith('# ')) {
      const title = trimmed.slice(2).trim();
      const parts = title.split('：');
      if (parts.length === 2) {
        out.push(`\\acthead{${escapeLatexText(parts[0])}}{${escapeLatexText(parts[1])}}`);
      } else {
        out.push(`\\acthead{}{${escapeLatexText(title)}}`);
      }
      out.push('');
      i++;
      continue;
    }

    // H2: Scene heading (## 1-1　每月一天)
    if (trimmed.startsWith('## ')) {
      const title = trimmed.slice(3).trim();
      const m = title.match(/^(\d+-\d+)[\s\u3000]+(.+)$/);
      if (m) {
        out.push(`\\scenehead{${escapeLatexText(m[1])}}{${escapeLatexText(m[2])}}`);
      } else {
        out.push(`\\scenehead{}{${escapeLatexText(title)}}`);
      }
      out.push('');
      i++;
      continue;
    }

    // Horizontal rule (---): skip if right before next scene/act heading, else emit scene break
    if (/^---+$/.test(trimmed)) {
      const nxt = nextNonEmpty(i + 1);
      if (nxt && !nxt.startsWith('#')) {
        out.push('\\scenebreak');
        out.push('');
      }
      i++;
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith('>')) {
      const bqLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      out.push('\\begin{letterquote}');
      let firstPara = true;
      for (const bl of bqLines) {
        if (bl.trim() === '') {
          out.push('');
          firstPara = false;
        } else {
          // Format numbered lines or section headings inside briefing letters cleanly
          const converted = convertInline(bl.trim());
          if (/^\*\*一、|^\*\*二、|^\*\*三、/.test(bl.trim())) {
            out.push(`\\noindent ${converted}\\par`);
          } else if (/^\d+\.\s/.test(bl.trim())) {
            out.push(`\\noindent\\hangindent=1.5em\\hangafter=1 ${converted}\\par`);
          } else {
            out.push(`${converted}\\par`);
          }
          firstPara = false;
        }
      }
      out.push('\\end{letterquote}');
      out.push('');
      continue;
    }

    // Consecutive standalone terminal/log code lines (`...` or **`...`**)
    if (isPureCodeLine(trimmed)) {
      const codeLines = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (t === '') {
          // Look ahead: if next non-empty line is also a pure code line, merge with a small gap only if separated by blank line?
          // Keep consecutive code lines (no blank line between them) in one termlog block;
          // if separated by a blank line AND next is also pure code, keep separate or join with small vspace.
          // Actually let's check: in 1-4 temperature readout `400℃` / `900℃` / `1,150℃` / `1,280℃` has blank lines!
          // Let's keep blank-line-separated single code lines compact or grouped cleanly.
          break;
        }
        if (isPureCodeLine(t)) {
          codeLines.push(extractPureCodeContent(t));
          i++;
        } else {
          break;
        }
      }
      out.push('\\begin{termlog}');
      codeLines.forEach((cl, idx) => {
        const escaped = escapeLatexCode(cl.text);
        const formatted = cl.bold ? `\\textbf{${escaped}}` : escaped;
        out.push(idx < codeLines.length - 1 ? `${formatted}\\par` : `${formatted}`);
      });
      out.push('\\end{termlog}');
      out.push('');
      continue;
    }

    // Normal narrative paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !/^---+$/.test(lines[i].trim()) &&
      !isPureCodeLine(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const paraText = paraLines.map((l) => convertInline(l)).join('\\\\{}\n');
    out.push(paraText);
    out.push('');
  }

  return out.join('\n');
}

const PREAMBLE = String.raw`\documentclass[9pt,twoside,openany]{extbook}
\usepackage{xcolor}
\usepackage[UTF8,zihao=false,fontset=none]{ctex}

% ==================== 页面尺寸与版心（标准 32 开 / A5 小说版式） ====================
\usepackage[
  paperwidth=148mm,
  paperheight=210mm,
  top=17mm,
  bottom=18mm,
  inner=18mm,
  outer=15mm,
  headheight=16pt,
  headsep=5mm,
  footskip=8mm
]{geometry}

% ==================== 字体体系 ====================
\usepackage{fontspec}
\usepackage{xeCJK}
\usepackage{amsmath,amssymb}

\setmainfont{Georgia}
\setsansfont{Microsoft YaHei}
\setmonofont[Scale=0.86]{Consolas}
\newfontfamily\coverfont[Path=C:/Windows/Fonts/,LetterSpace=14,Numbers=Lining]{GARA.TTF}
\newfontfamily\authorfont[Path=C:/Windows/Fonts/,LetterSpace=8]{GARA.TTF}

\setCJKmainfont[
  Path=C:/Users/29728/AppData/Local/Microsoft/Windows/Fonts/,
  BoldFont=LXGWWenKai-Medium.ttf,
  ItalicFont=LXGWWenKai-Light.ttf
]{LXGWWenKai-Regular.ttf}

\setCJKsansfont[
  Path=C:/Windows/Fonts/,
  BoldFont=msyhbd.ttc
]{msyh.ttc}

\setCJKmonofont[
  Path=C:/Users/29728/AppData/Local/Microsoft/Windows/Fonts/,
  Scale=0.94,
  BoldFont=LXGWWenKaiMono-Medium.ttf
]{LXGWWenKaiMono-Regular.ttf}

\newCJKfontfamily\fangsong[
  Path=C:/Windows/Fonts/,
  BoldFont=LXGWWenKai-Medium.ttf,
  BoldFeatures={Path=C:/Users/29728/AppData/Local/Microsoft/Windows/Fonts/},
  ItalicFont=STKAITI.TTF
]{STFANGSO.TTF}

\newCJKfontfamily\kaiti[
  Path=C:/Windows/Fonts/
]{STKAITI.TTF}

\newCJKfontfamily\heiti[
  Path=C:/Windows/Fonts/,
  BoldFont=msyhbd.ttc
]{msyh.ttc}

% 标点挤压与行距控制
\xeCJKsetup{
  PunctStyle=kaiming,
  CJKecglue=\hspace{0.18em plus 0.08em minus 0.04em},
  AllowBreakBetweenPuncts=true
}
\linespread{1.34}\selectfont
\setlength{\parindent}{2\ccwd}
\setlength{\parskip}{0pt}
\clubpenalty=4000
\widowpenalty=4000
\emergencystretch=2em
\raggedbottom

% ==================== 色彩 ====================
\definecolor{ink}{HTML}{1A1F24}
\definecolor{slateaccent}{HTML}{2B4156}
\definecolor{muted}{HTML}{6B7A89}

\color{ink}

\usepackage{fancyhdr}
\usepackage{tocloft}
\usepackage[
  unicode,
  bookmarks=true,
  bookmarksnumbered=false,
  bookmarksopen=true,
  bookmarksopenlevel=1,
  colorlinks=true,
  linkcolor=slateaccent,
  urlcolor=slateaccent,
  pdftitle={468480}
]{hyperref}

% ==================== 目录样式 ====================
\renewcommand{\contentsname}{目\quad 录}
\renewcommand{\cfttoctitlefont}{\hfill\large\heiti\bfseries\color{slateaccent}}
\renewcommand{\cftaftertoctitle}{\hfill\vspace{8pt}\par}
\setlength{\cftbeforepartskip}{7pt}
\setlength{\cftbeforechapskip}{1.2pt}
\renewcommand{\cftpartfont}{\small\heiti\bfseries\color{slateaccent}}
\renewcommand{\cftpartpagefont}{\footnotesize\color{muted}}
\renewcommand{\cftchapfont}{\footnotesize\color{ink}}
\renewcommand{\cftchappagefont}{\footnotesize\color{muted}}
\renewcommand{\cftchapleader}{\cftdotfill{\cftdotsep}}
\setcounter{tocdepth}{0}

% ==================== 页眉与页脚（无线条） ====================
\fancypagestyle{body}{%
  \fancyhf{}%
  \fancyhead[LE]{\footnotesize\color{muted}468480}%
  \fancyhead[RO]{\footnotesize\color{muted}\rightmark}%
  \fancyfoot[C]{\footnotesize\color{muted}\thepage}%
  \renewcommand{\headrulewidth}{0pt}%
  \renewcommand{\headrule}{}%
  \renewcommand{\footrulewidth}{0pt}%
}

\fancypagestyle{plain}{%
  \fancyhf{}%
  \fancyfoot[C]{\footnotesize\color{muted}\thepage}%
  \renewcommand{\headrulewidth}{0pt}%
  \renewcommand{\headrule}{}%
}

% ==================== 幕标题与分场标题（无单独扉页、无线条） ====================
\newcounter{actnum}
\newcounter{scenenum}
\newif\ifjustact
\justactfalse

\newcommand{\acthead}[2]{%
  \clearpage
  \thispagestyle{plain}%
  \refstepcounter{actnum}%
  \phantomsection
  \addcontentsline{toc}{part}{#1\if\relax\detokenize{#1}\relax\else ：\fi#2}%
  \markboth{468480}{#1\if\relax\detokenize{#1}\relax\else ：\fi#2}%
  \vspace*{8pt}
  \noindent{\large\heiti\bfseries\color{slateaccent}#1\if\relax\detokenize{#1}\relax\else\hspace{0.5em}\fi#2}\par
  \vspace{14pt}
  \justacttrue
}

\newcommand{\scenehead}[2]{%
  \ifjustact
    \justactfalse
  \else
    \clearpage
    \thispagestyle{plain}%
    \vspace*{10pt}
  \fi
  \refstepcounter{scenenum}%
  \phantomsection
  \addcontentsline{toc}{chapter}{\texorpdfstring{\protect\makebox[2.4em][l]{#1}}{#1\space}#2}%
  \markright{#1\hspace{0.6em}#2}%
  \noindent{\normalsize\heiti\bfseries\color{ink}#1\if\relax\detokenize{#1}\relax\else\hspace{0.6em}\fi#2}\par
  \vspace{10pt}
}

% 场内时间/场景切换分隔符
\newcommand{\scenebreak}{%
  \par\nopagebreak[1]\vspace{7pt}%
  \begin{center}%
    {\footnotesize\color{muted}$\cdot\qquad\cdot\qquad\cdot$}%
  \end{center}%
  \vspace{6pt}\par
}

% 行内参数/代码标记
\newcommand{\term}[1]{{\ttfamily\color{slateaccent}#1}}

% 书信、通告、便签引用块（纯缩进 + 仿宋，无线条）
\newenvironment{letterquote}{%
  \par\vspace{6pt}%
  \begingroup
  \leftskip=1.8em\rightskip=0.8em
  \fangsong\small\linespread{1.30}\selectfont
  \setlength{\parindent}{2\ccwd}%
  \setlength{\parskip}{2.5pt}%
}{%
  \par\endgroup
  \vspace{6pt}%
}

% 终端日志、设备读数、标签卡块（纯缩进 + 等宽细黑，无线条）
\newenvironment{termlog}{%
  \par\vspace{5pt}%
  \begingroup
  \leftskip=1.8em\rightskip=0.8em
  \ttfamily\small\color{slateaccent}\linespread{1.26}\selectfont
  \raggedright\setlength{\parindent}{0pt}\setlength{\parskip}{1.5pt}%
}{%
  \par\endgroup
  \vspace{5pt}%
}

% ==================== 正文开始 ====================
\begin{document}

% ---------- 封面页 ----------
\frontmatter
\begin{titlepage}
  \thispagestyle{empty}
  \vspace*{0.34\textheight}
  \begin{center}
    {\fontsize{40}{46}\selectfont\coverfont\color{slateaccent}468480}\\[28pt]
    {\small\authorfont\color{muted}Minsecrus}
  \end{center}
  \vfill
\end{titlepage}

% ---------- 目录 ----------
\pagestyle{plain}
\tableofcontents
\clearpage

% ---------- 正文 ----------
\pagenumbering{arabic}
\setcounter{page}{1}
\pagestyle{body}
`;

const EPILOGUE_TEX = String.raw`
\end{document}
`;

fs.mkdirSync(OUT_DIR, { recursive: true });

let bodyChunks = [];
for (const rel of STORY_FILES) {
  const fullPath = path.join(ROOT, rel);
  const raw = fs.readFileSync(fullPath, 'utf8');
  bodyChunks.push(`% ======================== ${rel} ========================\n`);
  bodyChunks.push(convertMarkdownBody(raw));
}

const fullTex = PREAMBLE + '\n' + bodyChunks.join('\n') + '\n' + EPILOGUE_TEX;
fs.writeFileSync(OUT_TEX, fullTex, 'utf8');

console.log(`Generated ${OUT_TEX} (${fullTex.length.toLocaleString()} chars)`);
