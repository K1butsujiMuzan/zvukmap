import type { OpenAPIObject } from '@nestjs/swagger';
import { authPaths, authSchemas } from './auth/auth.openapi.js';

export function completeOpenApi(document: OpenAPIObject): OpenAPIObject {
  for (const path of Object.values(document.paths)) {
    for (const operation of [path.get, path.post]) {
      if (!operation) continue;

      for (const parameter of operation.parameters ?? []) {
        if (
          !('$ref' in parameter) &&
          parameter.in === 'query' &&
          parameter.schema &&
          'type' in parameter.schema &&
          parameter.schema.type === 'array'
        ) {
          parameter.style = 'form';
          parameter.explode = true;
        }
      }

      for (const status of [400, 401, 404]) {
        const response = operation.responses[status];
        if (!response || '$ref' in response || response.content) continue;
        response.content = {
          'application/json': {
            schema: {
              type: 'object',
              required: ['statusCode', 'message'],
              properties: {
                statusCode: { type: 'integer', example: status },
                message:
                  status === 400
                    ? {
                        oneOf: [
                          { type: 'string' },
                          { type: 'array', items: { type: 'string' } },
                        ],
                      }
                    : { type: 'string' },
                error: { type: 'string' },
              },
            },
          },
        };
      }
    }
  }

  const schemas = ((document.components ??= {}).schemas ??= {});
  for (const schema of Object.values(schemas)) {
    if ('$ref' in schema) continue;
    for (const property of Object.values(schema.properties ?? {})) {
      if ('$ref' in property || !property.nullable) continue;
      if (property.allOf?.length === 1 && '$ref' in property.allOf[0]) {
        // In OpenAPI 3.0 an allOf reference still rejects null.
        property.oneOf = [
          property.allOf[0],
          { type: 'object', nullable: true, enum: [null] },
        ];
        delete property.allOf;
        delete property.type;
        delete property.nullable;
      } else if (property.enum && !property.enum.includes(null)) {
        property.enum = [...property.enum, null];
      }
    }
  }

  Object.assign(schemas, authSchemas);
  Object.assign(document.paths, authPaths);
  return document;
}
