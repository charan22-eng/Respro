# Respro download site

Vercel serves the plain HTML, CSS and JavaScript in `public/`. Use `site` as the project root and `public` as the output directory. There are no build dependencies or environment variables.

The page reads the latest stable release from `/api/latest` when opened. This Vercel function resolves GitHub’s latest-release redirect, adds recent stable releases from GitHub, and caches the result for one minute. The chooser updates the source ZIP, source TAR.GZ and release notes for the selected version. If the lookup fails or JavaScript is disabled, use the link to GitHub’s latest-release page. Publishing a GitHub release requires no site rebuild.

The layout follows the full [Canva download design](https://canva.link/3zvjt5w1xfb3ipq). Geist is distributed under the included SIL Open Font License.
