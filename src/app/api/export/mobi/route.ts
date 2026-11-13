import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const runtime = "nodejs";
export const maxDuration = 300;
const execFileAsync = promisify(execFile);

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("epub");
  if (!(file instanceof File)) return NextResponse.json({ error: "EPUB_FILE_REQUIRED" }, { status: 400 });

  const folder = await mkdtemp(path.join(tmpdir(), "atelier-roman-mobi-"));
  const input = path.join(folder, "source.epub");
  const output = path.join(folder, "book.mobi");
  const executable = process.env.CALIBRE_EBOOK_CONVERT || (process.platform === "win32" ? "ebook-convert.exe" : "ebook-convert");

  try {
    await writeFile(input, Buffer.from(await file.arrayBuffer()));
    await execFileAsync(executable, [input, output], { timeout: 240_000, maxBuffer: 10 * 1024 * 1024 });
    const mobi = await readFile(output);
    const responseBody = new Uint8Array(mobi.byteLength);
    responseBody.set(mobi);
    return new Response(responseBody, {
      headers: {
        "Content-Type": "application/x-mobipocket-ebook",
        "Content-Disposition": 'attachment; filename="atelier-roman.mobi"',
        "Content-Length": String(mobi.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const message = code === "ENOENT" ? "CALIBRE_NOT_FOUND" : "MOBI_CONVERSION_FAILED";
    return NextResponse.json({ error: message }, { status: code === "ENOENT" ? 503 : 502 });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
