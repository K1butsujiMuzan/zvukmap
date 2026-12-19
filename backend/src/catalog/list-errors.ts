import type { ApiResponseOptions } from '@nestjs/swagger';

const errorProperties = {
  statusCode: { type: 'integer' },
  error: { type: 'string' },
  message: { type: 'string' },
};

export const invalidListQuery: ApiResponseOptions = {
  description:
    'Invalid query, unknown genre, incompatible filters or invalid cursor.',
  schema: {
    type: 'object',
    required: ['statusCode', 'error', 'message'],
    properties: {
      ...errorProperties,
      message: {
        oneOf: [
          { type: 'string' },
          { type: 'array', items: { type: 'string' } },
        ],
      },
    },
    example: {
      statusCode: 400,
      error: 'Bad Request',
      message: 'Cursor does not match the query',
    },
  },
};

export function listTerritoryNotFound(message: string): ApiResponseOptions {
  return {
    description: message,
    schema: {
      type: 'object',
      required: ['statusCode', 'error', 'message'],
      properties: errorProperties,
      example: { statusCode: 404, error: 'Not Found', message },
    },
  };
}
