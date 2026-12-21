export class MarketplaceError extends Error {
  readonly status?: number
  readonly code?: string

  constructor(message: string, options: { status?: number; code?: string; cause?: unknown } = {}) {
    super(message, { cause: options.cause })
    this.name = 'MarketplaceError'
    this.status = options.status
    this.code = options.code
  }

  get isNotFound(): boolean {
    return this.status === 404
  }
}

export function isNotFoundError(error: unknown): boolean {
  return error instanceof MarketplaceError && error.isNotFound
}
