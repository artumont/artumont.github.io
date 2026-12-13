import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const dataPath = join(root, "src/content/cv/cv.yaml");
const outPath = join(root, "public/cv.pdf");

const data = parse(readFileSync(dataPath, "utf8"));

// LaTeX has no business receiving raw text.
const tex = (value = "") =>
  String(value)
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/[–—]/g, "--")
    .replace(/·/g, "\\textperiodcentered{}")
    .trim();

const href = (url) => String(url).replace(/([%#])/g, "\\$1");

const link = (url, label) => `\\href{${href(url)}}{${label ?? tex(url)}}`;

const shortUrl = (url) =>
  String(url)
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");

const joinLine = (parts, separator = " \\enspace{\\color{gutter}|}\\enspace ") =>
  parts.filter(Boolean).join(separator);

const { profile } = data;

const contact = [
  joinLine([
    tex(profile.location),
    link(`mailto:${profile.email}`, tex(profile.email)),
    profile.phone ? tex(profile.phone) : null,
  ]),
  joinLine([
    link(profile.linkedin, tex(shortUrl(profile.linkedin))),
    link(profile.github, tex(shortUrl(profile.github))),
    link(profile.website, tex(shortUrl(profile.website))),
  ]),
].join("\\par\n");

const section = (title, body) =>
  body ? `\\sectionhead{${title}}\n${body}\n` : "";

const skillsBlock = data.skills
  .map(
    (group) =>
      `\\noindent
\\parbox[t]{3.15cm}{\\footnotesize\\color{muted}\\textls[90]{\\MakeUppercase{${tex(group.group)}}}}\\hspace{0.35em}%
\\parbox[t]{13.05cm}{${tex(group.items)}}\\par
\\vspace{0.25em}`,
  )
  .join("\n");

const experience = data.experience
  .map((job) => {
    const meta = joinLine([
      job.context ? tex(job.context) : null,
      job.location ? tex(job.location) : null,
    ]);
    const items = job.highlights
      .map((point) => `  \\item ${tex(point)}`)
      .join("\n");
    return `{\\bfseries ${tex(job.title)}, ${tex(job.company)}}\\hfill{\\color{muted}\\small ${tex(job.period)}}\\par
${meta ? `{\\color{muted}\\small ${meta}}\\par` : ""}
\\begin{itemize}
${items}
\\end{itemize}`;
  })
  .join("\n\\vspace{0.45em}\n");

const projectAside = (project) => {
  if (project.link) {
    return `\\hfill{\\color{muted}\\footnotesize ${tex(shortUrl(project.link))}}`;
  }
  if (project.period) {
    return `\\hfill{\\color{muted}\\small ${tex(project.period)}}`;
  }
  return "";
};

const projects = data.projects
  .map((project) => {
    const name = project.link
      ? link(project.link, `\\textbf{${tex(project.name)}}`)
      : `\\textbf{${tex(project.name)}}`;
    const repo = projectAside(project);
    return `${name}${repo}\\par
${project.stack ? `{\\color{muted}\\small ${tex(project.stack)}}\\par` : ""}
${tex(project.description)}\\par`;
  })
  .join("\n\\vspace{0.45em}\n");

const education = (data.education ?? [])
  .map((entry) => {
    const place = joinLine([
      entry.institution ? tex(entry.institution) : null,
      entry.location ? tex(entry.location) : null,
      entry.period ? tex(entry.period) : null,
      entry.expected ? tex(entry.expected) : null,
    ]);
    return `{\\bfseries ${tex(entry.program)}} {\\color{muted}/ ${place}}\\par`;
  })
  .join("");

const certifications = (data.certifications ?? [])
  .map((cert) => {
    const year = String(cert.date ?? "").match(/\d{4}/)?.[0];
    return year ? `${tex(cert.name)} (${year})` : tex(cert.name);
  })
  .join(", ");

const languages = (data.languages ?? [])
  .map((language) => `${tex(language.name)} ${tex(language.level).toLowerCase()}`)
  .join(", ");

const trailing = [
  certifications ? `Certifications: ${certifications}.` : null,
  languages ? `Languages: ${languages}.` : null,
]
  .filter(Boolean)
  .join("\\par\n");

const educationBlock = [education, trailing].filter(Boolean).join("\n\\vspace{0.2em}\n");

const source = `\\documentclass[9.5pt,a4paper]{article}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage[left=1.5cm,right=1.5cm,top=1.45cm,bottom=1.35cm]{geometry}
\\usepackage{xcolor}
\\usepackage{enumitem}
\\usepackage{microtype}
\\usepackage[hidelinks]{hyperref}

\\definecolor{accent}{HTML}{2F4A8F}
\\definecolor{muted}{HTML}{5A607D}
\\definecolor{gutter}{HTML}{8A90A6}

\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.15em}
\\setlist[itemize]{
  leftmargin=1.05em,
  itemsep=0.22em,
  topsep=0.25em,
  parsep=0pt,
  label=\\textbullet
}

\\newcommand{\\sectionhead}[1]{%
  \\par\\vspace{0.95em}%
  {\\color{accent}\\bfseries\\fontsize{8.5}{10}\\selectfont\\textls[140]{\\MakeUppercase{#1}}}\\par
  \\vspace{0.3em}{\\color{accent!30}\\rule{\\linewidth}{0.5pt}}\\par
  \\vspace{0.55em}%
}

\\begin{document}
\\fontsize{9.5}{12.4}\\selectfont

{\\fontsize{21}{24}\\selectfont\\bfseries ${tex(profile.name)}}\\par
\\vspace{0.35em}
{\\bfseries\\color{accent}\\fontsize{10.5}{13}\\selectfont ${tex(profile.title)}}${
  profile.stack ? ` \\enspace{\\color{muted}\\normalsize / ${tex(profile.stack)}}` : ""
}\\par
\\vspace{0.5em}
{\\small\\color{muted}
${contact}\\par}

${section("Skills", skillsBlock)}
${section("Experience", experience)}
${section("Projects", projects)}
${section("Education", educationBlock)}

\\end{document}
`;

const workDir = mkdtempSync(join(tmpdir(), "cv-"));

try {
  const texPath = join(workDir, "cv.tex");
  writeFileSync(texPath, source);

  for (let pass = 0; pass < 2; pass++) {
    execFileSync("pdflatex", ["-interaction=nonstopmode", "-halt-on-error", "cv.tex"], {
      cwd: workDir,
      stdio: ["ignore", "ignore", "pipe"],
    });
  }

  const pdf = join(workDir, "cv.pdf");
  if (!existsSync(pdf)) throw new Error("pdflatex produced no cv.pdf");
  copyFileSync(pdf, outPath);
  console.log(`cv: wrote public/cv.pdf from ${dataPath}`);
} catch (error) {
  if (error.code === "ENOENT" && existsSync(outPath)) {
    console.warn("cv: pdflatex not found, keeping existing public/cv.pdf");
  } else {
    console.error("cv: build failed");
    console.error(error.stdout?.toString() ?? error.message);
    process.exitCode = 1;
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
