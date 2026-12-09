<p align="center">
  <img src="./assets/logo.svg" alt="kasugai" width="128" height="128">
</p>

<h1 align="center">kasugai</h1>

<p align="center">
  File-based API routes that generate a typed client, TanStack Query and SWR options, and OpenAPI.
</p>

Kasugai (鎹) - _**means the iron staple that joins two pieces of timber, in Japanese**_ - joins your server and your frontend. Put a route file in `src/routes`, and the URL, the validation and a typed client follow from it.

```ts
// src/routes/users/getUser.ts  →  GET /api/users/getUser
export default r.query({
  method: "get",
  input: z.object({ id: z.string() }),
  output: z.object({ id: z.string(), name: z.string() }),
  handler: async ({ ctx, input }) => ctx.db.users.find(input.id),
});
```

```ts
// frontend
const user = await api.users.getUser({ id: "1" });
const { data } = useQuery(queries.users.getUser({ id: "1" }));
```

## Features

- **File-based routing.** The file path is the URL. Adding a route is adding a file.
- **Validated input and output.** Any [Standard Schema](https://standardschema.dev) library validates both the request and the response.
- **Generated, not inferred.** The frontend imports plain generated code instead of inferring types from the server, so type checking stays fast as routes grow.
- **One definition, many outputs.** A fetch client, TanStack Query `queryOptions` / `infiniteQueryOptions` / `mutationOptions`, SWR keys and fetchers, and an OpenAPI 3.1 document.
- **Streaming.** Async generator handlers become Server-Sent Events and `for await` on the client.
- **Bring your own server.** Routes run on Hono, h3 or Express (v4 and v5) through a thin adapter. The routes and the generated client stay the same whichever you choose.
- **Unopinionated.** Kasugai only does routing, context and validation. Auth, transactions and middleware stay in your framework and your own code, as plain functions around the router.

## Packages

| Package                                                                  | Description                                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [`kasugai`](https://www.npmjs.com/package/kasugai)                       | Route definitions (`createRouter`) and route checks                          |
| [`@kasugaijs/hono`](https://www.npmjs.com/package/@kasugaijs/hono)       | Registers routes on a [Hono](https://hono.dev) app                           |
| [`@kasugaijs/h3`](https://www.npmjs.com/package/@kasugaijs/h3)           | Registers routes on an [h3](https://h3.dev) (v2) app                         |
| [`@kasugaijs/express`](https://www.npmjs.com/package/@kasugaijs/express) | Registers routes on an [Express](https://expressjs.com) (v4 or v5) app       |
| [`@kasugaijs/zod`](https://www.npmjs.com/package/@kasugaijs/zod)         | [Zod](https://zod.dev) adapter: checks, JSON Schema conversion, `queryArray` |
| [`@kasugaijs/vite`](https://www.npmjs.com/package/@kasugaijs/vite)       | Vite plugin, code generation, and the `kasugai` CLI                          |

## Install

```sh
npm install kasugai @kasugaijs/hono @kasugaijs/zod hono zod
npm install -D @kasugaijs/vite vite
```

With h3 or Express, install `@kasugaijs/h3` and `h3`, or `@kasugaijs/express` and `express`, in place of the Hono packages. Kasugai requires Zod 4.1+ and Vite 7 or 8.

## Documentation

The guide, from the quick start to code generation, OpenAPI, pagination, forms and streaming, is at **[tarao1006.github.io/kasugai](https://tarao1006.github.io/kasugai/)**.

## Development

```sh
mise install  # also sets up the git hooks (hk)
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm --filter @kasugaijs/website dev  # documentation site (Astro + Nimbus)
```

## License

[MIT](./LICENSE)
