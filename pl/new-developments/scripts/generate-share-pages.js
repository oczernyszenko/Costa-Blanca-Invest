name: Generate property share pages

on:
  workflow_dispatch:
  push:
    branches:
      - main
    paths:
      - 'pl/new-developments/projects.json'
      - 'pl/new-developments/scripts/generate-share-pages.js'
      - '.github/workflows/generate-share-pages.yml'

permissions:
  contents: write

concurrency:
  group: generate-share-pages
  cancel-in-progress: false

jobs:
  generate:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install dependencies
        run: npm install --no-save sharp node-fetch@3

      - name: Generate share pages
        run: node pl/new-developments/scripts/generate-share-pages.js

      - name: Save generated files
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

          git add pl/new-developments/share/
          git add pl/new-developments/share-images/

          if git diff --cached --quiet; then
            echo "No changes"
          else
            git commit -m "Update property sharing previews"
            git push
          fi
