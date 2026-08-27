import { NextResponse } from "next/server";
import { guardApiRequest, publicErrorMessage } from "@/lib/api-guard";
import { parseCsvText } from "@/lib/csv";
import {
  extractDocumentFromBuffer,
  extractDocumentFromFile,
} from "@/lib/documents";
import { formatBytes, MAX_CAMPAIGN_ROWS, MAX_UPLOAD_BYTES } from "@/lib/limits";
import { collectIntegrityWarnings } from "@/lib/intelligence";
import { computeReportMetrics } from "@/lib/metrics";
import { isCsvFileName, isSupportedUpload } from "@/lib/upload";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = guardApiRequest(request, "parse");
  if (blocked) return blocked;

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
        const byteLength = Buffer.byteLength(body.text, "utf8");
        if (byteLength > MAX_UPLOAD_BYTES) {
          return NextResponse.json(
            {
              error: `Payload too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
            },
            { status: 413 }
          );
        }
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

      const csvBytes = Buffer.byteLength(body.csvText, "utf8");
      if (csvBytes > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error: `Payload too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
          },
          { status: 413 }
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

    if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: `File too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
        },
        { status: 413 }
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
    return NextResponse.json(
      { error: publicErrorMessage(error, "Failed to parse upload.") },
      { status: 500 }
    );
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

  let rows = parsed.rows;
  const warnings = [...parsed.warnings];
  if (rows.length > MAX_CAMPAIGN_ROWS) {
    warnings.push(
      `Only the first ${MAX_CAMPAIGN_ROWS.toLocaleString()} rows were kept (upload had ${parsed.rows.length.toLocaleString()}).`
    );
    rows = rows.slice(0, MAX_CAMPAIGN_ROWS);
  }

  const metrics = computeReportMetrics(rows);
  warnings.push(...collectIntegrityWarnings(metrics.campaigns));
  const partialRevenue = Boolean(
    parsed.columnMap.revenue &&
      rows.some((r) => r.revenue === null) &&
      rows.some((r) => r.revenue !== null)
  );

  if (partialRevenue) {
    warnings.push(
      "Some rows are missing revenue — blended ROAS is hidden until every row has a value. Per-campaign ROAS still shows where revenue exists."
    );
  }

  const zeroValueConverters = rows.filter(
    (r) => r.conversions > 0 && r.revenue === 0
  );
  if (zeroValueConverters.length > 0) {
    warnings.push(
      `${zeroValueConverters.length} converting campaign${zeroValueConverters.length === 1 ? "" : "s"} have $0 conversion value — treat those lines as lead/app objectives and judge on CPA, not 0x ROAS.`
    );
  }

  return NextResponse.json({
    kind: "csv" as const,
    fileName,
    rows,
    columnMap: parsed.columnMap,
    errors: parsed.errors,
    warnings,
    metrics,
  });
}
