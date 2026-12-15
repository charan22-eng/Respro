# Respro download site

Vercel serves the plain HTML, CSS and JavaScript in `public/`. Use `site` as the project root and `public` as the output directory. There are no build dependencies or environment variables.

The page reads the latest stable release from `/api/latest` when opened. This Vercel function resolves GitHub’s latest-release redirect and caches the result for one minute. The page updates the version, release notes and source ZIP link together. If the lookup fails or JavaScript is disabled, the button opens GitHub’s latest-release page. Publishing a GitHub release requires no site rebuild.

The layout is based on the [Canva download design](https://www.canva.com/design/DAHdxjIdlVg/WR2DKBfSxIMrTojQVHg9Mg/edit). The product image shows Respro’s repository assistant on the public Respro repository. Geist is distributed under the included SIL Open Font License.
