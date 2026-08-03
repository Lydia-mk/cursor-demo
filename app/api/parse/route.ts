import { NextResponse } from "next/server";
import { parseCsvText } from "@/lib/csv";
import {
  extractDocumentFromBuffer,
  extractDocumentFromFile,
} from "@/lib/documents";
import { computeReportMetrics } from "@/lib/metrics";
import { isCsvFileName, isSupportedUpload } from "@/lib/upload";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    // Sample / JSON path remains CSV-only for simplicity.
    if (!contentType.includes("multipart/form-data")) {
      const body = (await request.json()) as {
        csvText?: string;
        text?: string;
        fileName?: string;
      };

      if (body.text?.trim() && body.fileName && !isCsvFileName(body.fileName)) {
        const buffer = Buffer.from(body.text, "utf8");
        const document = await extractDocumentFromBuffer(body.fileName, buffer);
        return NextResponse.json({
          kind: "document" as const,
          fileName: body.fileName,
          document,
        });
      }

      if (!body.csvText?.trim()) {
        return NextResponse.json(
          { error: "Provide csvText (or text + fileName for documents)." },
          { status: 400 }
        );
      }
      const fileName = body.fileName || "upload.csv";
      return parseCsvResponse(body.csvText, fileName);
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Upload a file under the 'file' field." },
        { status: 400 }
      );
    }

    const fileName = file.name || "upload";
    if (!isSupportedUpload(fileName)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Upload .csv, .pdf, .md, .docx, or .txt.",
        },
        { status: 400 }
      );
    }

    if (isCsvFileName(fileName) || file.type === "text/csv") {
      const csvText = await file.text();
      return parseCsvResponse(csvText, fileName);
    }

    const document = await extractDocumentFromFile(file);
    return NextResponse.json({
      kind: "document" as const,
      fileName,
      document,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to parse upload.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function parseCsvResponse(csvText: string, fileName: string) {
  const parsed = parseCsvText(csvText);
  if (parsed.rows.length === 0) {
    return NextResponse.json(
      {
        error: "Could not parse usable campaign rows.",
        details: parsed.errors,
        columnMap: parsed.columnMap,
      },
      { status: 400 }
    );
  }

  const metrics = computeReportMetrics(parsed.rows);

  return NextResponse.json({
    kind: "csv" as const,
    fileName,
    rows: parsed.rows,
    columnMap: parsed.columnMap,
    errors: parsed.errors,
    warnings: parsed.warnings,
    metrics,
  });
}
