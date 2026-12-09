# @kasugaijs/openapi

## 0.1.0-rc.1

### Minor Changes

- [`131d376`](https://github.com/tarao1006/kasugai/commit/131d376fa3ff5fddc514d164537540e49d4f52ef) Thanks [@tarao1006](https://github.com/tarao1006)! - Move OpenAPI generation to the new `@kasugaijs/openapi` package. Add it with `generate.plugins: [openapi({ info })]` in place of `generate.openapi`, and describe a route with `export const openapi = spec(route, { summary, responses: { 404: { description } } })` in its file. `transform` is now `document`, and `operation` receives the generated operation and returns the one to write. `@kasugaijs/vite` gains `generate.plugins` for writing other files from the routes.

### Patch Changes

- Updated dependencies [[`131d376`](https://github.com/tarao1006/kasugai/commit/131d376fa3ff5fddc514d164537540e49d4f52ef)]:
  - @kasugaijs/vite@0.1.0-rc.1
  - kasugai@0.1.0-rc.1
