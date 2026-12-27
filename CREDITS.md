# Credits

## Dataset
- `data/dataset/` (120 restaurants, 3,000 dishes, 40 sample intents) is the **Twiggy Genie v1 dataset** supplied for India AI Open, Round 2 (AI Engineer, Build). IDs and values are kept unchanged.
- Restaurant descriptions in the dataset include deliberate prompt-injection traps; the app treats them as untrusted data and never returns them to clients.

## Food photography
- `public/images/*.webp` (biryani, chole-bhature, dosa, food-spread, misal-pav, paneer-roll, tiffin-fallback, vada-pav) are illustrative food images bundled with this project.
- They are labelled in the UI as illustrative and are never presented as a specific restaurant's dish.
- The original download URLs were not preserved in the repository history. If you re-source or replace them, add the Unsplash / Pexels photo URLs here before publishing.

## Fonts
- **Bricolage Grotesque** and **Instrument Sans**, loaded through `next/font/google` (SIL Open Font License).

## Open-source software
- [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), [Drizzle ORM](https://orm.drizzle.team/), [postgres.js](https://github.com/porsager/postgres)
- [Vercel AI SDK](https://sdk.vercel.ai/) + [`@ai-sdk/google`](https://www.npmjs.com/package/@ai-sdk/google)
- [mcp-handler](https://www.npmjs.com/package/mcp-handler) + [`@modelcontextprotocol/server`](https://www.npmjs.com/package/@modelcontextprotocol/server), [zod](https://zod.dev/)
- [motion](https://motion.dev/), [three.js](https://threejs.org/), [@react-three/fiber](https://docs.pmnd.rs/react-three-fiber), [@react-three/drei](https://github.com/pmndrs/drei), [Lenis](https://lenis.darkroom.engineering/), [lucide-react](https://lucide.dev/), [clsx](https://github.com/lukeed/clsx)
- Development: [TypeScript](https://www.typescriptlang.org/), [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/), [Testing Library](https://testing-library.com/), [ESLint](https://eslint.org/), [tsx](https://tsx.is/)

## AI tools
- Runtime assistant: **Google Gemini** (`GEMINI_MODEL`, currently `gemini-3.5-flash-lite`, with `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite` tried once when the primary is rate-limited or unavailable) through the Vercel AI SDK. When the key is missing, both models fail, or no reply is returned, the app returns a clean honest fallback message and keeps the cart.
- Built with the **OpenCode** coding agent (DeepSeek V4.1 Flash model) under human review, following the event's design prompt and engineering rules.
