import type { components, operations } from "./openapi.js";

export type { components, operations, paths } from "./openapi.js";

/** An operation's id, e.g. `"createTask"`. */
export type OperationId = keyof operations;

type Op<K extends OperationId> = operations[K];

/** The JSON body an operation takes. */
export type Body<K extends OperationId> =
  Op<K> extends { requestBody: { content: { "application/json": infer B } } }
    ? B
    : Op<K> extends { requestBody?: { content: { "application/json": infer B } } }
      ? B
      : never;

/** The query parameters an operation takes. */
export type Query<K extends OperationId> =
  Op<K> extends { parameters: { query?: infer Q } } ? (Q extends object ? Q : never) : never;

type Json<R> = R extends { content: { "application/json": infer T } } ? T : never;

/** The JSON an operation answers with on success (200, 201 or 202). */
export type Success<K extends OperationId> =
  Op<K>["responses"] extends infer R
    ? R extends { 200: infer S }
      ? Json<S>
      : R extends { 201: infer S }
        ? Json<S>
        : R extends { 202: infer S }
          ? Json<S>
          : unknown
    : unknown;

/** Every error is JSON with a stable `error` code (https://app.honeyb.ai/docs/errors). */
export type ErrorBody = components["schemas"]["Error"];
