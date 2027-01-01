import fs from "node:fs";
import path from "node:path";
import { buildOpenApiDocument } from "../src/infrastructure/http/openapi/openApiSpec.js";

const outputPath = path.resolve(import.meta.dirname, "../openapi.json");
const doc = buildOpenApiDocument();

fs.writeFileSync(outputPath, `${JSON.stringify(doc, null, 2)}\n`, "utf-8");
console.log(`OpenAPI 3.1 specification exported to ${outputPath}`);
