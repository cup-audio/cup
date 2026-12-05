import util from "node:util";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { ERROR_CODE } from "#src/contracts.ts";
import { createListenerOpenApiDocument } from "#src/hono-app.ts";

const HTTP_METHODS = ["get", "head", "post", "put", "patch", "delete"] as const;
const MUTATION_METHODS: ReadonlySet<string> = new Set(["post", "put", "patch", "delete"]);

const openApiDocumentSchema = z.object({
  paths: z.record(
    z.string(),
    z.partialRecord(
      z.enum(HTTP_METHODS),
      z.object({
        parameters: z.array(z.object({ in: z.string(), name: z.string() })).optional(),
        requestBody: z
          .object({ required: z.boolean().optional(), content: z.record(z.string(), z.unknown()) })
          .optional(),
        responses: z.record(
          z.string(),
          z.object({
            content: z.record(z.string(), z.object({ schema: z.unknown() })).optional(),
          }),
        ),
      }),
    ),
  ),
});

function listOperations() {
  const document = openApiDocumentSchema.parse(createListenerOpenApiDocument());
  return Object.entries(document.paths).flatMap(([path, pathItem]) =>
    HTTP_METHODS.flatMap((method) => {
      const operation = pathItem[method];
      return operation === undefined
        ? []
        : [{ name: `${method.toUpperCase()} ${path}`, method, operation }];
    }),
  );
}

describe("listener OpenAPI document", () => {
  test("matches the committed snapshot", async () => {
    await expect(
      `${JSON.stringify(createListenerOpenApiDocument(), undefined, 2)}\n`,
    ).toMatchFileSnapshot("./__snapshots__/openapi.json");
  });

  test("every operation declares error responses, each with the shared error schema", () => {
    const operations = listOperations().map(({ name, operation }) => ({
      name,
      errorResponses: Object.entries(operation.responses)
        .filter(([status]) => Number(status) >= 400)
        .map(([status, response]) => ({ name: `${status} ${name}`, content: response.content })),
    }));
    const allErrorResponses = operations.flatMap(({ errorResponses }) => errorResponses);
    const sharedErrorSchema = allErrorResponses[0]?.content?.["application/json"]?.schema;

    expect(
      operations
        .filter(({ errorResponses }) => errorResponses.length === 0)
        .map(({ name }) => name),
    ).toStrictEqual([]);
    expect(sharedErrorSchema).toMatchObject({
      properties: {
        error: {
          properties: { code: { enum: Object.values(ERROR_CODE) } },
          required: ["code", "message", "traceId"],
        },
      },
    });
    expect(
      allErrorResponses
        .filter(
          ({ content }) =>
            Object.keys(content ?? {}).join() !== "application/json" ||
            !util.isDeepStrictEqual(content?.["application/json"]?.schema, sharedErrorSchema),
        )
        .map(({ name }) => name),
    ).toStrictEqual([]);
  });

  test("every operation with request schemas declares the 400 response that the validation hook returns", () => {
    const operationsWithCustomHooks = new Set<string>();
    const operationsWithout400 = listOperations().flatMap(({ name, operation }) =>
      (operation.requestBody !== undefined || operation.parameters !== undefined) &&
      operation.responses["400"] === undefined &&
      !operationsWithCustomHooks.has(name)
        ? [name]
        : [],
    );

    expect(operationsWithout400).toStrictEqual([]);
  });

  test("every request body is required JSON", () => {
    const operationsWithOtherBodies = listOperations().flatMap(({ name, operation }) =>
      operation.requestBody !== undefined &&
      (operation.requestBody.required !== true ||
        Object.keys(operation.requestBody.content).join() !== "application/json")
        ? [name]
        : [],
    );

    expect(operationsWithOtherBodies).toStrictEqual([]);
  });

  test("no request body rejects unknown keys", () => {
    const rejectsUnknownKeys = (schema: unknown): boolean =>
      typeof schema === "object" &&
      schema !== null &&
      Object.entries(schema).some(
        ([key, value]) =>
          (key === "additionalProperties" && value === false) || rejectsUnknownKeys(value),
      );
    const operationsWithStrictBodies = listOperations().flatMap(({ name, operation }) =>
      rejectsUnknownKeys(operation.requestBody?.content) ? [name] : [],
    );

    expect(operationsWithStrictBodies).toStrictEqual([]);
  });

  test("every mutation requires the header that guards browser requests against forgery", () => {
    const mutationsWithoutHeader = listOperations().flatMap(({ name, method, operation }) =>
      MUTATION_METHODS.has(method) &&
      operation.parameters?.some(
        (parameter) =>
          parameter.in === "header" && parameter.name === "x-create-audiobook-from-url-request",
      ) !== true
        ? [name]
        : [],
    );

    expect(mutationsWithoutHeader).toStrictEqual([]);
  });
});
