/** Error carrying an HTTP status code for route handlers to translate. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export function httpStatus(e: unknown): number {
  return e instanceof HttpError ? e.status : 500;
}
