export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPage?: number;
  [key: string]: unknown;
}

export interface ApiResponsePayload<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T | null;
  meta?: ApiMeta;
}

export function buildResponse<T>(
  statusCode: number,
  message: string,
  data: T | null = null,
  meta?: ApiMeta,
): ApiResponsePayload<T> {
  return { success: true, statusCode, message, data, ...(meta ? { meta } : {}) };
}
