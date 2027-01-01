# App Tester AI Agent Studio

Paste or open a web app, test it, and let an AI model of your choice improve it. Everything runs in your browser.

- **Source:** edit an HTML app with a live preview. Work is kept as you type, and projects can be saved, reopened, exported and imported.
- **AI Agent:** ask a model, or let it work toward a goal. It can look at and use the app on its own. Every change to your source or tests shows a diff first and keeps a snapshot.
- **Providers:** OpenAI, Claude, Gemini, Grok, GLM, Ollama, any OpenAI-compatible server, or a command-line tool. A backup provider is off until you choose one.
- **Tests:** write tests with `test`, `typeValue`, `clickElement`, `assertText`, `assertVisible`, `assertCount`, `waitFor`, `pressKey`, `assertNoErrors`, `assert`, `sleep`, `doc()` and `win()`. **Quick check** looks for errors, phone layout and accessibility problems without AI. Reports download as HTML or JSON.
- **CLI Bridge:** a small Node program for your own computer. It runs the commands you allow, and it can pass model calls through so your API keys stay off the page.

**About keys:** the preview shares the studio's page, so an app you open can read a key you typed in. Open only apps you trust while a key is loaded, or let the bridge hold the keys.

The studio is one file, `public/studio.html`, shown by a small Next.js page. `public/studio-original.html` is the first version, kept as it was.

## Tests

The browser tests make up every AI reply, so they need no keys and cost nothing:

```bash
mkdir -p .pw && npm install --prefix .pw playwright@1.63.0 && npx --prefix .pw playwright install chromium
PLAYWRIGHT_DIR=$PWD/.pw node --test tests/studio.test.mjs
```

## Built with v0

This repository is linked to a [v0](https://v0.app) project. You can continue developing by visiting the link below -- start new chats to make changes, and v0 will push commits directly to this repo. Every merge to `main` will automatically deploy.

[Continue working on v0 →](https://v0.app/chat/projects/prj_25ER3u0Ruh2YwxGD05P1ceqAfopo)

## Getting Started

With pnpm, install dependencies from the existing `pnpm-lock.yaml` before starting the development server:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Learn More

To learn more, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [v0 Documentation](https://v0.app/docs) - learn about v0 and how to use it.
