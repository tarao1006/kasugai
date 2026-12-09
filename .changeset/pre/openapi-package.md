---
"@kasugaijs/openapi": minor
"@kasugaijs/vite": minor
---

Move OpenAPI generation to the new `@kasugaijs/openapi` package. Add it with `generate.plugins: [openapi({ info })]` in place of `generate.openapi`, and describe a route with `export const openapi = spec(route, { summary, responses: { 404: { description } } })` in its file. `transform` is now `document`, and `operation` receives the generated operation and returns the one to write. `@kasugaijs/vite` gains `generate.plugins` for writing other files from the routes.
