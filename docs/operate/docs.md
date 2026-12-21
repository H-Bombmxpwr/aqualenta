# These docs

<p class="lede">Sphinx, written in Markdown, built by GitHub Actions and served by GitHub Pages.</p>

## Layout

```text
docs/
  conf.py              Sphinx settings: MyST Markdown, the Furo theme, the game's colours
  requirements.txt     sphinx, furo, myst-parser, sphinx-copybutton
  index.md             the landing page and the table of contents
  play/                the player's guide
  develop/             how the game is built
  operate/             deployment, the API, this page
  credits.md
  _static/
    acqua.css          the paper-and-terracotta look, after public/credits.html
    favicon.svg        the logo
    tp/                the teleport pictures (copied from public/tp/)
.github/workflows/docs.yml   builds and publishes on every push to main
```

The pages are [MyST Markdown](https://myst-parser.readthedocs.io): ordinary Markdown, plus Sphinx features
when needed:

- `{doc}` links between pages
- `:::{note}` admonitions
- `{kbd}` keys
- definition lists
- toctrees for the navigation

## Building locally

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r docs/requirements.txt
sphinx-build -b html docs docs/_build/html
open docs/_build/html/index.html        # macOS; or just open the file in a browser
```

For live reload while writing, use `pip install sphinx-autobuild`, then
`sphinx-autobuild docs docs/_build/html`.

`docs/_build/` is in `.gitignore`.

## Publishing on GitHub Pages

The workflow `.github/workflows/docs.yml` runs on every push to `main` that changes something in `docs/` (or
the workflow itself). It has two jobs:

1. **Build:** installs Python and the requirements, then runs `sphinx-build -W`. Warnings count as errors, so
   a broken link fails the build instead of going live.
2. **Deploy:** uploads the HTML as a Pages artifact and publishes it.

### One-time setup on GitHub

1. Push the `docs/` folder and `.github/workflows/docs.yml` to `main`.
2. On GitHub, open the repository → **Settings** → **Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**. Not *Deploy from a branch*.
4. Open the **Actions** tab. The *Docs* workflow runs on the push. If it ran before Pages was enabled and
   failed, click **Run workflow** (or re-run the failed job).
5. When it's green, the site is at **`https://h-bombmxpwr.github.io/aqualenta/`**. The URL also shows on the
   Pages settings screen and on the deploy job.

From then on, every push to `main` that changes the docs rebuilds and republishes them in a minute or two.

:::{tip}
- **Pages on a private repository:** needs a paid GitHub plan. On a public repository it's free.
- **Deploy branch rules:** under *Settings → Environments → github-pages*, the deployment branch rule should
  allow `main` (the default).
- **A custom domain:** set it under *Settings → Pages*.
:::

## Style

These docs match the game's credits page:
- **Paper:** a paper background (`#f4e8d4`) with cream cards (`#fbf3e6`).
- **Text:** warm ink (`#2a2420`), with terracotta (`#c8603f`) for links and buttons.
- **Type:** italic, light Palatino-style serif headings.

In dark mode the colours follow the game's glass panels. The colours are set in `conf.py`
(`light_css_variables` and `dark_css_variables`). The rest is in `_static/acqua.css`.

When writing:
- **Keep pages short and plain:** headings, a lede, tables for reference.
- **Use pictures generously, but keep them small.** JPEG or WebP, a few dozen KB each, in `_static/`.
- **When code changes behaviour, change the page that describes it.**
