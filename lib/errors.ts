/** An expected failure whose message is safe to show to the user. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_SIGNED_IN" | "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT" = "INVALID",
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const forbidden = (message = "You don't have permission to do that.") =>
  new AppError(message, "FORBIDDEN");
export const notFound = (what = "Record") => new AppError(`${what} not found.`, "NOT_FOUND");
