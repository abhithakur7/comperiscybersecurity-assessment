// Validates a GraphQL SDL file: parses it and builds a schema (fails on unknown
// types, bad directive use, duplicate fields, etc.). Usage: node scripts/check-graphql.mjs <file>
import { readFileSync } from 'node:fs';
import { buildSchema } from 'graphql';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/check-graphql.mjs <schema.graphql>');
  process.exit(2);
}

try {
  const schema = buildSchema(readFileSync(file, 'utf8'));
  const types = Object.keys(schema.getTypeMap()).filter((name) => !name.startsWith('__'));
  const count = (type) => Object.keys(type?.getFields() ?? {}).length;
  console.log(
    `${file}: valid (${types.length} types, ${count(schema.getQueryType())} queries, ${count(schema.getMutationType())} mutations)`,
  );
} catch (error) {
  console.error(`${file}: invalid\n${error.message}`);
  process.exit(1);
}
