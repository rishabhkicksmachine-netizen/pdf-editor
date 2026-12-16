# PDF Editor

A browser-based PDF editor. Open a PDF to add text, highlights, freehand drawings, and rectangles, insert or delete pages, and download the edited PDF. Documents stay in your browser.

## Run locally

```sh
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Use

Choose a PDF, select an editing tool from the toolbar, and make changes on the page. Download exports the current document with its annotations.

## Publish

Pushing to `main` builds and deploys the site to GitHub Pages. The workflow publishes the `dist` build and does not upload documents opened in the editor.
