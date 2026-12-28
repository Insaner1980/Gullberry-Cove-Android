import { defineConfig, regexMatcher } from "deepsec/config";

export default defineConfig({
  plugins: [{
    name: "gullberry-kotlin",
    matchers: [{
      slug: "gullberry-kotlin-review",
      description: "Review production Kotlin, which the built-in language matchers do not select.",
      noiseTier: "noisy",
      filePatterns: ["app/src/main/**/*.kt"],
      examples: ["package com.finnvek.gullberrycove"],
      match(content) {
        return regexMatcher("gullberry-kotlin-review", [{
          regex: /^package\s+com\.finnvek\.gullberrycove(?:\.\w+)*\s*$/gm,
          label: "Production Kotlin security review"
        }], content);
      }
    }]
  }],
  projects: [{
    id: "gullberry-cove-android",
    root: "..",
    promptAppend: "Review this Android game for defensive fixes. Check the local WebView origin and message validation, postcard sharing, purchase and consent state, Android component exposure and sensitive logs. Do not access devices, credentials or other projects.",
    priorityPaths: ["app/src/main/", "game/src/"]
  }]
});
