# Respro download site

Vercel serves the plain HTML, CSS and JavaScript in `public/`. Use `site` as the project root and `public` as the output directory. There are no build dependencies or environment variables.

The page reads GitHub’s latest stable release when opened. It updates the version, release notes and source ZIP link together. If the API is rate-limited or JavaScript is disabled, GitHub’s stable latest-release link still leads to the source download. Publishing a GitHub release requires no site rebuild.

The layout is based on the [Canva download design](https://www.canva.com/design/DAHdxjIdlVg/WR2DKBfSxIMrTojQVHg9Mg/edit). The product image shows Respro’s repository assistant on the public Respro repository. Geist is distributed under the included SIL Open Font License.
