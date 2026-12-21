# Sphinx configuration for the Acqua Lenta docs.
# Build locally:  pip install -r docs/requirements.txt && sphinx-build -b html docs docs/_build/html
# Published to GitHub Pages by .github/workflows/docs.yml on every push to main.

project = "Acqua Lenta"
author = "Acqua Lenta contributors"
copyright = "2026, Acqua Lenta contributors"
release = "1.0"

extensions = [
    "myst_parser",
    "sphinx_copybutton",
]

# Markdown (MyST) everywhere, with a few conveniences
source_suffix = {".md": "markdown"}
myst_enable_extensions = ["colon_fence", "deflist", "attrs_inline", "attrs_block", "fieldlist"]
myst_heading_anchors = 3

exclude_patterns = ["_build", "Thumbs.db", ".DS_Store", "requirements.txt"]

# ---- the look: the game's paper-and-terracotta palette (see public/credits.html)
html_theme = "furo"
html_title = "Acqua Lenta"
html_static_path = ["_static"]
html_css_files = ["acqua.css"]
html_js_files = ["light-default.js"]  # light paper by default, like public/credits.html
html_favicon = "_static/favicon.svg"
html_logo = "_static/favicon.svg"
html_show_sourcelink = False
html_copy_source = False

SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif"
MONO = "ui-monospace, Menlo, Consolas, monospace"

html_theme_options = {
    "sidebar_hide_name": False,
    "navigation_with_keys": True,
    "source_repository": "https://github.com/H-Bombmxpwr/aqualenta/",
    "source_branch": "main",
    "source_directory": "docs/",
    "light_css_variables": {
        "font-stack": SERIF,
        "font-stack--headings": SERIF,
        "font-stack--monospace": MONO,
        "color-brand-primary": "#c8603f",
        "color-brand-content": "#b4502f",
        "color-brand-visited": "#a04a30",
        "color-foreground-primary": "#2a2420",
        "color-foreground-secondary": "#6b5a4c",
        "color-foreground-muted": "#8a7868",
        "color-foreground-border": "rgba(42, 36, 32, 0.15)",
        "color-background-primary": "#f4e8d4",
        "color-background-secondary": "#efe0c8",
        "color-background-hover": "#ead8bc",
        "color-background-border": "rgba(42, 36, 32, 0.15)",
        "color-sidebar-background": "#efe0c8",
        "color-sidebar-background-border": "rgba(42, 36, 32, 0.12)",
        "color-sidebar-search-background": "#fbf3e6",
        "color-card-background": "#fbf3e6",
        "color-card-border": "rgba(42, 36, 32, 0.15)",
        "color-code-background": "#fbf3e6",
        "color-code-foreground": "#2a2420",
        "color-inline-code-background": "rgba(42, 36, 32, 0.08)",
        "color-admonition-background": "#fbf3e6",
        "color-table-header-background": "#efe0c8",
        "color-table-border": "rgba(42, 36, 32, 0.15)",
        "color-link": "#c8603f",
        "color-link--hover": "#d66e4b",
        "color-link-underline": "rgba(200, 96, 63, 0.35)",
        "color-link-underline--hover": "#d66e4b",
        "color-highlighted-background": "rgba(200, 96, 63, 0.15)",
    },
    # after dark: the game's glass panels (warm brown-black, cream text)
    "dark_css_variables": {
        "font-stack": SERIF,
        "font-stack--headings": SERIF,
        "font-stack--monospace": MONO,
        "color-brand-primary": "#e08a68",
        "color-brand-content": "#e08a68",
        "color-foreground-primary": "#f4e8d4",
        "color-foreground-secondary": "#cdb9a2",
        "color-foreground-muted": "#a8927c",
        "color-background-primary": "#221c18",
        "color-background-secondary": "#2a2420",
        "color-background-hover": "#33291f",
        "color-sidebar-background": "#2a2420",
        "color-card-background": "#2e2620",
        "color-code-background": "#2e2620",
        "color-code-foreground": "#f4e8d4",
        "color-inline-code-background": "rgba(244, 232, 212, 0.08)",
        "color-admonition-background": "#2e2620",
        "color-table-header-background": "#2e2620",
        "color-link": "#e08a68",
        "color-link--hover": "#f0a080",
    },
}

pygments_style = "friendly"
pygments_dark_style = "monokai"
