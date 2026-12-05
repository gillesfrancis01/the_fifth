# Portfolio managed from the admin — design

Date: 2026-12-05. Trello card: « Ajouter à la partie admin l'option pour mettre à jour le portfolio ».

## Today

The 3 portfolio projects are hard-coded in `src/constants/{en,fr,es}.ts` and shown on the home
page (`PortfolioList`), the Portfolio page (`PortfolioList`) and the Service page (`PortfolioFull`
slider). Changing them means editing code.

## Decisions (Arnold, 2026-12-05)

- Projects move to a new Appwrite collection `portfolio`, created by a script with the server API key.
  The 3 current projects (and their images) are imported so the site looks the same.
- Texts are entered in **French and English**. The Spanish site shows the English text.
- Admin page: **add, edit, delete**. No reordering, no hide switch.

## Data

Collection `portfolio` (id overridable with `NEXT_PUBLIC_APPWRITE_COLLECTION_PORTFOLIO`), no client
permissions (read server-side with the API key, like the other collections):

| Attribute        | Type          | Required |
| ---------------- | ------------- | -------- |
| `name_fr`        | string 200    | yes      |
| `name_en`        | string 200    | yes      |
| `client`         | string 200    | no — empty shows "Anonyme / Anonymous / Anónimo" |
| `description_fr` | string 2000   | yes      |
| `description_en` | string 2000   | yes      |
| `image`          | string 500    | yes — Appwrite file ID in the events bucket |

Order on the site: newest first (`$createdAt` desc). The import creates project 3, then 2, then 1,
so the current order is kept and new projects appear first.

## Code

- `src/app/actions/portfolio.ts`: `getPortfolio()` (public; returns `null` on error so the site falls
  back to the hard-coded projects instead of showing an empty section), `createPortfolioItem`,
  `updatePortfolioItem`, `deletePortfolioItem` (admin session required, fields validated and trimmed,
  revalidates `/`, `/portfolio`, `/service`, `/admin/portfolio`). Deleting a project also deletes its
  image file (best effort).
- Image upload reuses `uploadGalleryImage` (admin-only, events bucket, returns the file ID).
- `src/utils/appwriteImage.ts`: turns a file ID (or a `/path` / `http` URL) into a displayable URL.
- Public pages fetch the projects on the server and pass them to the existing client components,
  which pick the FR or EN text from the current language.
- Admin: `/admin/portfolio` page + `PortfolioManager` (list, form in a panel, delete with confirmation),
  link in the sidebar and bottom navigation.
- `scripts/setup-portfolio-collection.mjs`: idempotent setup + import (skips what already exists).
