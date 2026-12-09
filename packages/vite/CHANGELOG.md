# @kasugaijs/vite

## 0.1.0-rc.1

### Minor Changes

- [`131d376`](https://github.com/tarao1006/kasugai/commit/131d376fa3ff5fddc514d164537540e49d4f52ef) Thanks [@tarao1006](https://github.com/tarao1006)! - Move OpenAPI generation to the new `@kasugaijs/openapi` package. Add it with `generate.plugins: [openapi({ info })]` in place of `generate.openapi`, and describe a route with `export const openapi = spec(route, { summary, responses: { 404: { description } } })` in its file. `transform` is now `document`, and `operation` receives the generated operation and returns the one to write. `@kasugaijs/vite` gains `generate.plugins` for writing other files from the routes.

### Patch Changes

- Updated dependencies []:
  - kasugai@0.1.0-rc.1

## 0.1.0-rc.0

### Minor Changes

- [`f0edce6`](https://github.com/tarao1006/kasugai/commit/f0edce67794ce8cac603b1e3093a4b509765b9ae) Thanks [@tarao1006](https://github.com/tarao1006)! - First release candidate. File-based API routes with schema checks, a generated typed client with TanStack Query and SWR options, an OpenAPI document, and server adapters for Hono, h3 and Express.

### Patch Changes

- Updated dependencies [[`f0edce6`](https://github.com/tarao1006/kasugai/commit/f0edce67794ce8cac603b1e3093a4b509765b9ae)]:
  - kasugai@0.1.0-rc.0
