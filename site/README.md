# Respro download site

Vercel serves the plain HTML, CSS and JavaScript in `public/`. Use `site` as the project root and `public` as the output directory. There are no build dependencies or environment variables.

The page reads the latest stable release from `/api/latest` when opened. This Vercel function resolves GitHub’s latest-release redirect, adds recent stable releases from GitHub, and caches the result for one minute. The chooser updates the source ZIP, source TAR.GZ and release notes for the selected version. If the lookup fails or JavaScript is disabled, use the link to GitHub’s latest-release page. Publishing a GitHub release requires no site rebuild.

The layout and motion follow the [published Canva design](https://tamaraw-kfcccx.my.canva.site/). Bricolage Grotesque and JetBrains Mono are self-hosted Latin variable fonts from Fontsource under the included SIL Open Font Licenses.

The ticker can be paused with its button or the keyboard. With reduced motion enabled, the ticker wraps and all terminal commands appear immediately. The copy button always reads the complete commands, including while the typing animation runs.
