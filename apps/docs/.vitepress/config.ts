import { defineConfig } from "vitepress";

const repo = "https://github.com/ThFoxY/fennec-wge";

// The site's content lives in the repository's docs/ folder, so ADRs and guides
// are plain Markdown files that read well on GitHub too.
export default defineConfig({
  title: "Fennec",
  description: "The game engine for game jams. Small, fast, team-ready.",
  lang: "en-US",
  srcDir: "../../docs",
  srcExclude: ["archive/**"],
  base: "/fennec-wge/",
  // VitePress does not add the base to links in `head`.
  head: [["link", { rel: "icon", type: "image/svg+xml", href: "/fennec-wge/icon.svg" }]],
  cleanUrls: true,
  lastUpdated: false,
  rewrites: {
    "adr/README.md": "adr/index.md",
  },
  themeConfig: {
    nav: [
      { text: "Guide", link: "/guide/what-is-fennec" },
      { text: "Reference", link: "/reference/project-format" },
      { text: "Contributing", link: "/contributing/" },
      { text: "Decisions", link: "/adr/" },
      { text: "Roadmap", link: `${repo}/blob/main/ROADMAP.md` },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "Guide",
          items: [
            { text: "What is Fennec?", link: "/guide/what-is-fennec" },
            { text: "Getting started", link: "/guide/getting-started" },
          ],
        },
      ],
      "/reference/": [
        {
          text: "Reference",
          items: [
            { text: "Project format", link: "/reference/project-format" },
            { text: "Styles and types of games", link: "/reference/game-types" },
            { text: "Command line", link: "/reference/cli" },
            { text: "Events", link: "/reference/events" },
            { text: "Runtime", link: "/reference/runtime" },
            { text: "Renderer", link: "/reference/renderer" },
          ],
        },
      ],
      "/contributing/": [
        {
          text: "Contributing",
          items: [{ text: "Overview", link: "/contributing/" }],
        },
      ],
    },
    socialLinks: [{ icon: "github", link: repo }],
    editLink: {
      pattern: `${repo}/edit/main/docs/:path`,
      text: "Edit this page on GitHub",
    },
    search: { provider: "local" },
    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © 2026 The Fennec contributors",
    },
  },
});
