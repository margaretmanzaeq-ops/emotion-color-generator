import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");

function parseArguments(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith("--")) throw new Error(`Unexpected argument: ${argument}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${argument}`);
    result[argument.slice(2)] = value;
    index += 1;
  }
  return result;
}

function requireString(value, label) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} must be a non-empty string.`);
  return value.trim();
}

function textFromInline(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textFromInline).join("");
  if (typeof value !== "object") return "";
  if (value.type === "text" && typeof value.content === "string") return value.content;
  if (value.type === "inline_equation" && typeof value.content === "string") return `$${value.content}$`;
  return "";
}

function blockText(block, key) {
  return textFromInline(block?.content?.[key]).trim();
}

function renderList(block) {
  const content = block?.content ?? {};
  const items = Array.isArray(content.list_items) ? content.list_items : [];
  const ordered = content.list_type === "ordered" || content.list_type === "ordered_list";
  return items
    .map((item, index) => {
      const text = textFromInline(item?.item_content).trim();
      if (!text) return "";
      return `${ordered ? `${index + 1}.` : "-"} ${text}`;
    })
    .filter(Boolean)
    .join("\n");
}

function imageReference(block) {
  return block?.content?.image_source?.path;
}

function imageCaption(block) {
  const caption = block?.content?.image_caption ?? block?.content?.chart_caption ?? [];
  return textFromInline(caption).trim();
}

function renderBlock(block, assetName) {
  switch (block.type) {
    case "title": {
      const text = blockText(block, "title_content");
      const level = Math.max(1, Math.min(6, Number(block?.content?.level) || 2));
      return text ? `${"#".repeat(level)} ${text}` : "";
    }
    case "paragraph":
      return blockText(block, "paragraph_content");
    case "list":
      return renderList(block);
    case "page_footnote": {
      const text = blockText(block, "page_footnote_content");
      return text ? `> Footnote: ${text}` : "";
    }
    case "table": {
      const caption = textFromInline(block?.content?.table_caption).trim();
      const html = typeof block?.content?.html === "string" ? block.content.html.trim() : "";
      return [caption ? `**${caption}**` : "", html].filter(Boolean).join("\n\n");
    }
    case "image":
    case "chart": {
      if (!assetName) return "";
      return `![${imageCaption(block) || block.type}](assets/${assetName})`;
    }
    default:
      return "";
  }
}

function printedPageNumber(page) {
  const marker = page.find((block) => block.type === "page_number");
  return marker ? blockText(marker, "page_number_content") : "";
}

function frontMatter(metadata) {
  const values = {
    sourceId: metadata.sourceId,
    title: metadata.title,
    year: metadata.year,
    language: metadata.language,
    category: metadata.category,
    citation: metadata.citation,
    license: metadata.license.name,
  };
  const lines = Object.entries(values).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return `---\n${lines.join("\n")}\n---`;
}

function digest(content) {
  return createHash("sha256").update(content).digest("hex");
}

function ensurePrivateOutput(outputDirectory) {
  const privateRoot = path.resolve(projectRoot, "knowledge", "dialogue", "private-sources");
  const relative = path.relative(privateRoot, outputDirectory);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Output must stay inside ${privateRoot}.`);
  }
}

async function findContentList(directory) {
  const names = await readdir(directory);
  const matches = names.filter((name) => name.endsWith("_content_list_v2.json"));
  if (matches.length !== 1) {
    throw new Error(`Expected one *_content_list_v2.json in ${directory}, found ${matches.length}.`);
  }
  return path.join(directory, matches[0]);
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const configPath = path.resolve(projectRoot, requireString(args.config, "--config"));
  const configDirectory = path.dirname(configPath);
  const mineruRoot = path.resolve(
    args["mineru-root"] || process.env.MOODLENS_MINERU_ROOT || path.join(os.homedir(), "MinerU"),
  );
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const metadataPath = path.resolve(configDirectory, requireString(config.metadata, "config.metadata"));
  const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
  const outputDirectory = path.resolve(configDirectory, requireString(config.outputDirectory, "config.outputDirectory"));
  ensurePrivateOutput(outputDirectory);
  if (metadata.sourceId !== config.sourceId) throw new Error("Import config sourceId does not match metadata sourceId.");
  if (!Array.isArray(config.chunks) || !config.chunks.length) throw new Error("Import config requires chunks.");

  await mkdir(path.join(outputDirectory, "assets"), { recursive: true });
  const markdown = [frontMatter(metadata)];
  const report = {
    sourceId: config.sourceId,
    generator: "scripts/import-mineru-source.mjs@1",
    pageCount: 0,
    contentBlocks: 0,
    skippedBlocks: {},
    copiedAssets: 0,
    chunks: [],
  };

  for (const chunk of config.chunks) {
    const directoryName = requireString(chunk.directoryName, "chunk.directoryName");
    const chunkDirectory = path.resolve(mineruRoot, directoryName);
    const relativeChunk = path.relative(mineruRoot, chunkDirectory);
    if (relativeChunk.startsWith("..") || path.isAbsolute(relativeChunk)) {
      throw new Error(`MinerU chunk must stay inside ${mineruRoot}.`);
    }
    const contentListPath = await findContentList(chunkDirectory);
    const rawContent = await readFile(contentListPath, "utf8");
    const pages = JSON.parse(rawContent);
    if (!Array.isArray(pages)) throw new Error(`${contentListPath} is not a page array.`);
    if (Number.isInteger(chunk.expectedPages) && pages.length !== chunk.expectedPages) {
      throw new Error(`${directoryName} has ${pages.length} pages; expected ${chunk.expectedPages}.`);
    }
    report.chunks.push({ directoryName, pages: pages.length, sha256: digest(rawContent) });

    for (const page of pages) {
      if (!Array.isArray(page)) throw new Error(`Invalid page at global index ${report.pageCount + 1}.`);
      const pdfPage = report.pageCount + 1;
      const printedPage = printedPageNumber(page);
      markdown.push(`<a id="p${String(pdfPage).padStart(3, "0")}"></a>`);
      markdown.push(`<!-- pdf-page: ${pdfPage}${printedPage ? `; printed-page: ${printedPage}` : ""} -->`);
      let semanticBlock = 0;

      for (const block of page) {
        const sourceImage = imageReference(block);
        let assetName = "";
        if (sourceImage && config.copyImages) {
          assetName = path.basename(sourceImage);
          const sourceAsset = path.resolve(chunkDirectory, sourceImage);
          const assetRelative = path.relative(chunkDirectory, sourceAsset);
          if (!assetRelative.startsWith("..") && !path.isAbsolute(assetRelative)) {
            await copyFile(sourceAsset, path.join(outputDirectory, "assets", assetName));
            report.copiedAssets += 1;
          }
        }
        const rendered = renderBlock(block, assetName);
        if (!rendered) {
          report.skippedBlocks[block.type] = (report.skippedBlocks[block.type] ?? 0) + 1;
          continue;
        }
        semanticBlock += 1;
        report.contentBlocks += 1;
        const blockId = `p${String(pdfPage).padStart(3, "0")}-b${String(semanticBlock).padStart(3, "0")}`;
        markdown.push(`<a id="${blockId}"></a>`);
        markdown.push(`<!-- source-block: ${blockId} -->`);
        markdown.push(rendered);
      }
      report.pageCount += 1;
    }
  }

  await Promise.all([
    writeFile(path.join(outputDirectory, "document.md"), `${markdown.join("\n\n")}\n`, "utf8"),
    writeFile(path.join(outputDirectory, "import-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8"),
  ]);
  console.log(`Imported ${report.pageCount} pages and ${report.contentBlocks} blocks for ${config.sourceId}.`);
}

await main();
