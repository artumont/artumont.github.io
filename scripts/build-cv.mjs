import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, copyFileSync, existsSync } from "node:fs";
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
    .replace(/–/g, "--")
    .replace(/—/g, "---")
    .replace(/·/g, "\\textperiodcentered{}")
    .trim();

const link = (url, label) =>
  `\\href{${url.replace(/([%#])/g, "\\$1")}}{${label ?? tex(url)}}`;

const { profile } = data;

const shortUrl = (url) =>
  url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

const contactLine = (parts) => parts.filter(Boolean).join(" $\\cdot$ ");

const contact = [
  contactLine([
    tex(profile.location),
    link(`mailto:${profile.email}`, tex(profile.email)),
    profile.phone ? tex(profile.phone) : null,
  ]),
  contactLine([
    link(profile.website, tex(shortUrl(profile.website))),
    link(profile.github, tex(shortUrl(profile.github))),
    link(profile.linkedin, tex(shortUrl(profile.linkedin))),
  ]),
].join("\\\\[0.1em]\n");

const role = (title, org, location, period, context) => {
  const place = location ? `, ${tex(location)}` : "";
  const meta = context ? tex(context) : "";
  return `\\textbf{${tex(org)}}\\hfill{\\color{muted}${tex(period)}}\\\\[0.1em]
{\\color{accent}\\bfseries ${tex(title)}}${place}${
    context && meta ? `\\par{\\color{muted}\\small ${meta}}` : ""
  }`;
};

const experience = data.experience
  .map((job) => {
    const items = job.highlights
      .map((point) => `  \\item ${tex(point)}`)
      .join("\n");
    return `${role(job.title, job.company, job.location, job.period, job.context)}
\\begin{itemize}
${items}
\\end{itemize}`;
  })
  .join("\n\\par\\vspace{0.5em}\n");

const projects = data.projects
  .map((project) => {
    const name = project.link
      ? link(project.link, `\\textbf{${tex(project.name)}}`)
      : `\\textbf{${tex(project.name)}}`;
    const stack = project.stack
      ? ` {\\color{muted}\\small ${tex(project.stack)}}`
      : "";
    const period = project.period
      ? `\\hfill{\\color{muted}${tex(project.period)}}`
      : "";
    return `${name}${stack}${period}\\\\[0.1em]
${tex(project.description)}\\par`;
  })
  .join("\n\\vspace{0.5em}\n");

const skills = data.skills
  .map(
    (group) =>
      `\\textbf{${tex(group.group)}}: ${tex(group.items)}`,
  )
  .join("\\\\[0.15em]\n");

const education = (data.education ?? [])
  .map(
    (entry) => `${role(entry.program, entry.institution, entry.location, entry.period)}`,
  )
  .join("\n");

const certifications = (data.certifications ?? [])
  .map(
    (cert) =>
      `\\textbf{${tex(cert.name)}} {\\color{muted}\\small ${tex(cert.issuer)}}\\hfill{\\color{muted}${tex(cert.date)}}\\par`,
  )
  .join("\n\\vspace{0.4em}\n");

const languages = (data.languages ?? [])
  .map((language) => `${tex(language.name)} (${tex(language.level)})`)
  .join(" $\\cdot$ ");

const source = `\\documentclass[10pt,a4paper]{article}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage{lmodern}
\\usepackage[left=1.4cm,right=1.4cm,top=1.3cm,bottom=1.3cm]{geometry}
\\usepackage{xcolor}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage[hidelinks]{hyperref}

\\definecolor{accent}{HTML}{2F4A8F}
\\definecolor{muted}{HTML}{5A607D}

\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0pt}

\\titleformat{\\section}
  {\\normalfont\\bfseries\\color{accent}\\large}
  {}{0em}{}[\\vspace{-0.6em}{\\color{accent!25}\\rule{\\linewidth}{0.4pt}}]
\\titlespacing*{\\section}{0pt}{0.9em}{0.45em}

\\setlist[itemize]{
  leftmargin=1.1em,
  itemsep=0.05em,
  topsep=0.2em,
  parsep=0pt,
  label=\\textbullet
}

\\begin{document}

{\\LARGE\\bfseries ${tex(profile.name)}}\\\\[0.2em]
{\\color{accent}\\bfseries ${tex(profile.title)}${
  profile.stack ? ` \\enspace{\\color{muted}\\small / ${tex(profile.stack)}}` : ""
}}\\\\[0.3em]
{\\small\\color{muted}${contact}}

\\section*{Summary}
${tex(profile.summary)}
${skills ? `\n\\section*{Skills}\n${skills}` : ""}
${experience ? `\n\\section*{Experience}\n${experience}` : ""}
${projects ? `\n\\section*{Projects}\n${projects}` : ""}
${education ? `\n\\section*{Education}\n${education}` : ""}
${certifications ? `\n\\section*{Certifications}\n${certifications}` : ""}
${languages ? `\n\\section*{Languages}\n${languages}` : ""}

\\end{document}
`;

const workDir = mkdtempSync(join(tmpdir(), "cv-"));

try {
  const texPath = join(workDir, "cv.tex");
  const { writeFileSync } = await import("node:fs");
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
    process.exitCode = 0;
  } else {
    console.error("cv: build failed");
    console.error(error.stdout?.toString() ?? error.message);
    process.exitCode = 1;
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
