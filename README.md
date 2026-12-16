# Neksoft Website + Neksoft Studio CMS

**Runtime:** Next.js 16.5.0 · React 19.2.0 · App Router · Node.js 22 LTS recommended.

The approved website and CMS are in this single Next.js App Router project. The 43 existing routes, 138 editable sections, approved artwork, product pages, styling and motion are seeded from the last accepted Next.js website. The default global layout is **Approved original**. CMS content, enquiries and media metadata are stored in MongoDB Atlas on Vercel; new uploaded image and video bytes are stored in Cloudflare R2. Existing GridFS and local media remain readable.

## Quick start on your computer

Requirements: Node.js 22 LTS and npm. Extract the ZIP, open the extracted folder in a terminal and run:

```sh
npm run setup
npm install
npm test
npm run build
npm start
```

`npm run setup` creates a private `.env.local` with a random administrator password and session secret. Save the printed password securely. It never overwrites an existing configuration. The default settings are for local HTTP review only and are **not appropriate for a public site**.

- Website: http://localhost:3000/
- CMS: http://localhost:3000/cms/
- Sign in with the generated password. Do not share it with website visitors.

## Deploy on a single persistent Node.js server (recommended)

A single-server deployment may use a persistent disk. A Dockerfile and Compose file are included. Vercel production uses MongoDB Atlas for CMS records and Cloudflare R2 for new uploaded media.

1. Extract the complete project onto the server. Generate `.env.local` with `npm run setup` (or copy `.env.example` and manually generate strong credentials and a random session secret of at least 32 characters).
2. Set `APP_ORIGIN=https://your-staging-domain.example` to the exact HTTPS origin you will use in the browser. Set `CMS_COOKIE_SECURE=true`, `SITE_INDEXABLE=false`, and keep `CMS_PASSWORD` / `CMS_SECRET` private. Use a different password and secret per environment. If this non-Vercel deployment should use MongoDB, set `CMS_STORAGE_PROVIDER=mongodb` and configure `MONGODB_URI`; otherwise local persistent storage remains the default. Do not commit `.env.local`.
3. With Docker and Docker Compose installed, run:

```sh
docker compose up --build -d
```

   The service binds to `127.0.0.1:3000` on the host and stores its private state in a named persistent volume (`neksoft_data` in the Compose project). Configure an HTTPS reverse proxy, such as Nginx or Caddy, to this port, with the correct public `Host` header. Do not expose port 3000 directly. Configure reverse-proxy request limits (e.g. 9 MB), timeouts, TLS, security monitoring and rate limits. Confirm storage ownership and disk space. Never remove the volume on a normal redeploy (`docker compose down -v` would remove it).
4. Open your staging URL and `/cms/`. Exercise the launch checklist below before sharing with clients. The CMS and public site are the same app; do not deploy a separate copy of the static HTML.
5. After review, configure the production canonical origin in CMS > Design & branding, publish, set `APP_ORIGIN=https://neksoft.com` and `SITE_INDEXABLE=true` on the production deployment, restart the server, and verify robots and sitemap. Point the production domain only after the existing URL/media inventory and redirects have been reviewed. Preserve/backup the existing WordPress site during migration.

Without Docker: use `npm install`, `npm test`, `npm run build`, then `npm start` under a single long-running Node process supervised by a process manager. Local filesystem storage remains available for development and single-server hosting; set `CMS_STORAGE_PROVIDER=mongodb` and `MONGODB_URI` to use MongoDB for CMS records. Set `CMS_MEDIA_STORAGE_PROVIDER=r2` to store uploaded media in Cloudflare R2.

### Vercel and MongoDB Atlas

Set `MONGODB_URI` to the rotated Atlas connection string in Vercel's server-side Production environment (and Preview if needed). The optional `MONGODB_DB` overrides the database name encoded in that URI. Set `CMS_MEDIA_STORAGE_PROVIDER=r2`, `CF_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `R2_PUBLIC_BASE` as server-only variables. `CF_API_TOKEN` and `CF_CUSTOMER_CODE` are not required for object uploads. Vercel production automatically selects MongoDB for CMS records; any legacy `CMS_DATA_DIR` setting is ignored there. Atlas must allow connections from the Vercel deployment.

CMS records are isolated in the `neksoft_cms_records` collection. New image binaries are stored under the `media/` prefix in the configured R2 bucket; media metadata stays in MongoDB. Grant the Atlas application user read/write access to the existing CMS database, and create an R2 API token with object read/write access to that bucket. New URLs use `R2_PUBLIC_BASE` when configured; the existing `/media/<id>` route continues to serve legacy local/GridFS assets and R2 assets if needed. Existing CloudFront URLs remain supported.

To preserve data from the old local CMS directory, first deploy with the same `MONGODB_URI`, then run `CMS_DATA_DIR=<old-local-data-directory> npm run migrate:mongodb` on a machine that can read that directory. The migration leaves local files untouched, does not overwrite existing Mongo records or GridFS files, and reports missing local media instead of silently dropping it. Migrated legacy media stays in its original storage; new uploads use R2.

## How to use Neksoft Studio

- Pages: select one of the seeded 43 pages or create/duplicate a new page using service, case-study, landing page or article templates. New pages default to noindex until completed. Add links to new pages using the shared navigation or page content editor.
- Sections & content: select a section and edit its copy, links, image source and alt text. Add hero, text, capability grid, metrics, image feature, process, FAQ or CTA sections; duplicate, delete, hide, reorder with drag-and-drop or arrow controls, and select a section presentation preset. Advanced structure lets you edit existing CSS classes and add, reorder, duplicate or remove nested elements. Use established component structures for interactive features. This is a structured page builder, not an unrestricted Figma/Webflow-like canvas or arbitrary JavaScript/CSS editor.
- Layout presets: Approved original, Enterprise, Editorial, Product showcase, Compact. Choose a site-wide preset or override it per page. Presets retain content; individual section variants include centered, stacked, reversed, wide, dark and light. The approved default applies no new layout overrides. Restore an individual original page in its Layout tab, or restore the full approved website under Versions.
- Design & branding: change shared colors, typography presets, radius, motion, brand logo, favicon, site name, canonical origin, default social image and telephone schema. Product-specific artwork and colors remain part of their section designs and may need individual edits. Typography uses built-in font stacks; no licensed exact Neksoft font is bundled. Upload a high-resolution official PNG/WebP logo to replace the recreated default.
- Header & navigation / Footer: shared editable structured content. Edit or add links using the nested element editor; navigation order is shared by all pages.
- Media library: includes approved local assets. New PNG, JPEG, WebP, GIF or AVIF uploads stream to Cloudflare R2 up to `UPLOAD_MAX_IMAGE_BYTES` (10 MB by default); MP4, WebM and MOV videos use `UPLOAD_MAX_VIDEO_BYTES` (100 MB by default). Videos can be embedded in pages from the media library. SVG uploads are intentionally not accepted; existing trusted SVG assets are included. Uploaded assets are public URLs (not private documents). Unused uploaded assets can be deleted; references in saved or published content are protected. Use descriptive alternative text.
- SEO & URL: edit unique page title, meta description, social image, breadcrumb label and indexability. Renaming updates internal links and creates a permanent 308 redirect. Add additional legacy redirects under Redirects. Canonicals, social tags, schema and sitemap use published values. Publication validates visible local asset references, internal links and the presence of exactly one H1 and descriptive metadata for indexable pages. It does not guarantee ranking or check external links.
- Save draft: saves your working edits privately. Preview: opens the saved draft with desktop, tablet and mobile widths. Preview links and contact form submission are intentionally disabled. Publish: atomically switches the entire draft to the public version. The public website server-renders the latest published content on each request, without a rebuild; already-open browser tabs need to refresh/navigate. Avoid placing an externally cached full-page CDN in front of dynamic routes unless you also configure invalidation.
- Versions & backup: keeps the last 10 previous publication snapshots, plus the immutable approved baseline. Restore to draft, review, then publish. Export/import JSON content snapshots. Content export is not a complete backup of uploaded images or enquiries. Back up the MongoDB `neksoft_cms_records` collection, R2 bucket and any legacy GridFS bucket together, and test restoration. Local deployments should also back up their persistent data directory.
- Enquiries: the original demo download form is the default. In Design & branding, enable stored enquiries and publish to activate a server-backed contact form with consent and a private inbox. Edit the privacy notice for your actual collection, purpose, retention, rights and storage arrangements first. Inbox permits viewing, JSON export and deletion. No email delivery, CRM integration or automatic notifications are configured; monitor the inbox, or integrate your preferred delivery service later. Restrict backup access and retention.

## Security and launch checklist

The CMS uses a single administrator credential configured through environment variables, signed expiring HttpOnly cookies, SameSite strict and Secure cookies over HTTPS, same-origin mutation checks, request size limits, simple in-process login/contact throttling, restricted structured content rendering, raster image signature checks, and private non-indexable draft endpoints. MongoDB and R2 credentials remain server-side; uploaded media URLs are public. Existing CloudFront URLs are still supported. It is not a multi-user CMS with roles, MFA, SSO or an external authentication provider. Rotate CMS credentials, the session secret, the exposed Atlas password, AWS keys and Cloudflare tokens immediately; logout clears the current browser cookie, while changing the secret revokes all signed sessions. Use a strong generated password, HTTPS, restricted admin access (VPN/IP allowlist where possible), backups, production monitoring, dependency security updates and a qualified security review. The image upload check verifies signatures rather than scanning/decoding every image; add scanning if required.

Before going live:

- Run `npm test`, `npm run build`, `npm audit` and a production staging smoke test. Commit the lockfile generated by a successful installation and review patched Next.js/React dependency versions.
- Test administrator sign-in/out, draft privacy, editing, media upload, publication, reset/rollback, URL redirects, persistence after restart, preview and responsive layout on a real deployed instance. Confirm no draft content is exposed to anonymous users and no admin routes are indexed.
- Confirm website navigation, all product images, contact CTA contrast, mobile breakpoints and existing interactive animations across the 43 original pages. Verify new pages and alternate presets.
- Review approved content, commercial metrics, client permissions, copyright, event/founder placeholders, office details and legal/privacy notice. The previous approved package contains recreated logo artwork, fallback typography, illustrative product art and historical photo placeholders; those are intentionally preserved, not claimed to be official replacements. Replace from the CMS where available.
- Preserve important URLs, verify the full original WordPress sitemap, Search Console exports and media paths, add missing redirects, and check HTTP responses. Known legacy mappings are included but not exhaustive.
- Validate canonical URLs, Open Graph images, robots.txt, sitemap.xml, page metadata, HTTPS, accessibility, performance, search indexing and analytics before cutover.

## Implementation notes

`lib/seed.mjs` — immutable content derived from the approved project; `lib/model.mjs` — allowlisted structured content model, renderer, metadata; `lib/mongodb.mjs` — cached MongoDB Atlas connection and GridFS bucket for legacy media; `lib/r2.mjs` — Cloudflare R2 object operations; `lib/store.mjs` — local, MongoDB/GridFS and R2 media storage; `scripts/migrate-cms-to-mongodb.mjs` — one-time local-data migration; `lib/auth.mjs` — administrator authentication; `app/[[...slug]]/page.js` — public dynamic server-rendered routes; `app/cms/` and `public/cms.js` — Studio; `app/api/cms/` — authenticated actions; `app/api/contact/` — enquiry storage; `app/media/[id]/` — streamed media retrieval; `app/cms-layouts.css` — optional design presets; `public/cms-preview.css` — approved stylesheet + layout presets copied for draft preview; `app/style.css` and `public/site.js` — approved visual and interaction layer. When changing website CSS in code, regenerate `public/cms-preview.css` from `app/style.css` and `app/cms-layouts.css`.

Layout patterns are inspired by conventional B2B service pages and outcome-led product/case-study layouts used on competitor sites (e.g. https://arbisoft.com/core-capabilities, https://arbisoft.com/case-studies, https://10pearls.com/casestudies/). They are original presets, not reproductions of competitor CMS internals.

## Easy Studio interface (latest revision)
The CMS opens on a task-based home screen. Choose Edit a page, Change the design, Upload pictures or Read messages. Website pages can be searched and filtered. Choose a section, edit Words & pictures, and use Preview changes before Publish changes. Save changes keeps edits private. Page design includes the same five presets. Google & page link contains search settings. Optional technical controls remain under More section options or the relevant secondary navigation item. The existing storage and publishing rules are unchanged.

### Side-by-side live preview
Open a page, Look & feel, Top menu or Bottom of website. The private preview updates as you edit (280 ms debounce), even before Save changes. Choose Computer, Tablet or Phone; select a page when editing shared settings. Hide/show the preview when needed. The preview does not save or publish changes. Invalid incomplete values temporarily pause updates. The parallel preview disables website scripts and submissions for safety; use the existing Preview tab for interactive motion review.

## Updated Tasdeeq case study

The Tasdeeq detail page now includes the four-panel web platform, separate User App and Worker App, existing-user migration, verification categories, QA automation, test-driven development, DevOps/CI/CD, production activation and the reported delivery timeline of approximately one-quarter of the earlier estimate. The public platform figures are labelled separately from Neksoft delivery outcomes. Tasdeeq's current public website lists 850,000+ app downloads, 500,000 workers verified, 300,000 employers using the platform and 15,000 individual backgrounds verified: https://tasdeeq.org/ . Confirm the figures with Tasdeeq before publication because website metrics can change.

The shared header/footer now use the Neksoft logo image supplied in this conversation. No standalone Neksoft font file was included with the assets, so the existing approved system-font fallback remains; upload the licensed brand font in the design system if you want the exact corporate typeface embedded.
