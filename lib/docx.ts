import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

function inlineRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let position = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > position) runs.push(new TextRun(text.slice(position, match.index)));
    runs.push(new TextRun({ text: match[1], bold: true }));
    position = match.index + match[0].length;
  }
  if (position < text.length) runs.push(new TextRun(text.slice(position)));
  if (!runs.length) runs.push(new TextRun(""));
  return runs;
}

function toParagraph(line: string): Paragraph {
  if (line.startsWith("# ")) {
    return new Paragraph({ text: line.slice(2), heading: HeadingLevel.TITLE });
  }
  if (line.startsWith("## ")) {
    return new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_1 });
  }
  if (line.startsWith("- ")) {
    return new Paragraph({
      children: inlineRuns(line.slice(2)),
      bullet: { level: 0 },
    });
  }
  return new Paragraph({ children: inlineRuns(line) });
}

export async function createBriefDocx(briefText: string): Promise<Buffer> {
  const document = new Document({
    sections: [{
      properties: {},
      children: briefText.split(/\r?\n/).map(toParagraph),
    }],
  });
  return Packer.toBuffer(document);
}
